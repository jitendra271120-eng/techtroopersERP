import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  setDoc,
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


export const AddAmount = () => {

  /* =========================================================
     PAGE PERMISSIONS

     IMPORTANT:
     activeRole is the role currently selected from the ERP
     top navbar. A multi-role user therefore receives only the
     permissions and college scope of the currently active role.
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canImport,
    canExport,
    canDownload
  } = usePagePermissions();


  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";


  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */

  const [currentERPUser, setCurrentERPUser] =
    useState(null);

  const [currentUserLoading, setCurrentUserLoading] =
    useState(true);

  const [scopeError, setScopeError] =
    useState("");

  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";


  const currentUserCollegeName =
    currentERPUser?.collegeName ||
    currentERPUser?.college?.name ||
    "";


  /* =========================================================
     EMPTY AMOUNT FORM
  ========================================================= */

  const emptyAmountForm = {
    amountType: "fee",
    title: "Admission / Course Fee",
    amount: "",

    totalFee: "",
    paidNow: "",

    status: "pending",
    paymentMode: "",
    remarks: "",
    dueDate: "",

    session: "",
    academicMode: "",
    semesterOrYear: "",
    section: ""
  };


  /* =========================================================
     FINE FORM
  ========================================================= */

  const getEmptyFineForm = () => ({
    title: "",
    amount: "",
    appliedDate:
      new Date()
        .toISOString()
        .split("T")[0]
  });


  /* =========================================================
     FACILITIES
  ========================================================= */

  const defaultFacilities = [
    "Uniform",
    "ID Card",
    "Sports Uniform",
    "Hostel Facility",
    "Bus Service",
    "Library Card",
    "Lab Access",
    "Canteen Facility",
    "Parking Facility",
    "Gym Facility",
    "Wi-Fi Access",
    "Medical Facility",
    "Event Participation",
    "Workshop / Seminar",
    "Placement Training",
    "Industrial Visit",
    "Certificate / Bonafide",
    "Duplicate ID Card",
    "Exam Admit Card Reissue",
    "Other Facility"
  ];


  const createEmptyFacilities = () =>
    defaultFacilities.map(name => ({
      name,
      selected: false,
      amount: ""
    }));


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
      key: "studentName",
      label: "Student Name"
    },
    {
      key: "email",
      label: "Email"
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
      key: "semesterOrYear",
      label: "Semester / Year"
    },
    {
      key: "section",
      label: "Section"
    },
    {
      key: "amountType",
      label: "Amount Type"
    },
    {
      key: "title",
      label: "Title"
    },
    {
      key: "amount",
      label: "Amount"
    },
    {
      key: "status",
      label: "Status"
    },
    {
      key: "appliedDate",
      label: "Applied Date"
    },
    {
      key: "paymentMode",
      label: "Payment Mode"
    },
    {
      key: "dueDate",
      label: "Due Date"
    },
    {
      key: "remarks",
      label: "Remarks"
    },
    {
      key: "lockStatus",
      label: "Lock Status"
    },
    {
      key: "createdAt",
      label: "Created At"
    },
    {
      key: "updatedAtText",
      label: "Updated At"
    }
  ];


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sections, setSections] = useState([]);
  const [academicUnits, setAcademicUnits] = useState([]);

  /*
   * Full master lists are kept separately for Excel
   * sample generation and import validation.
   * The existing departments / branches / sessions states
   * still continue to drive the dependent page filters.
   */
  const [allDepartments, setAllDepartments] = useState([]);
  const [allSessions, setAllSessions] = useState([]);


  /* =========================================================
     STUDENTS / FEES
  ========================================================= */

  const [students, setStudents] = useState([]);
  const [studentFees, setStudentFees] = useState({});


  /* =========================================================
     FILTERS
  ========================================================= */

  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    academicMode: "",
    semesterOrYear: "",
    section: ""
  });


  const [searchText, setSearchText] = useState("");


  /* =========================================================
     MODALS / FORM
  ========================================================= */

  const [selectedStudent, setSelectedStudent] = useState(null);

  const [viewStudent, setViewStudent] = useState(null);

  const [amountForm, setAmountForm] =
    useState(emptyAmountForm);

  const [fineForm, setFineForm] =
    useState(getEmptyFineForm());

  const [facilityRows, setFacilityRows] =
    useState(createEmptyFacilities());

  const [showAddModal, setShowAddModal] =
    useState(false);

  const [exportColumns, setExportColumns] =
    useState(
      exportableColumns.map(
        item => item.key
      )
    );


  /* =========================================================
     BULK EXCEL IMPORT
  ========================================================= */

  const importFileRef = useRef(null);

  const [showImportModal, setShowImportModal] =
    useState(false);

  const [importFileName, setImportFileName] =
    useState("");

  const [importRows, setImportRows] =
    useState([]);

  const [importing, setImporting] =
    useState(false);

  const [importProgress, setImportProgress] =
    useState({
      current: 0,
      total: 0
    });


  /* =========================================================
     OTHER STATES
  ========================================================= */

  const [loading, setLoading] = useState(false);

  const [openSemester, setOpenSemester] =
    useState("");

  const [editingFeeHeads, setEditingFeeHeads] =
    useState({});


  /* =========================================================
     FORMAT MONEY
  ========================================================= */

  const money = value => {

    return Number(
      value || 0
    ).toLocaleString(
      "en-IN"
    );

  };


  /* =========================================================
     MODAL LAYOUT

     Keeps header/footer inside the viewport and makes ONLY
     the modal body scrollable. This fixes the Add popup
     Save / Cancel buttons going below the screen.
  ========================================================= */

  const modalOverlayStyle = {
    background: "#00000080",
    overflow: "hidden",
    padding: "12px"
  };


  const modalDialogStyle = {
    width: "100%",
    maxWidth: "calc(100vw - 24px)",
    height: "calc(100vh - 24px)",
    maxHeight: "calc(100vh - 24px)",
    margin: "0 auto",
    display: "flex",
    alignItems: "stretch"
  };


  const modalContentStyle = {
    height: "100%",
    maxHeight: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden"
  };


  const modalBodyStyle = {
    flex: "1 1 auto",
    minHeight: 0,
    overflowY: "auto",
    overflowX: "auto"
  };


  const modalFixedSectionStyle = {
    flexShrink: 0
  };


  /* =========================================================
     PREVENT BACKGROUND PAGE SCROLL WHILE A MODAL IS OPEN
  ========================================================= */

  useEffect(() => {

    const modalOpen =
      showAddModal ||
      !!viewStudent ||
      showImportModal;


    if (!modalOpen) {
      return undefined;
    }


    const previousOverflow =
      document.body.style.overflow;


    document.body.style.overflow =
      "hidden";


    return () => {

      document.body.style.overflow =
        previousOverflow;

    };

  }, [
    showAddModal,
    viewStudent,
    showImportModal
  ]);


  /* =========================================================
     CLOSE ACTION MODALS IF ACTIVE-ROLE PERMISSION CHANGES
  ========================================================= */

  useEffect(() => {

    if (!canAdd) {
      setShowAddModal(false);
      setSelectedStudent(null);
    }

    if (!canImport) {
      setShowImportModal(false);
    }

    if (!canEdit) {
      setEditingFeeHeads({});
    }

  }, [
    activeRole,
    canAdd,
    canEdit,
    canImport
  ]);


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
                  ...userSnapshot.docs[0].data()
                };
              }
            }

            setCurrentERPUser(userData);

          } catch (error) {

            console.error(
              "Current ERP user error:",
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

    return () => unsubscribe();

  }, []);


  /* =========================================================
     INITIAL / ROLE-SCOPED LOAD

     Super Admin -> all colleges
     Other active roles -> only logged-in user's college
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {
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
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setAllDepartments([]);
      setAllSessions([]);
      setStudents([]);
      setStudentFees({});

      return;
    }

    const loadScopedData = async () => {

      setScopeError("");

      await fetchColleges();
      await fetchAllMasterDataForImport();
      await fetchStudentsAndFees();

      if (
        !isSuperAdmin &&
        currentUserCollegeId
      ) {

        setDepartments([]);
        setBranches([]);
        setSessions([]);
        setSections([]);
        setAcademicUnits([]);

        setFilters({
          collegeId: currentUserCollegeId,
          departmentId: "",
          branchId: "",
          session: "",
          academicMode: "",
          semesterOrYear: "",
          section: ""
        });

        await fetchDepartments(
          currentUserCollegeId
        );

      } else {

        setFilters({
          collegeId: "",
          departmentId: "",
          branchId: "",
          session: "",
          academicMode: "",
          semesterOrYear: "",
          section: ""
        });

        setDepartments([]);
        setBranches([]);
        setSessions([]);
        setSections([]);
        setAcademicUnits([]);
      }
    };

    loadScopedData();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId
  ]);


  /* =========================================================
     FETCH ALL MASTER DATA FOR EXCEL IMPORT
  ========================================================= */

  const fetchAllMasterDataForImport = async () => {

    try {

      if (isSuperAdmin) {

        const [
          departmentSnap,
          sessionSnap
        ] = await Promise.all([

          getDocs(
            collection(
              db,
              "departments"
            )
          ),

          getDocs(
            collection(
              db,
              "sessions"
            )
          )

        ]);

        setAllDepartments(
          departmentSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))
        );

        setAllSessions(
          sessionSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))
        );

        return;
      }


      if (!currentUserCollegeId) {
        setAllDepartments([]);
        setAllSessions([]);
        return;
      }


      const [
        departmentSnap,
        branchSnap,
        sessionSnap
      ] = await Promise.all([

        getDocs(
          query(
            collection(db, "departments"),
            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )
          )
        ),

        getDocs(
          query(
            collection(db, "branches"),
            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )
          )
        ),

        getDocs(
          collection(
            db,
            "sessions"
          )
        )

      ]);


      const allowedBranchIds =
        new Set(
          branchSnap.docs.map(
            item => item.id
          )
        );


      setAllDepartments(
        departmentSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }))
      );


      setAllSessions(
        sessionSnap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(
            item =>
              allowedBranchIds.has(
                item.branchId
              )
          )
      );

    } catch (error) {

      console.error(
        "Import master data error:",
        error
      );

    }

  };


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      if (isSuperAdmin) {

        const snap = await getDocs(
          collection(
            db,
            "colleges"
          )
        );

        setColleges(
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))
        );

        return;
      }


      if (!currentUserCollegeId) {
        setColleges([]);
        return;
      }


      const collegeSnap = await getDoc(
        doc(
          db,
          "colleges",
          currentUserCollegeId
        )
      );


      if (collegeSnap.exists()) {

        setColleges([
          {
            id: collegeSnap.id,
            ...collegeSnap.data()
          }
        ]);

        return;
      }


      const allSnap = await getDocs(
        collection(
          db,
          "colleges"
        )
      );


      const match =
        allSnap.docs
          .map(item => ({
            id: item.id,
            ...item.data()
          }))
          .find(
            college =>
              college.id ===
                currentUserCollegeId ||
              college.code ===
                currentUserCollegeId ||
              college.collegeId ===
                currentUserCollegeId
          );


      setColleges(
        match ? [match] : []
      );

    } catch (error) {

      console.error(
        "Error fetching colleges:",
        error
      );

    }

  };


  /* =========================================================
     FETCH DEPARTMENTS
  ========================================================= */

  const fetchDepartments = async collegeId => {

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
        ),

        where(
          "status",
          "==",
          "active"
        )

      );


      const snap =
        await getDocs(q);


      const data =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      setDepartments(data);


      return data;

    } catch (error) {

      console.error(
        "Department Error:",
        error
      );


      return [];

    }

  };


  /* =========================================================
     FETCH BRANCHES
  ========================================================= */

  const fetchBranches = async departmentId => {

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


      const snap =
        await getDocs(q);


      const data =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      setBranches(data);


      return data;

    } catch (error) {

      console.error(
        "Branch Error:",
        error
      );


      return [];

    }

  };


  /* =========================================================
     FETCH SESSIONS
  ========================================================= */

  const fetchSessions = async branchId => {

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


      const snap =
        await getDocs(q);


      const data =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      setSessions(data);


      return data;

    } catch (error) {

      console.error(
        "Session Error:",
        error
      );


      return [];

    }

  };


  /* =========================================================
     FETCH STUDENTS + FEES
  ========================================================= */

  const fetchStudentsAndFees = async () => {

    try {

      let studentQ;

      if (isSuperAdmin) {

        studentQ = query(
          collection(
            db,
            "users"
          ),
          where(
            "role",
            "==",
            "student"
          )
        );

      } else {

        if (!currentUserCollegeId) {
          setStudents([]);
          setStudentFees({});
          return;
        }

        studentQ = query(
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
            currentUserCollegeId
          )
        );
      }


      const studentSnap =
        await getDocs(studentQ);


      const studentList =
        studentSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      setStudents(studentList);


      const allowedStudentIds =
        new Set(
          studentList.map(
            student => student.id
          )
        );


      const feeSnap =
        await getDocs(
          collection(
            db,
            "studentFee"
          )
        );


      const map = {};


      feeSnap.docs.forEach(d => {

        const data = {
          id: d.id,
          ...d.data()
        };


        const linkedStudentId =
          data.studentId ||
          data.uid ||
          d.id;


        if (
          !isSuperAdmin &&
          !allowedStudentIds.has(
            linkedStudentId
          ) &&
          !allowedStudentIds.has(d.id)
        ) {
          return;
        }


        map[d.id] = data;


        if (data.studentId) {
          map[data.studentId] = data;
        }


        if (data.uid) {
          map[data.uid] = data;
        }

      });


      setStudentFees(map);

    } catch (error) {

      console.error(
        "Student Fee Error:",
        error
      );

    }

  };


  /* =========================================================
     GET CORRECT FIRESTORE FEE REF

     Supports:
     studentFee/{uid}

     and old auto-ID records.
  ========================================================= */

  const getFeeRef = studentId => {

    const existingId =
      studentFees[
        studentId
      ]?.id;


    return doc(
      db,
      "studentFee",
      existingId ||
        studentId
    );

  };


  /* =========================================================
     FILTER CHANGE
  ========================================================= */

  const handleFilterChange = async e => {

    const {
      name,
      value
    } = e.target;


    /* College */

    if (
      name === "collegeId"
    ) {

      if (!isSuperAdmin) {

        if (currentUserCollegeId) {
          setFilters(prev => ({
            ...prev,
            collegeId:
              currentUserCollegeId
          }));
        }

        return;
      }


      setFilters({
        collegeId: value,
        departmentId: "",
        branchId: "",
        session: "",
        academicMode: "",
        semesterOrYear: "",
        section: ""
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


    /* Department */

    if (
      name ===
      "departmentId"
    ) {

      const dept =
        departments.find(
          d => d.id === value
        );


      setFilters(prev => ({
        ...prev,

        departmentId:
          value,

        academicMode:
          dept?.schemeType ||
          "",

        branchId: "",
        session: "",
        semesterOrYear: "",
        section: ""
      }));


      setAcademicUnits(
        dept?.schemeValues ||
        []
      );


      setBranches([]);
      setSessions([]);
      setSections([]);


      if (value) {

        await fetchBranches(
          value
        );

      }


      return;

    }


    /* Branch */

    if (
      name ===
      "branchId"
    ) {

      setFilters(prev => ({
        ...prev,

        branchId:
          value,

        session: "",
        semesterOrYear: "",
        section: ""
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


    /* Session */

    if (
      name === "session"
    ) {

      const sess =
        sessions.find(
          s =>
            s.session ===
            value
        );


      setFilters(prev => ({
        ...prev,

        session:
          value,

        semesterOrYear: "",
        section: ""
      }));


      setSections(
        sess?.sections ||
        []
      );


      return;

    }


    /* Semester */

    if (
      name ===
      "semesterOrYear"
    ) {

      setFilters(prev => ({
        ...prev,

        semesterOrYear:
          value,

        section: ""
      }));


      return;

    }


    setFilters(prev => ({
      ...prev,

      [name]:
        value
    }));

  };


  /* =========================================================
     CLEAR FILTERS
  ========================================================= */

  const clearFilters = () => {

    const lockedCollegeId =
      !isSuperAdmin
        ? currentUserCollegeId
        : "";


    setFilters({
      collegeId: lockedCollegeId,
      departmentId: "",
      branchId: "",
      session: "",
      academicMode: "",
      semesterOrYear: "",
      section: ""
    });


    setSearchText("");

    setBranches([]);
    setSessions([]);
    setSections([]);
    setAcademicUnits([]);


    if (lockedCollegeId) {
      fetchDepartments(
        lockedCollegeId
      );
    } else {
      setDepartments([]);
    }

  };


  /* =========================================================
     GET FEE HEADS
  ========================================================= */

  const getFeeHeads = studentId => {

    return (
      studentFees[
        studentId
      ]?.feeHeads ||
      []
    );

  };


  /* =========================================================
     FINE / ATTENDANCE-FINE HELPERS

     Attendance Fine is shared with StudentAttendance.jsx.
     We keep the assessed amount for history/accounting, but all
     current due screens use the unpaid balance.
  ========================================================= */

  const normalizeStatus = value =>
    String(value || "")
      .trim()
      .toLowerCase();


  const isAttendanceFineItem = item => {

    const amountType = normalizeStatus(
      item?.amountType
    );

    const title = String(
      item?.title || ""
    ).toLowerCase();

    return (
      amountType === "attendance_fine" ||
      title.includes("attendance")
    );

  };


  const isFineItem = item => {

    return (
      isAttendanceFineItem(item) ||
      [
        "fine",
        "attendance_fine",
        "library_fine",
        "sports_fine"
      ].includes(
        normalizeStatus(item?.amountType)
      )
    );

  };


  const isPaidLike = item => {

    const status = normalizeStatus(
      item?.status
    );

    const paymentStatus = normalizeStatus(
      item?.paymentStatus
    );

    return (
      status === "paid" ||
      status === "waived" ||
      paymentStatus === "paid"
    );

  };


  const getAttendanceFineAssessedAmount = item => {

    if (!isAttendanceFineItem(item)) {
      return 0;
    }

    return Math.max(
      Number(
        item?.assessedFine ??
        item?.amount ??
        0
      ) || 0,
      0
    );

  };


  const getAttendanceFinePaidAmount = item => {

    if (!isAttendanceFineItem(item)) {
      return 0;
    }

    const assessed =
      getAttendanceFineAssessedAmount(item);

    // Shared Attendance Fine rule:
    // PAID / WAIVED / paymentStatus=paid always means fully cleared.
    // This intentionally overrides an older partial payAmount so both
    // AddAmount and StudentAttendance show the same zero outstanding value.
    if (isPaidLike(item)) {
      return assessed;
    }

    const explicitPaidRaw =
      item?.payAmount ??
      item?.paidAmount ??
      item?.amountPaid;

    const hasExplicitPaid =
      explicitPaidRaw !== undefined &&
      explicitPaidRaw !== null &&
      String(explicitPaidRaw).trim() !== "";

    let paid = hasExplicitPaid
      ? Number(explicitPaidRaw || 0)
      : 0;

    if (!Number.isFinite(paid)) {
      paid = 0;
    }

    return Math.min(
      Math.max(paid, 0),
      assessed
    );

  };


  const getAttendanceFineOutstandingAmount = item => {

    if (!isAttendanceFineItem(item)) {
      return 0;
    }

    const assessed =
      getAttendanceFineAssessedAmount(item);

    if (isPaidLike(item)) {
      return 0;
    }

    const storedBalanceRaw =
      item?.balanceAmount;

    const hasStoredBalance =
      storedBalanceRaw !== undefined &&
      storedBalanceRaw !== null &&
      String(storedBalanceRaw).trim() !== "";

    if (hasStoredBalance) {

      const storedBalance = Number(
        storedBalanceRaw
      );

      if (Number.isFinite(storedBalance)) {
        return Math.min(
          Math.max(storedBalance, 0),
          assessed
        );
      }

    }

    return Math.max(
      assessed -
        getAttendanceFinePaidAmount(item),
      0
    );

  };


  const getAccountingPaidAmount = item => {

    if (isAttendanceFineItem(item)) {
      return getAttendanceFinePaidAmount(item);
    }

    return isPaidLike(item)
      ? Math.max(Number(item?.amount || 0), 0)
      : 0;

  };


  const getAccountingPendingAmount = item => {

    if (isAttendanceFineItem(item)) {
      return getAttendanceFineOutstandingAmount(item);
    }

    return isPaidLike(item)
      ? 0
      : Math.max(Number(item?.amount || 0), 0);

  };


  const normalizeAttendanceFineHead = item => {

    if (!isAttendanceFineItem(item)) {
      return item;
    }

    const assessed =
      getAttendanceFineAssessedAmount(item);

    const status = normalizeStatus(
      item?.status
    );

    let paid =
      getAttendanceFinePaidAmount(item);

    if (
      status === "paid" ||
      status === "waived"
    ) {
      paid = assessed;
    }

    const fullyCleared =
      isPaidLike(item);

    const balance =
      fullyCleared
        ? 0
        : Math.max(
            assessed - paid,
            0
          );

    const paymentStatus =
      balance <= 0
        ? "paid"
        : paid > 0
          ? "partial"
          : "pending";

    let normalizedItemStatus = status;

    if (!normalizedItemStatus) {
      normalizedItemStatus = paymentStatus;
    } else if (
      normalizedItemStatus === "paid" ||
      normalizedItemStatus === "waived"
    ) {
      // Preserve waived when intentionally selected.
      normalizedItemStatus =
        normalizedItemStatus === "waived"
          ? "waived"
          : "paid";
    } else if (
      normalizedItemStatus === "partial" ||
      normalizedItemStatus === "pending"
    ) {
      normalizedItemStatus = paymentStatus;
    }

    if (fullyCleared && normalizedItemStatus !== "waived") {
      normalizedItemStatus = "paid";
    }

    return {
      ...item,
      amountType: "attendance_fine",
      title: item?.title || "Attendance Fine",
      amount: assessed,
      assessedFine: assessed,
      payAmount: paid,
      paidAmount: paid,
      amountPaid: paid,
      balanceAmount: balance,
      paymentStatus,
      status: normalizedItemStatus
    };

  };


  const normalizeAttendanceFineHeads = feeHeads =>
    (feeHeads || []).map(
      normalizeAttendanceFineHead
    );


  const syncAttendanceFineToAttendancePage = async (
    student,
    feeHeads,
    options = {}
  ) => {

    if (!student?.id) {
      return;
    }

    const normalizedHeads =
      normalizeAttendanceFineHeads(feeHeads);

    const attendanceFineHead =
      normalizedHeads.find(
        item =>
          String(item?.title || "")
            .trim()
            .toLowerCase() ===
          "attendance fine"
      ) ||
      normalizedHeads.find(
        isAttendanceFineItem
      );

    if (!attendanceFineHead) {
      return;
    }

    const assessed =
      getAttendanceFineAssessedAmount(
        attendanceFineHead
      );

    const paid =
      getAttendanceFinePaidAmount(
        attendanceFineHead
      );

    const balance =
      getAttendanceFineOutstandingAmount(
        attendanceFineHead
      );

    const paymentStatus =
      balance <= 0
        ? "paid"
        : paid > 0
          ? "partial"
          : "pending";

    const attendanceDocId =
      student.rollNumber ||
      student.registrationCode ||
      student.id;

    if (!attendanceDocId) {
      return;
    }

    const attendanceRef = doc(
      db,
      "attendance",
      String(attendanceDocId)
    );

    const attendanceSnap =
      await getDoc(attendanceRef);

    const oldAttendance =
      attendanceSnap.exists()
        ? attendanceSnap.data()
        : {};

    const nowIso =
      new Date().toISOString();

    const historyEntry = {
      type: "fee_module_sync",
      source:
        options.source || "AddAmount",
      fineAmount: assessed,
      payAmount: paid,
      paidAmount: paid,
      balanceAmount: balance,
      autoCalculatedFine: assessed,
      paymentStatus,
      adminStatus:
        attendanceFineHead.adminStatus ||
        oldAttendance.attendanceFineAdminStatus ||
        "not_verified",
      notes:
        attendanceFineHead.remarks || "",
      updatedAt: nowIso
    };

    await setDoc(
      attendanceRef,
      {
        attendanceFine: assessed,
        attendanceFinePayAmount: paid,
        attendanceFinePaidAmount: paid,
        attendanceFineBalanceAmount: balance,
        attendanceFinePaymentStatus:
          paymentStatus,
        attendanceFineAdminStatus:
          attendanceFineHead.adminStatus ||
          oldAttendance.attendanceFineAdminStatus ||
          "not_verified",
        attendanceFineLastUpdatedAt:
          nowIso,
        attendanceFineHistory: [
          ...(oldAttendance.attendanceFineHistory || []),
          historyEntry
        ],
        attendanceFineLocked:
          options.locked !== undefined
            ? Boolean(options.locked)
            : Boolean(
                attendanceFineHead.locked ||
                balance <= 0
              ),
        updatedAt: serverTimestamp()
      },
      {
        merge: true
      }
    );

  };


  /* =========================================================
     CALCULATE COURSE FEE

     IMPORTANT:
     Course Fee does NOT include:
     Facility
     Fine
     Dues
     etc.
  ========================================================= */

  const calculateCourseFeeFromHeads = (
    feeHeads,
    storedCourseFee = 0
  ) => {

    const groups = {};


    /*
     * New fee structure stores
     * originalTotalFee.
     */

    feeHeads.forEach(item => {

      if (
        item.amountType ===
          "fee" &&
        Number(
          item.originalTotalFee ||
          0
        ) > 0
      ) {

        const key =
          item.admissionGroupId ||
          "main_fee";


        groups[key] =
          Math.max(

            Number(
              groups[key] ||
              0
            ),

            Number(
              item.originalTotalFee ||
              0
            )

          );

      }

    });


    const originalTotal =
      Object.values(
        groups
      ).reduce(
        (sum, amount) =>
          sum +
          Number(
            amount ||
            0
          ),
        0
      );


    /*
     * Best source:
     * originalTotalFee
     */

    if (
      originalTotal > 0
    ) {

      return originalTotal;

    }


    /*
     * Support old top-level
     * courseFee / totalFee.
     */

    if (
      Number(
        storedCourseFee ||
        0
      ) > 0
    ) {

      return Number(
        storedCourseFee
      );

    }


    /*
     * Legacy fallback.
     */

    return feeHeads

      .filter(
        item =>
          item.amountType ===
          "fee"
      )

      .reduce(
        (sum, item) =>
          sum +
          Number(
            item.amount ||
            0
          ),
        0
      );

  };


  /* =========================================================
     GENERAL SUMMARY

     Attendance Fine is balance-aware:
       assessed 3750, paid 1000 -> pending 2750
       assessed 3750, paid 3750 -> pending 0
  ========================================================= */

  const calculateFeeSummaryFromHeads =
    feeHeads => {

      const normalizedHeads =
        normalizeAttendanceFineHeads(
          feeHeads
        );

      /* Total assessed/current accounting heads */

      const totalAmount =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


      /* Overall paid - supports partial Attendance Fine */

      const paidAmount =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            getAccountingPaidAmount(
              item
            ),
          0
        );


      /* Overall current pending */

      const pendingAmount =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            getAccountingPendingAmount(
              item
            ),
          0
        );


      /* CURRENT Attendance Fine balance only */

      const attendanceFine =
        normalizedHeads
          .filter(
            isAttendanceFineItem
          )
          .reduce(
            (sum, item) =>
              sum +
              getAttendanceFineOutstandingAmount(
                item
              ),
            0
          );


      /* Facility */

      const facilityTotal =
        normalizedHeads
          .filter(
            item =>
              item.amountType ===
              "facility"
          )
          .reduce(
            (sum, item) =>
              sum +
              Number(
                item.amount || 0
              ),
            0
          );


      /* Fine assessed total */

      const fineTotal =
        normalizedHeads
          .filter(
            isFineItem
          )
          .reduce(
            (sum, item) =>
              sum +
              Number(
                item.amount || 0
              ),
            0
          );


      return {

        totalAmount,

        paidAmount,

        pendingAmount,

        attendanceFine,

        facilityTotal,

        fineTotal,

        overallStatus:
          pendingAmount <= 0
            ? "all_clear"
            : paidAmount > 0
              ? "partial"
              : "pending",

        status:
          pendingAmount <= 0
            ? "All Clear - No Pending Dues"
            : paidAmount > 0
              ? "Partial"
              : "Pending"
      };

    };


  /* =========================================================
     STUDENT SUMMARY
  ========================================================= */

  const calculateFeeSummary =
    studentId => {

      return calculateFeeSummaryFromHeads(
        getFeeHeads(
          studentId
        )
      );

    };


  /* =========================================================
     DETAILED BREAKDOWN
  ========================================================= */

  const calculateDetailedBreakdownFromHeads = (
    feeHeads,
    storedCourseFee = 0
  ) => {

    const normalizedHeads =
      normalizeAttendanceFineHeads(
        feeHeads
      );

    const courseFeeTotal =
      calculateCourseFeeFromHeads(
        normalizedHeads,
        storedCourseFee
      );


    /* Course paid */

    const courseFeePaid =
      normalizedHeads
        .filter(
          item =>
            item.amountType ===
              "fee" &&
          (
            item.status ===
              "paid" ||
            item.status ===
              "waived"
          )
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Course pending */

    const courseFeePending =
      normalizedHeads
        .filter(
          item =>
            item.amountType ===
              "fee" &&
            item.status !==
              "paid" &&
            item.status !==
              "waived"
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Facility total */

    const facilityTotal =
      normalizedHeads
        .filter(
          item =>
            item.amountType ===
            "facility"
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Facility paid */

    const facilityPaid =
      normalizedHeads
        .filter(
          item =>
            item.amountType ===
              "facility" &&
          (
            item.status ===
              "paid" ||
            item.status ===
              "waived"
          )
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Facility pending */

    const facilityPending =
      normalizedHeads
        .filter(
          item =>
            item.amountType ===
              "facility" &&
            item.status !==
              "paid" &&
            item.status !==
              "waived"
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Fine assessed total */

    const fineTotal =
      normalizedHeads
        .filter(
          isFineItem
        )
        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount || 0
            ),
          0
        );


    /* Fine paid - supports partial Attendance Fine */

    const finePaid =
      normalizedHeads
        .filter(
          isFineItem
        )
        .reduce(
          (sum, item) =>
            sum +
            getAccountingPaidAmount(
              item
            ),
          0
        );


    /* Fine current pending */

    const finePending =
      normalizedHeads
        .filter(
          isFineItem
        )
        .reduce(
          (sum, item) =>
            sum +
            getAccountingPendingAmount(
              item
            ),
          0
        );


    /* Attendance Fine = ONLY current unpaid balance */

    const attendanceFine =
      normalizedHeads
        .filter(
          isAttendanceFineItem
        )
        .reduce(
          (sum, item) =>
            sum +
            getAttendanceFineOutstandingAmount(
              item
            ),
          0
        );


    return {

      courseFeeTotal,

      courseFeePaid,

      courseFeePending,

      facilityTotal,

      facilityPaid,

      facilityPending,

      fineTotal,

      finePaid,

      finePending,

      attendanceFine

    };

  };


  /* =========================================================
     STUDENT DETAILED BREAKDOWN
  ========================================================= */

  const calculateDetailedBreakdown =
    studentId => {

      const feeRecord =
        studentFees[
          studentId
        ];


      /*
       * Supports older data.
       */

      const storedCourseFee =
        Number(
          feeRecord?.courseFee ||
          feeRecord?.totalFee ||
          0
        );


      return calculateDetailedBreakdownFromHeads(

        getFeeHeads(
          studentId
        ),

        storedCourseFee

      );

    };


  /* =========================================================
     COLLEGE ACCESS CHECK
  ========================================================= */

  const canAccessStudent = student => {

    if (isSuperAdmin) {
      return true;
    }

    return (
      Boolean(currentUserCollegeId) &&
      student?.collegeId ===
        currentUserCollegeId
    );
  };


  /* =========================================================
     FILTER STUDENTS
  ========================================================= */

  const filteredStudents =
    useMemo(() => {

      const text =
        searchText
          .toLowerCase()
          .trim();


      return students.filter(
        student => {

          const collegeScopeAllowed =
            canAccessStudent(student);


          const matchFilter =

            (
              !filters.collegeId ||
              student.collegeId ===
                filters.collegeId
            ) &&

            (
              !filters.departmentId ||
              student.departmentId ===
                filters.departmentId
            ) &&

            (
              !filters.branchId ||
              student.branchId ===
                filters.branchId
            ) &&

            (
              !filters.session ||
              student.session ===
                filters.session
            ) &&

            (
              !filters.semesterOrYear ||
              student.semesterOrYear ===
                filters.semesterOrYear
            ) &&

            (
              !filters.section ||
              student.section ===
                filters.section
            );


          const matchSearch =
            !text
              ? true
              : [

                  student.registrationCode,
                  student.rollNumber,
                  student.name,
                  student.email,
                  student.mobile,
                  student.collegeName,
                  student.departmentName,
                  student.branchName,
                  student.session,
                  student.semesterOrYear,
                  student.section

                ]

                  .join(" ")

                  .toLowerCase()

                  .includes(
                    text
                  );


          return (
            collegeScopeAllowed &&
            matchFilter &&
            matchSearch
          );

        }
      );

    }, [
      students,
      filters,
      searchText
    ]);


  /* =========================================================
     OPEN ADD MODAL
  ========================================================= */

  const openAddAmountModal =
    async student => {

      if (!canAdd) {
        alert(
          "You do not have Add permission."
        );
        return;
      }


      if (!canAccessStudent(student)) {
        alert(
          "You cannot manage fees for a student from another college."
        );
        return;
      }


      const feeRecord =
        studentFees[
          student.id
        ];


      if (
        feeRecord?.isLocked
      ) {

        alert(
          "This record is locked. Unlock first."
        );

        return;

      }


      setSelectedStudent(
        student
      );


      let deptData = [];


      if (
        student.collegeId
      ) {

        deptData =
          await fetchDepartments(
            student.collegeId
          );

      }


      if (
        student.departmentId
      ) {

        const dept =
          deptData.find(
            d =>
              d.id ===
              student.departmentId
          );


        setAcademicUnits(
          dept?.schemeValues ||
          []
        );


        await fetchBranches(
          student.departmentId
        );

      }


      if (
        student.branchId
      ) {

        const sessData =
          await fetchSessions(
            student.branchId
          );


        const selectedSession =
          sessData.find(
            s =>
              s.session ===
              student.session
          );


        setSections(
          selectedSession
            ?.sections ||
          []
        );

      }


      /* =====================================================
         EXISTING FEE

         This fixes the ₹0 issue.
      ===================================================== */

      const breakdown =
        calculateDetailedBreakdown(
          student.id
        );


      setAmountForm({
        ...emptyAmountForm,

        title:
          "Admission / Course Fee",

        totalFee:
          breakdown.courseFeeTotal > 0
            ? String(
                breakdown.courseFeeTotal
              )
            : "",

        paidNow: "",

        session:
          student.session ||
          filters.session ||
          "",

        academicMode:
          student.academicMode ||
          filters.academicMode ||
          "",

        semesterOrYear:
          student.semesterOrYear ||
          filters.semesterOrYear ||
          "",

        section:
          student.section ||
          filters.section ||
          ""
      });


      setFacilityRows(
        createEmptyFacilities()
      );


      setShowAddModal(
        true
      );

    };


  /* =========================================================
     FACILITY CHECKBOX
  ========================================================= */

  const toggleFacility =
    index => {

      setFacilityRows(prev => {

        const copy =
          [...prev];


        copy[index] = {
          ...copy[index],

          selected:
            !copy[index]
              .selected,

          amount:
            copy[index]
              .selected
              ? ""
              : copy[index]
                  .amount
        };


        return copy;

      });

    };


  /* =========================================================
     FACILITY AMOUNT
  ========================================================= */

  const updateFacilityAmount = (
    index,
    value
  ) => {

    setFacilityRows(prev => {

      const copy =
        [...prev];


      copy[index] = {
        ...copy[index],

        amount:
          value
      };


      return copy;

    });

  };


  /* =========================================================
     EXISTING STUDENT DETAILS FOR LIVE SUMMARY
  ========================================================= */

  const existingBreakdown =
    selectedStudent
      ? calculateDetailedBreakdown(
          selectedStudent.id
        )
      : {
          courseFeeTotal: 0,
          courseFeePaid: 0,
          courseFeePending: 0,
          facilityTotal: 0,
          facilityPending: 0,
          fineTotal: 0,
          finePending: 0,
          attendanceFine: 0
        };


  const existingSummary =
    selectedStudent
      ? calculateFeeSummary(
          selectedStudent.id
        )
      : {
          totalAmount: 0,
          paidAmount: 0,
          pendingAmount: 0
        };


  /* =========================================================
     DOES COURSE FEE ALREADY EXIST?
  ========================================================= */

  const hasExistingCourseFee =
    existingBreakdown
      .courseFeeTotal > 0;


  /* =========================================================
     TOTAL COURSE FEE
  ========================================================= */

  const totalAdmissionFee =
    hasExistingCourseFee
      ? existingBreakdown
          .courseFeeTotal
      : Number(
          amountForm.totalFee ||
          0
        );


  /* =========================================================
     PREVIOUS COURSE FEE PAID
  ========================================================= */

  const previouslyPaidCourseFee =
    existingBreakdown
      .courseFeePaid;


  /* =========================================================
     PAYING NOW
  ========================================================= */

  const amountPaidNow =
    Number(
      amountForm.paidNow ||
      0
    );


  /* =========================================================
     CURRENT COURSE BALANCE
  ========================================================= */

  const currentCourseBalance =
    hasExistingCourseFee
      ? existingBreakdown
          .courseFeePending
      : totalAdmissionFee;


  /* =========================================================
     COURSE BALANCE AFTER NEW PAYMENT
  ========================================================= */

  const feeBalance =
    Math.max(

      currentCourseBalance -
      amountPaidNow,

      0

    );


  /* =========================================================
     SELECTED NEW FACILITIES
  ========================================================= */

  const selectedFacilities =
    facilityRows.filter(
      facility =>
        facility.selected
    );


  const facilityTotal =
    selectedFacilities.reduce(
      (sum, facility) =>
        sum +
        Number(
          facility.amount ||
          0
        ),
      0
    );


  /* =========================================================
     EXISTING PENDING
  ========================================================= */

  const existingPending =
    existingSummary
      .pendingAmount;


  /* =========================================================
     EXISTING NON-COURSE PENDING

     Fine + Facility + Dues etc.
  ========================================================= */

  const existingOtherPending =
    Math.max(

      existingPending -
      existingBreakdown
        .courseFeePending,

      0

    );


  /* =========================================================
     COURSE FEE + NEW FACILITIES
  ========================================================= */

  const newGrandTotal =
    totalAdmissionFee +
    facilityTotal;


  /* =========================================================
     COURSE + NEW FACILITY PENDING
  ========================================================= */

  const newGrandPending =
    feeBalance +
    facilityTotal;


  /* =========================================================
     FINAL PENDING AFTER SAVE
  ========================================================= */

  const pendingAfterSave =

    existingOtherPending +

    feeBalance +

    facilityTotal;


  /* =========================================================
     APPLY INSTALLMENT AGAINST EXISTING COURSE FEE

     IMPORTANT:
     This prevents duplicating total Course Fee.
  ========================================================= */

  const applyPaymentToExistingCourseFee = (
    oldFeeHeads,
    paymentAmount,
    paymentMode,
    remarks,
    student
  ) => {

    const payAmount =
      Number(
        paymentAmount ||
        0
      );


    if (
      payAmount <= 0
    ) {

      return oldFeeHeads;

    }


    const currentTime =
      new Date()
        .toISOString();


    const coursePending =
      oldFeeHeads

        .filter(
          item =>
            item.amountType ===
              "fee" &&
            item.status !==
              "paid" &&
            item.status !==
              "waived"
        )

        .reduce(
          (sum, item) =>
            sum +
            Number(
              item.amount ||
              0
            ),
          0
        );


    if (
      payAmount >
      coursePending
    ) {

      throw new Error(

        `Payment cannot exceed pending Course Fee ₹${money(
          coursePending
        )}`

      );

    }


    let remaining =
      payAmount;


    /*
     * Reduce pending Fee Heads.
     */

    const modifiedHeads =
      oldFeeHeads

        .map(item => {

          if (
            remaining <= 0 ||
            item.amountType !==
              "fee" ||
            item.status ===
              "paid" ||
            item.status ===
              "waived"
          ) {

            return item;

          }


          const pending =
            Number(
              item.amount ||
              0
            );


          /*
           * Fully paid this pending head.
           */

          if (
            remaining >=
            pending
          ) {

            remaining -=
              pending;


            /*
             * Remove pending head.
             *
             * A separate paid transaction
             * is added below.
             */

            return null;

          }


          /*
           * Partial amount paid.
           */

          const balance =
            pending -
            remaining;


          remaining = 0;


          return {
            ...item,

            amount:
              balance,

            status:
              "pending",

            updatedAtText:
              currentTime
          };

        })

        .filter(Boolean);


    /*
     * Add payment history.
     */

    modifiedHeads.push({
      id:
        `${Date.now()}_installment`,

      amountType:
        "fee",

      feePart:
        "installment",

      title:
        "Course Fee Installment",

      amount:
        payAmount,

      status:
        "paid",

      paymentMode:
        paymentMode,

      remarks:
        remarks ||
        "Course Fee Installment",

      paidDate:
        currentTime
          .split("T")[0],

      appliedDate:
        currentTime
          .split("T")[0],

      session:
        student.session ||
        "",

      academicMode:
        student.academicMode ||
        "",

      semesterOrYear:
        student.semesterOrYear ||
        "",

      section:
        student.section ||
        "",

      createdAt:
        currentTime,

      updatedAtText:
        currentTime
    });


    return modifiedHeads;

  };


  /* =========================================================
     SAVE COMPLETE STUDENT FEE RECORD
  ========================================================= */

  const saveStudentFeeRecord = async (
    student,
    feeRef,
    oldFee,
    feeSnapExists,
    updatedFeeHeads
  ) => {

    const normalizedFeeHeads =
      normalizeAttendanceFineHeads(
        updatedFeeHeads
      );


    const summary =
      calculateFeeSummaryFromHeads(
        normalizedFeeHeads
      );


    /*
     * Preserve old courseFee for
     * legacy records when needed.
     */

    const storedCourseFee =
      Number(
        oldFee?.courseFee ||
        oldFee?.totalFee ||
        0
      );


    const breakdown =
      calculateDetailedBreakdownFromHeads(
        normalizedFeeHeads,
        storedCourseFee
      );


    await setDoc(
      feeRef,
      {
        ...oldFee,

        uid:
          student.id,

        studentId:
          student.id,

        registrationCode:
          student.registrationCode ||
          "",

        rollNumber:
          student.rollNumber ||
          "",

        studentName:
          student.name ||
          "",

        email:
          student.email ||
          "",

        collegeId:
          student.collegeId ||
          "",

        collegeName:
          student.collegeName ||
          "",

        departmentId:
          student.departmentId ||
          "",

        departmentName:
          student.departmentName ||
          "",

        branchId:
          student.branchId ||
          "",

        branchName:
          student.branchName ||
          "",

        session:
          student.session ||
          "",

        academicMode:
          student.academicMode ||
          "",

        semesterOrYear:
          student.semesterOrYear ||
          "",

        section:
          student.section ||
          "",


        /* =============================================
           FEE HEADS
        ============================================= */

        feeHeads:
          normalizedFeeHeads,


        /* =============================================
           COURSE FEE ONLY

           Not Facility
           Not Fine
        ============================================= */

        totalFee:
          breakdown
            .courseFeeTotal,

        courseFee:
          breakdown
            .courseFeeTotal,


        /* =============================================
           ALL CHARGES
        ============================================= */

        grossAmount:
          summary.totalAmount,


        /* =============================================
           PAYMENTS
        ============================================= */

        paidAmount:
          summary.paidAmount,


        /* =============================================
           OVERALL PENDING
        ============================================= */

        dueFee:
          summary.pendingAmount,


        /* =============================================
           SEPARATE TOTALS
        ============================================= */

        facilityTotal:
          breakdown
            .facilityTotal,

        facilityPending:
          breakdown
            .facilityPending,

        fineTotal:
          breakdown
            .fineTotal,

        finePending:
          breakdown
            .finePending,

        attendanceFine:
          breakdown
            .attendanceFine,


        overallStatus:
          summary
            .overallStatus,

        status:
          summary.status,


        isLocked:
          summary.pendingAmount <=
          0,


        lockedAt:
          summary.pendingAmount <=
          0
            ? new Date()
                .toISOString()
            : null,


        lockReason:
          summary.pendingAmount <=
          0
            ? "Auto locked because no dues found"
            : "",


        createdAt:
          feeSnapExists
            ? oldFee.createdAt ||
              null
            : serverTimestamp(),


        updatedAt:
          serverTimestamp()
      },
      {
        merge: true
      }
    );

  };


  /* =========================================================
     SUBMIT ADD AMOUNT
  ========================================================= */

  const submitAmount =
    async e => {

      e.preventDefault();


      if (!canAdd) {
        alert(
          "You do not have Add permission."
        );
        return;
      }


      if (
        !selectedStudent
      ) {

        return;

      }


      if (!canAccessStudent(selectedStudent)) {
        alert(
          "You cannot manage fees for a student from another college."
        );
        return;
      }


      if (
        !amountForm.title ||
        !amountForm.semesterOrYear ||
        !amountForm.section
      ) {

        alert(
          "Title, Semester / Year and Section are required."
        );

        return;

      }


      /* =====================================================
         FEE VALIDATION
      ===================================================== */

      if (
        amountForm.amountType ===
        "fee"
      ) {

        /*
         * New student's Course Fee
         */

        if (
          !hasExistingCourseFee &&
          totalAdmissionFee <= 0
        ) {

          alert(
            "Please enter Total Course Fee."
          );

          return;

        }


        if (
          amountPaidNow < 0
        ) {

          alert(
            "Paid amount cannot be negative."
          );

          return;

        }


        if (
          amountPaidNow >
          currentCourseBalance
        ) {

          alert(

            `Maximum Course Fee payment is ₹${money(
              currentCourseBalance
            )}`

          );

          return;

        }


        if (
          amountPaidNow > 0 &&
          !amountForm.paymentMode
        ) {

          alert(
            "Please select Payment Mode."
          );

          return;

        }


        const invalidFacility =
          selectedFacilities.find(
            item =>
              Number(
                item.amount ||
                0
              ) <= 0
          );


        if (
          invalidFacility
        ) {

          alert(

            `Please enter amount for ${invalidFacility.name}`

          );

          return;

        }


        /*
         * Existing fee:
         * payment or facility must be entered.
         */

        if (
          hasExistingCourseFee &&
          amountPaidNow <= 0 &&
          selectedFacilities.length ===
            0
        ) {

          alert(
            "Enter payment amount or select a facility."
          );

          return;

        }

      }


      /* =====================================================
         NORMAL FINE / DUES / OTHER VALIDATION
      ===================================================== */

      else {

        if (
          Number(
            amountForm.amount ||
            0
          ) <= 0
        ) {

          alert(
            "Please enter amount."
          );

          return;

        }

      }


      try {

        setLoading(true);


        const studentId =
          selectedStudent.id;


        const feeRef =
          getFeeRef(
            studentId
          );


        const feeSnap =
          await getDoc(
            feeRef
          );


        /*
         * Create automatically
         * when studentFee doesn't exist.
         */

        const oldFee =
          feeSnap.exists()
            ? feeSnap.data()
            : {
                uid:
                  studentId,

                studentId,

                feeHeads: [],

                totalFee: 0,

                courseFee: 0,

                paidAmount: 0,

                dueFee: 0,

                isLocked: false
              };


        if (
          oldFee?.isLocked
        ) {

          alert(
            "Fee record is locked. Unlock first."
          );

          return;

        }


        let oldFeeHeads =
          oldFee.feeHeads ||
          [];


        const newFeeHeads =
          [];


        const currentTime =
          new Date()
            .toISOString();


        /* =====================================================
           COURSE FEE
        ===================================================== */

        if (
          amountForm.amountType ===
          "fee"
        ) {

          /* ===================================================
             EXISTING COURSE FEE

             Treat Paying Now as installment.
          =================================================== */

          if (
            hasExistingCourseFee
          ) {

            if (
              amountPaidNow > 0
            ) {

              oldFeeHeads =
                applyPaymentToExistingCourseFee(
                  oldFeeHeads,
                  amountPaidNow,
                  amountForm.paymentMode,
                  amountForm.remarks,
                  selectedStudent
                );

            }


            /*
             * Add only NEW facilities.
             */

            selectedFacilities.forEach(
              (
                facility,
                index
              ) => {

                newFeeHeads.push({
                  id:
                    `${Date.now()}_facility_${index}`,

                  amountType:
                    "facility",

                  facilityOpted:
                    true,

                  title:
                    facility.name,

                  amount:
                    Number(
                      facility.amount ||
                      0
                    ),

                  status:
                    "pending",

                  paymentMode: "",

                  remarks:
                    "Facility opted",

                  dueDate:
                    amountForm.dueDate,

                  appliedDate:
                    currentTime
                      .split("T")[0],

                  session:
                    amountForm.session,

                  academicMode:
                    amountForm.academicMode,

                  semesterOrYear:
                    amountForm.semesterOrYear,

                  section:
                    amountForm.section,

                  createdAt:
                    currentTime,

                  updatedAtText:
                    currentTime
                });

              }
            );

          }


          /* ===================================================
             FIRST-TIME COURSE FEE
          =================================================== */

          else {

            const admissionGroupId =
              `admission_${Date.now()}`;


            /* Paid at Admission */

            if (
              amountPaidNow > 0
            ) {

              newFeeHeads.push({
                id:
                  `${Date.now()}_paid`,

                admissionGroupId,

                amountType:
                  "fee",

                feePart:
                  "paid_at_admission",

                title:
                  `${amountForm.title} - Paid at Admission`,

                amount:
                  amountPaidNow,

                originalTotalFee:
                  totalAdmissionFee,

                status:
                  "paid",

                paymentMode:
                  amountForm.paymentMode,

                remarks:
                  amountForm.remarks,

                dueDate: "",

                paidDate:
                  currentTime
                    .split("T")[0],

                appliedDate:
                  currentTime
                    .split("T")[0],

                session:
                  amountForm.session,

                academicMode:
                  amountForm.academicMode,

                semesterOrYear:
                  amountForm.semesterOrYear,

                section:
                  amountForm.section,

                createdAt:
                  currentTime,

                updatedAtText:
                  currentTime
              });

            }


            /* Course Fee Balance */

            if (
              feeBalance > 0
            ) {

              newFeeHeads.push({
                id:
                  `${Date.now()}_balance`,

                admissionGroupId,

                amountType:
                  "fee",

                feePart:
                  "balance",

                title:
                  `${amountForm.title} - Balance Fee`,

                amount:
                  feeBalance,

                originalTotalFee:
                  totalAdmissionFee,

                status:
                  "pending",

                paymentMode: "",

                remarks:
                  amountForm.remarks,

                dueDate:
                  amountForm.dueDate,

                appliedDate:
                  currentTime
                    .split("T")[0],

                session:
                  amountForm.session,

                academicMode:
                  amountForm.academicMode,

                semesterOrYear:
                  amountForm.semesterOrYear,

                section:
                  amountForm.section,

                createdAt:
                  currentTime,

                updatedAtText:
                  currentTime
              });

            }


            /* New Facilities */

            selectedFacilities.forEach(
              (
                facility,
                index
              ) => {

                newFeeHeads.push({
                  id:
                    `${Date.now()}_facility_${index}`,

                  admissionGroupId,

                  amountType:
                    "facility",

                  facilityOpted:
                    true,

                  title:
                    facility.name,

                  amount:
                    Number(
                      facility.amount ||
                      0
                    ),

                  status:
                    "pending",

                  paymentMode: "",

                  remarks:
                    "Facility opted during admission",

                  dueDate:
                    amountForm.dueDate,

                  appliedDate:
                    currentTime
                      .split("T")[0],

                  session:
                    amountForm.session,

                  academicMode:
                    amountForm.academicMode,

                  semesterOrYear:
                    amountForm.semesterOrYear,

                  section:
                    amountForm.section,

                  createdAt:
                    currentTime,

                  updatedAtText:
                    currentTime
                });

              }
            );

          }

        }


        /* =====================================================
           NORMAL FINE / DUES / OTHER
        ===================================================== */

        else {

          newFeeHeads.push({
            id:
              `${Date.now()}`,

            amountType:
              amountForm.amountType,

            title:
              amountForm.title,

            amount:
              Number(
                amountForm.amount ||
                0
              ),

            status:
              amountForm.status,

            paymentMode:
              amountForm.paymentMode,

            remarks:
              amountForm.remarks,

            dueDate:
              amountForm.dueDate,

            appliedDate:
              currentTime
                .split("T")[0],

            session:
              amountForm.session,

            academicMode:
              amountForm.academicMode,

            semesterOrYear:
              amountForm.semesterOrYear,

            section:
              amountForm.section,

            createdAt:
              currentTime,

            updatedAtText:
              currentTime
          });

        }


        const updatedFeeHeads = [
          ...oldFeeHeads,
          ...newFeeHeads
        ];


        await saveStudentFeeRecord(
          selectedStudent,
          feeRef,
          oldFee,
          feeSnap.exists(),
          updatedFeeHeads
        );


        if (
          amountForm.amountType ===
            "attendance_fine" ||
          String(amountForm.title || "")
            .toLowerCase()
            .includes("attendance")
        ) {
          await syncAttendanceFineToAttendancePage(
            selectedStudent,
            updatedFeeHeads,
            {
              source: "AddAmountForm"
            }
          );
        }


        alert(
          feeSnap.exists()
            ? "Amount added successfully ✅"
            : "Student Fee Record created successfully ✅"
        );


        setShowAddModal(
          false
        );


        setSelectedStudent(
          null
        );


        setAmountForm(
          emptyAmountForm
        );


        setFacilityRows(
          createEmptyFacilities()
        );


        await fetchStudentsAndFees();


      } catch (error) {

        console.error(
          "Fee Save Error:",
          error
        );


        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     ADD FINE FROM VIEW POPUP
  ========================================================= */

  const addFineToStudent =
    async student => {

      if (!canAdd) {
        alert(
          "You do not have Add permission."
        );
        return;
      }


      if (!canAccessStudent(student)) {
        alert(
          "You cannot add a fine for a student from another college."
        );
        return;
      }


      if (
        !fineForm.title.trim()
      ) {

        alert(
          "Please enter Fine Title."
        );

        return;

      }


      if (
        Number(
          fineForm.amount ||
          0
        ) <= 0
      ) {

        alert(
          "Please enter Fine Amount."
        );

        return;

      }


      if (
        !fineForm.appliedDate
      ) {

        alert(
          "Please select Applied Date."
        );

        return;

      }


      try {

        setLoading(true);


        const feeRef =
          getFeeRef(
            student.id
          );


        const feeSnap =
          await getDoc(
            feeRef
          );


        const oldFee =
          feeSnap.exists()
            ? feeSnap.data()
            : {
                uid:
                  student.id,

                studentId:
                  student.id,

                feeHeads: [],

                totalFee: 0,

                courseFee: 0,

                paidAmount: 0,

                dueFee: 0,

                isLocked: false
              };


        if (
          oldFee?.isLocked
        ) {

          alert(
            "Fee record is locked. Unlock first."
          );

          return;

        }


        const oldFeeHeads =
          oldFee.feeHeads ||
          [];


        const currentTime =
          new Date()
            .toISOString();


        /*
         * Automatically classify as
         * attendance_fine.
         */

        const attendance =
          fineForm.title
            .toLowerCase()
            .includes(
              "attendance"
            );


        const newFine = {
          id:
            `${Date.now()}_fine`,

          amountType:
            attendance
              ? "attendance_fine"
              : "fine",

          title:
            fineForm.title.trim(),

          amount:
            Number(
              fineForm.amount
            ),

          status:
            "pending",

          paymentMode: "",

          remarks: "",

          dueDate: "",

          appliedDate:
            fineForm.appliedDate,

          session:
            student.session ||
            "",

          academicMode:
            student.academicMode ||
            "",

          semesterOrYear:
            student.semesterOrYear ||
            "",

          section:
            student.section ||
            "",

          createdAt:
            currentTime,

          updatedAtText:
            currentTime
        };


        const updatedFeeHeads = [
          ...oldFeeHeads,
          newFine
        ];


        await saveStudentFeeRecord(
          student,
          feeRef,
          oldFee,
          feeSnap.exists(),
          updatedFeeHeads
        );


        if (attendance) {
          await syncAttendanceFineToAttendancePage(
            student,
            updatedFeeHeads,
            {
              source: "AddFinePopup"
            }
          );
        }


        setFineForm(
          getEmptyFineForm()
        );


        await fetchStudentsAndFees();


        alert(
          "Fine added successfully ✅"
        );


      } catch (error) {

        console.error(
          "Fine Error:",
          error
        );


        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     MARK ALL CLEAR
  ========================================================= */

  const markAllClear =
    async student => {

      if (!canEdit) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }


      if (!canAccessStudent(student)) {
        alert(
          "You cannot update a student from another college."
        );
        return;
      }


      if (
        !window.confirm(
          "Mark all pending Fee / Facility / Fine / Dues as paid?"
        )
      ) {

        return;

      }


      try {

        setLoading(true);


        const feeRef =
          getFeeRef(
            student.id
          );


        const feeSnap =
          await getDoc(
            feeRef
          );


        if (
          !feeSnap.exists()
        ) {

          alert(
            "Student fee record not found."
          );

          return;

        }


        const oldFee =
          feeSnap.data();


        const updatedFeeHeads =
          (
            oldFee.feeHeads ||
            []
          ).map(item => ({

            ...item,

            status:
              "paid",

            paymentMode:
              item.paymentMode ||
              "manual_clear",

            remarks:
              item.remarks ||
              "Marked All Clear",

            paidDate:
              item.paidDate ||
              new Date()
                .toISOString()
                .split("T")[0],

            updatedAtText:
              new Date()
                .toISOString()

          }));


        await saveStudentFeeRecord(
          student,
          feeRef,
          oldFee,
          true,
          updatedFeeHeads
        );


        await syncAttendanceFineToAttendancePage(
          student,
          updatedFeeHeads,
          {
            source: "MarkAllClear",
            locked: true
          }
        );


        await setDoc(
          feeRef,
          {
            isLocked: true,

            lockedAt:
              new Date()
                .toISOString(),

            lockReason:
              "Manually marked All Clear",

            updatedAt:
              serverTimestamp()
          },
          {
            merge: true
          }
        );


        await fetchStudentsAndFees();


        alert(
          "Record marked All Clear ✅"
        );


      } catch (error) {

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     LOCK / UNLOCK
  ========================================================= */

  const toggleLockStatus =
    async student => {

      if (!canEdit) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }


      if (!canAccessStudent(student)) {
        alert(
          "You cannot update a student from another college."
        );
        return;
      }


      try {

        setLoading(true);


        const feeRef =
          getFeeRef(
            student.id
          );


        const feeSnap =
          await getDoc(
            feeRef
          );


        if (
          !feeSnap.exists()
        ) {

          alert(
            "Student fee record not found."
          );

          return;

        }


        const oldFee =
          feeSnap.data();


        const nextLock =
          !oldFee.isLocked;


        const updatedFeeHeads =
          (oldFee.feeHeads || []).map(
            item =>
              isAttendanceFineItem(item)
                ? {
                    ...item,
                    locked: nextLock,
                    updatedAtText:
                      new Date().toISOString()
                  }
                : item
          );


        await setDoc(
          feeRef,
          {
            isLocked:
              nextLock,

            feeHeads:
              normalizeAttendanceFineHeads(
                updatedFeeHeads
              ),

            lockedAt:
              nextLock
                ? new Date()
                    .toISOString()
                : null,

            unlockedAt:
              !nextLock
                ? new Date()
                    .toISOString()
                : oldFee.unlockedAt ||
                  null,

            lockReason:
              nextLock
                ? "Manually Locked"
                : "",

            updatedAt:
              serverTimestamp()
          },
          {
            merge: true
          }
        );


        await syncAttendanceFineToAttendancePage(
          student,
          updatedFeeHeads,
          {
            source: "FeeLockSync",
            locked: nextLock
          }
        );


        await fetchStudentsAndFees();


        alert(
          nextLock
            ? "Record Locked ✅"
            : "Record Unlocked ✅"
        );


      } catch (error) {

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     GROUP FEE HEADS SEMESTER WISE
  ========================================================= */

  const groupFeeHeadsSemesterWise =
    studentId => {

      const feeHeads =
        getFeeHeads(
          studentId
        );


      const student =
        students.find(
          s =>
            s.id ===
            studentId
        );


      return feeHeads.reduce(
        (
          group,
          item,
          index
        ) => {

          const session =
            item.session ||
            student?.session ||
            "No Session";


          const academicMode =
            item.academicMode ||
            student?.academicMode ||
            "";


          const semesterOrYear =
            item.semesterOrYear ||
            student?.semesterOrYear ||
            "General";


          const section =
            item.section ||
            student?.section ||
            "N/A";


          const key =
            `${session} | ${academicMode} ${semesterOrYear} | Section ${section}`;


          if (
            !group[key]
          ) {

            group[key] =
              [];

          }


          group[key].push({
            ...item,

            feeIndex:
              index,

            session,

            academicMode,

            semesterOrYear,

            section
          });


          return group;

        },
        {}
      );

    };


  /* =========================================================
     EDIT RECORD
  ========================================================= */

  const getEditableFeeValue = (
    studentId,
    feeIndex,
    field,
    fallback
  ) => {

    const key =
      `${studentId}_${feeIndex}`;


    return (
      editingFeeHeads[
        key
      ]?.[field] ??
      fallback ??
      ""
    );

  };


  const handleEditableFeeChange = (
    studentId,
    feeIndex,
    field,
    value
  ) => {

    const key =
      `${studentId}_${feeIndex}`;


    setEditingFeeHeads(prev => ({
      ...prev,

      [key]: {
        ...(prev[key] ||
          {}),

        [field]:
          value
      }
    }));

  };


  /* =========================================================
     UPDATE SINGLE FEE HEAD
  ========================================================= */

  const updateSingleFeeHead =
    async (
      student,
      feeIndex
    ) => {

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


      try {

        setLoading(true);


        const key =
          `${student.id}_${feeIndex}`;


        const feeRef =
          getFeeRef(
            student.id
          );


        const feeSnap =
          await getDoc(
            feeRef
          );


        if (
          !feeSnap.exists()
        ) {

          alert(
            "Student Fee Record not found."
          );

          return;

        }


        const oldFee =
          feeSnap.data();


        if (
          oldFee.isLocked
        ) {

          alert(
            "Record is locked. Unlock first."
          );

          return;

        }


        const oldFeeHeads =
          oldFee.feeHeads ||
          [];


        if (
          !oldFeeHeads[
            feeIndex
          ]
        ) {

          alert(
            "Record not found."
          );

          return;

        }


        const edits =
          editingFeeHeads[
            key
          ] || {};


        const updatedFeeHeads =
          oldFeeHeads.map(
            (
              item,
              index
            ) => {

              if (
                index !==
                feeIndex
              ) {

                return item;

              }


              return {
                ...item,

                amountType:
                  edits.amountType ??
                  item.amountType ??
                  "fee",

                title:
                  edits.title ??
                  item.title ??
                  "",

                amount:
                  Number(
                    edits.amount ??
                    item.amount ??
                    0
                  ),

                status:
                  edits.status ??
                  item.status ??
                  "pending",

                appliedDate:
                  edits.appliedDate ??
                  item.appliedDate ??
                  "",

                paymentMode:
                  edits.paymentMode ??
                  item.paymentMode ??
                  "",

                dueDate:
                  edits.dueDate ??
                  item.dueDate ??
                  "",

                remarks:
                  edits.remarks ??
                  item.remarks ??
                  "",

                updatedAtText:
                  new Date()
                    .toISOString()
              };

            }
          );


        await saveStudentFeeRecord(
          student,
          feeRef,
          oldFee,
          true,
          updatedFeeHeads
        );


        if (
          isAttendanceFineItem(
            oldFeeHeads[feeIndex]
          ) ||
          isAttendanceFineItem(
            updatedFeeHeads[feeIndex]
          )
        ) {
          await syncAttendanceFineToAttendancePage(
            student,
            updatedFeeHeads,
            {
              source: "AttendanceFineEdit"
            }
          );
        }


        setEditingFeeHeads(
          prev => {

            const next = {
              ...prev
            };


            delete next[
              key
            ];


            return next;

          }
        );


        await fetchStudentsAndFees();


        alert(
          "Record updated successfully ✅"
        );


      } catch (error) {

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     FACILITY RECORDS
  ========================================================= */

  const getFacilityRecords =
    studentId => {

      return getFeeHeads(
        studentId
      ).filter(
        item =>
          item.amountType ===
          "facility"
      );

    };


  /* =========================================================
     FINE RECORDS
  ========================================================= */

  const getFineRecords =
    studentId => {

      return getFeeHeads(
        studentId
      ).filter(
        isFineItem
      );

    };


  /* =========================================================
     BULK AMOUNT IMPORT CONFIGURATION
  ========================================================= */

  const importAmountTypes = [
    "fee",
    "dues",
    "fine",
    "attendance_fine",
    "exam_fee",
    "library_fine",
    "sports_fine",
    "hostel_fee",
    "transport_fee",
    "facility",
    "other"
  ];


  const importStatuses = [
    "pending",
    "paid",
    "waived",
    "applied",
    "approved",
    "rejected"
  ];


  const importPaymentModes = [
    "",
    "cash",
    "upi",
    "bank_transfer",
    "cheque",
    "online",
    "manual_clear"
  ];


  /* =========================================================
     IMPORT HELPERS
  ========================================================= */

  const normalizeImportText = value =>
    String(value ?? "")
      .trim()
      .toLowerCase();


  const normalizeImportHeader = value =>
    String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");


  const getImportCell = (row, possibleHeaders) => {

    const keys = Object.keys(row || {});


    for (const header of possibleHeaders) {

      const normalizedHeader =
        normalizeImportHeader(header);


      const key = keys.find(
        item =>
          normalizeImportHeader(item) ===
          normalizedHeader
      );


      if (key !== undefined) {

        return String(
          row[key] ?? ""
        ).trim();

      }

    }


    return "";

  };


  const getImportNumber = value => {

    if (
      value === null ||
      value === undefined ||
      String(value).trim() === ""
    ) {

      return 0;

    }


    const cleaned =
      String(value)
        .replace(/,/g, "")
        .replace(/[₹\s]/g, "")
        .trim();


    const number =
      Number(cleaned);


    return Number.isFinite(number)
      ? number
      : NaN;

  };


  const normalizeImportDate = value => {

    const text =
      String(value ?? "")
        .trim();


    if (!text) {

      return "";

    }


    if (
      /^\d{4}-\d{2}-\d{2}$/.test(text)
    ) {

      const date =
        new Date(
          `${text}T00:00:00`
        );


      return Number.isNaN(
        date.getTime()
      )
        ? ""
        : text;

    }


    const parsed =
      new Date(text);


    if (
      Number.isNaN(
        parsed.getTime()
      )
    ) {

      return "";

    }


    const year =
      parsed.getFullYear();


    const month =
      String(
        parsed.getMonth() + 1
      ).padStart(2, "0");


    const day =
      String(
        parsed.getDate()
      ).padStart(2, "0");


    return `${year}-${month}-${day}`;

  };


  const findStudentForImport = ({
    registrationCode,
    rollNumber,
    email
  }) => {

    const errors = [];

    const supplied = [
      registrationCode,
      rollNumber,
      email
    ].filter(
      value =>
        String(value || "").trim()
    );


    if (
      supplied.length === 0
    ) {

      errors.push(
        "Registration Code, Roll Number or Email is required to identify the student."
      );


      return {
        student: null,
        errors
      };

    }


    const matchedStudents = [];


    if (
      registrationCode
    ) {

      const matches =
        students.filter(
          student =>
            normalizeImportText(
              student.registrationCode
            ) ===
            normalizeImportText(
              registrationCode
            )
        );


      if (
        matches.length === 0
      ) {

        errors.push(
          `Registration Code not found: ${registrationCode}`
        );

      } else if (
        matches.length > 1
      ) {

        errors.push(
          `Registration Code is not unique: ${registrationCode}`
        );

      } else {

        matchedStudents.push(
          matches[0]
        );

      }

    }


    if (
      rollNumber
    ) {

      const matches =
        students.filter(
          student =>
            normalizeImportText(
              student.rollNumber
            ) ===
            normalizeImportText(
              rollNumber
            )
        );


      if (
        matches.length === 0
      ) {

        errors.push(
          `Roll Number not found: ${rollNumber}`
        );

      } else if (
        matches.length > 1
      ) {

        errors.push(
          `Roll Number is not unique: ${rollNumber}`
        );

      } else {

        matchedStudents.push(
          matches[0]
        );

      }

    }


    if (
      email
    ) {

      const matches =
        students.filter(
          student =>
            normalizeImportText(
              student.email
            ) ===
            normalizeImportText(
              email
            )
        );


      if (
        matches.length === 0
      ) {

        errors.push(
          `Email not found: ${email}`
        );

      } else if (
        matches.length > 1
      ) {

        errors.push(
          `Email is not unique: ${email}`
        );

      } else {

        matchedStudents.push(
          matches[0]
        );

      }

    }


    const uniqueIds =
      [
        ...new Set(
          matchedStudents.map(
            student =>
              student.id
          )
        )
      ];


    if (
      uniqueIds.length > 1
    ) {

      errors.push(
        "Registration Code, Roll Number and Email refer to different students."
      );


      return {
        student: null,
        errors
      };

    }


    return {
      student:
        matchedStudents[0] ||
        null,
      errors
    };

  };


  const getImportAcademicContext = ({
    student,
    session,
    semesterOrYear,
    section
  }) => {

    const errors = [];


    if (!student) {

      return {
        session: "",
        academicMode: "",
        semesterOrYear: "",
        section: "",
        errors
      };

    }


    const department =
      allDepartments.find(
        item =>
          item.id ===
          student.departmentId
      );


    const resolvedSession =
      session ||
      student.session ||
      "";


    const resolvedSemester =
      semesterOrYear ||
      student.semesterOrYear ||
      "";


    const resolvedSection =
      section ||
      student.section ||
      "";


    const academicMode =
      department?.schemeType ||
      student.academicMode ||
      "";


    let sessionDoc = null;


    if (
      resolvedSession
    ) {

      sessionDoc =
        allSessions.find(
          item =>
            item.branchId ===
              student.branchId &&
            normalizeImportText(
              item.session
            ) ===
              normalizeImportText(
                resolvedSession
              )
        );


      if (
        allSessions.length > 0 &&
        !sessionDoc
      ) {

        errors.push(
          `Session "${resolvedSession}" is not valid for ${student.branchName || "the student's branch"}.`
        );

      }

    } else {

      errors.push(
        "Session is required."
      );

    }


    const units =
      Array.isArray(
        department?.schemeValues
      )
        ? department.schemeValues
        : [];


    if (
      !resolvedSemester
    ) {

      errors.push(
        "Semester / Year is required."
      );

    } else if (
      units.length > 0 &&
      !units.some(
        unit =>
          normalizeImportText(
            unit
          ) ===
          normalizeImportText(
            resolvedSemester
          )
      )
    ) {

      errors.push(
        `Semester / Year "${resolvedSemester}" is not valid for ${student.departmentName || "the student's department"}.`
      );

    }


    if (
      !resolvedSection
    ) {

      errors.push(
        "Section is required."
      );

    } else if (
      sessionDoc &&
      Array.isArray(
        sessionDoc.sections
      ) &&
      sessionDoc.sections.length > 0 &&
      !sessionDoc.sections.some(
        item =>
          normalizeImportText(
            item
          ) ===
          normalizeImportText(
            resolvedSection
          )
      )
    ) {

      errors.push(
        `Section "${resolvedSection}" is not valid for Session ${resolvedSession}.`
      );

    }


    return {
      session:
        resolvedSession,
      academicMode,
      semesterOrYear:
        resolvedSemester,
      section:
        resolvedSection,
      errors
    };

  };


  /* =========================================================
     DOWNLOAD IMPORT SAMPLE
  ========================================================= */

  const downloadAmountImportSample = () => {

    if (!canDownload) {
      alert(
        "You do not have Download permission."
      );
      return;
    }


    const sampleRows = [
      {
        "Registration Code": "ENTER_REG_CODE",
        "Roll Number": "ENTER_ROLL_NO",
        "Email": "student@example.com",
        "Student Name": "Student Name",
        "College": "Exact College Name",
        "Department": "Exact Department Name",
        "Branch": "Exact Branch Name",
        "Session": "2026-27",
        "Semester / Year": "Semester 1",
        "Section": "A",
        "Amount Type": "fee",
        "Title": "Admission / Course Fee",
        "Total Course Fee": 120000,
        "Paid Now": 20000,
        "Amount": "",
        "Status": "pending",
        "Payment Mode": "cash",
        "Due Date": "2026-10-10",
        "Applied Date":
          new Date()
            .toISOString()
            .split("T")[0],
        "Remarks": "Admission fee"
      },
      {
        "Registration Code": "ENTER_REG_CODE",
        "Roll Number": "ENTER_ROLL_NO",
        "Email": "student@example.com",
        "Student Name": "Student Name",
        "College": "Exact College Name",
        "Department": "Exact Department Name",
        "Branch": "Exact Branch Name",
        "Session": "2026-27",
        "Semester / Year": "Semester 1",
        "Section": "A",
        "Amount Type": "fine",
        "Title": "Attendance Fine",
        "Total Course Fee": "",
        "Paid Now": "",
        "Amount": 500,
        "Status": "pending",
        "Payment Mode": "",
        "Due Date": "2026-10-15",
        "Applied Date":
          new Date()
            .toISOString()
            .split("T")[0],
        "Remarks": "Attendance shortage"
      }
    ];


    const importSheet =
      XLSX.utils.json_to_sheet(
        sampleRows
      );


    importSheet["!cols"] = [
      { wch: 20 },
      { wch: 18 },
      { wch: 28 },
      { wch: 25 },
      { wch: 30 },
      { wch: 30 },
      { wch: 25 },
      { wch: 15 },
      { wch: 20 },
      { wch: 12 },
      { wch: 18 },
      { wch: 30 },
      { wch: 18 },
      { wch: 15 },
      { wch: 15 },
      { wch: 15 },
      { wch: 18 },
      { wch: 15 },
      { wch: 15 },
      { wch: 35 }
    ];


    const studentReference =
      students.map(
        student => ({
          "Registration Code":
            student.registrationCode || "",
          "Roll Number":
            student.rollNumber || "",
          "Student Name":
            student.name || "",
          "Email":
            student.email || "",
          "College":
            student.collegeName || "",
          "Department":
            student.departmentName || "",
          "Branch":
            student.branchName || "",
          "Session":
            student.session || "",
          "Academic Mode":
            student.academicMode || "",
          "Semester / Year":
            student.semesterOrYear || "",
          "Section":
            student.section || "",
          "Fee Record":
            studentFees[
              student.id
            ]
              ? "Exists"
              : "Not Created",
          "Lock Status":
            studentFees[
              student.id
            ]?.isLocked
              ? "Locked"
              : "Unlocked",
          "Current Course Fee":
            calculateDetailedBreakdown(
              student.id
            ).courseFeeTotal,
          "Current Pending":
            calculateFeeSummary(
              student.id
            ).pendingAmount
        })
      );


    const referenceSheet =
      XLSX.utils.json_to_sheet(
        studentReference.length
          ? studentReference
          : [
              {
                "Registration Code": "",
                "Roll Number": "",
                "Student Name": "",
                "Email": "",
                "College": "",
                "Department": "",
                "Branch": "",
                "Session": "",
                "Academic Mode": "",
                "Semester / Year": "",
                "Section": "",
                "Fee Record": "",
                "Lock Status": "",
                "Current Course Fee": "",
                "Current Pending": ""
              }
            ]
      );


    referenceSheet["!cols"] = [
      { wch: 20 },
      { wch: 18 },
      { wch: 28 },
      { wch: 28 },
      { wch: 30 },
      { wch: 30 },
      { wch: 25 },
      { wch: 15 },
      { wch: 18 },
      { wch: 20 },
      { wch: 12 },
      { wch: 15 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 }
    ];


    const instructionRows = [
      ["STUDENT FEE / DUES / FINE BULK IMPORT"],
      [""],
      ["Important", "Do not rename the columns in Amount_Import."],
      ["Student Match", "Provide Registration Code, Roll Number or Email. If more than one is provided, all must belong to the same student."],
      ["Amount Type", importAmountTypes.join(", ")],
      ["Status", importStatuses.join(", ")],
      ["Payment Mode", "cash, upi, bank_transfer, cheque, online, manual_clear"],
      ["Course Fee - New", "For Amount Type = fee and no existing Course Fee, enter Total Course Fee. Paid Now may be 0 or any value up to Total Course Fee."],
      ["Course Fee - Existing", "For an existing Course Fee, enter Paid Now as the installment. Total Course Fee is optional but, if entered, must match the existing Course Fee."],
      ["Other Charges", "For dues, fine, attendance_fine, exam_fee, library_fine, sports_fine, hostel_fee, transport_fee, facility or other, enter Amount."],
      ["Paid Status", "If Status = paid, Payment Mode is required."],
      ["Dates", "Use YYYY-MM-DD wherever possible."],
      ["Academic Validation", "Session, Semester / Year and Section are validated against the student's academic master data."],
      ["Locked Records", "Rows for locked fee records are rejected. Unlock the student first."],
      ["Duplicate Protection", "Exact duplicate rows inside the Excel file and duplicate existing non-course fee heads are rejected."],
      ["Import Behaviour", "Only valid rows are imported. Invalid rows remain visible in the preview with validation errors."],
      ["Reference", "Use Student_Reference to copy exact student details and review current fee/lock status."],
      ["Warning", "Do not upload the untouched example rows. Replace them with actual student data."]
    ];


    const instructionSheet =
      XLSX.utils.aoa_to_sheet(
        instructionRows
      );


    instructionSheet["!cols"] = [
      { wch: 25 },
      { wch: 115 }
    ];


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(
      workbook,
      importSheet,
      "Amount_Import"
    );


    XLSX.utils.book_append_sheet(
      workbook,
      referenceSheet,
      "Student_Reference"
    );


    XLSX.utils.book_append_sheet(
      workbook,
      instructionSheet,
      "Instructions"
    );


    XLSX.writeFile(
      workbook,
      "Student_Amount_Import_Sample.xlsx"
    );

  };


  /* =========================================================
     VALIDATE IMPORT ROWS
  ========================================================= */

  const validateAmountImportRows =
    rawRows => {

      const batchSignatures =
        new Set();


      /*
       * Simulates Course Fee balance while validating multiple
       * rows for the same student in one Excel file.
       */
      const simulatedCourse =
        new Map();


      return rawRows.map(
        (
          row,
          index
        ) => {

          const errors = [];


          const registrationCode =
            getImportCell(
              row,
              [
                "Registration Code",
                "registrationCode"
              ]
            );


          const rollNumber =
            getImportCell(
              row,
              [
                "Roll Number",
                "Roll No",
                "rollNumber"
              ]
            );


          const email =
            getImportCell(
              row,
              [
                "Email",
                "Email Address"
              ]
            );


          const studentName =
            getImportCell(
              row,
              [
                "Student Name",
                "Name"
              ]
            );


          const collegeName =
            getImportCell(
              row,
              [
                "College",
                "College Name"
              ]
            );


          const departmentName =
            getImportCell(
              row,
              [
                "Department",
                "Department Name"
              ]
            );


          const branchName =
            getImportCell(
              row,
              [
                "Branch",
                "Branch Name"
              ]
            );


          const amountType =
            normalizeImportText(
              getImportCell(
                row,
                [
                  "Amount Type",
                  "amountType"
                ]
              ) ||
              "fee"
            );


          const title =
            getImportCell(
              row,
              [
                "Title"
              ]
            );


          const totalCourseFee =
            getImportNumber(
              getImportCell(
                row,
                [
                  "Total Course Fee",
                  "Total Fee",
                  "totalFee"
                ]
              )
            );


          const paidNow =
            getImportNumber(
              getImportCell(
                row,
                [
                  "Paid Now",
                  "Paying Now",
                  "paidNow"
                ]
              )
            );


          const amount =
            getImportNumber(
              getImportCell(
                row,
                [
                  "Amount"
                ]
              )
            );


          const status =
            normalizeImportText(
              getImportCell(
                row,
                [
                  "Status"
                ]
              ) ||
              "pending"
            );


          const paymentMode =
            normalizeImportText(
              getImportCell(
                row,
                [
                  "Payment Mode",
                  "paymentMode"
                ]
              )
            );


          const dueDateRaw =
            getImportCell(
              row,
              [
                "Due Date",
                "dueDate"
              ]
            );


          const appliedDateRaw =
            getImportCell(
              row,
              [
                "Applied Date",
                "appliedDate"
              ]
            );


          const dueDate =
            dueDateRaw
              ? normalizeImportDate(
                  dueDateRaw
                )
              : "";


          const appliedDate =
            appliedDateRaw
              ? normalizeImportDate(
                  appliedDateRaw
                )
              : new Date()
                  .toISOString()
                  .split("T")[0];


          const remarks =
            getImportCell(
              row,
              [
                "Remarks",
                "Remark"
              ]
            );


          const session =
            getImportCell(
              row,
              [
                "Session"
              ]
            );


          const semesterOrYear =
            getImportCell(
              row,
              [
                "Semester / Year",
                "Semester",
                "Year",
                "semesterOrYear"
              ]
            );


          const section =
            getImportCell(
              row,
              [
                "Section"
              ]
            );


          /* =============================================
             STUDENT VALIDATION
          ============================================= */

          const studentMatch =
            findStudentForImport({
              registrationCode,
              rollNumber,
              email
            });


          errors.push(
            ...studentMatch.errors
          );


          const student =
            studentMatch.student;


          if (
            student &&
            !canAccessStudent(student)
          ) {
            errors.push(
              "Student belongs to another college and cannot be imported under the active role."
            );
          }


          if (
            student
          ) {

            if (
              studentFees[
                student.id
              ]?.isLocked
            ) {

              errors.push(
                "Student fee record is locked. Unlock it before importing."
              );

            }


            if (
              studentName &&
              normalizeImportText(
                studentName
              ) !==
                normalizeImportText(
                  student.name
                )
            ) {

              errors.push(
                `Student Name does not match ERP record (${student.name || ""}).`
              );

            }


            if (
              collegeName &&
              normalizeImportText(
                collegeName
              ) !==
                normalizeImportText(
                  student.collegeName
                )
            ) {

              errors.push(
                "College does not match the selected student."
              );

            }


            if (
              departmentName &&
              normalizeImportText(
                departmentName
              ) !==
                normalizeImportText(
                  student.departmentName
                )
            ) {

              errors.push(
                "Department does not match the selected student."
              );

            }


            if (
              branchName &&
              normalizeImportText(
                branchName
              ) !==
                normalizeImportText(
                  student.branchName
                )
            ) {

              errors.push(
                "Branch does not match the selected student."
              );

            }

          }


          /* =============================================
             ACADEMIC VALIDATION
          ============================================= */

          const academic =
            getImportAcademicContext({
              student,
              session,
              semesterOrYear,
              section
            });


          errors.push(
            ...academic.errors
          );


          /* =============================================
             GENERAL AMOUNT VALIDATION
          ============================================= */

          if (
            !importAmountTypes.includes(
              amountType
            )
          ) {

            errors.push(
              `Invalid Amount Type: ${amountType}`
            );

          }


          if (
            !title
          ) {

            errors.push(
              "Title is required."
            );

          }


          if (
            !importStatuses.includes(
              status
            )
          ) {

            errors.push(
              `Invalid Status: ${status}`
            );

          }


          if (
            !importPaymentModes.includes(
              paymentMode
            )
          ) {

            errors.push(
              `Invalid Payment Mode: ${paymentMode}`
            );

          }


          if (
            dueDateRaw &&
            !dueDate
          ) {

            errors.push(
              "Due Date is invalid. Use YYYY-MM-DD."
            );

          }


          if (
            appliedDateRaw &&
            !normalizeImportDate(
              appliedDateRaw
            )
          ) {

            errors.push(
              "Applied Date is invalid. Use YYYY-MM-DD."
            );

          }


          /* =============================================
             COURSE FEE VALIDATION
          ============================================= */

          let courseStateToCommit =
            null;


          if (
            amountType ===
            "fee" &&
            student
          ) {

            if (
              Number.isNaN(
                totalCourseFee
              )
            ) {

              errors.push(
                "Total Course Fee must be numeric."
              );

            }


            if (
              Number.isNaN(
                paidNow
              )
            ) {

              errors.push(
                "Paid Now must be numeric."
              );

            }


            if (
              paidNow < 0
            ) {

              errors.push(
                "Paid Now cannot be negative."
              );

            }


            const previousState =
              simulatedCourse.get(
                student.id
              );


            let state;


            if (
              previousState
            ) {

              state = {
                ...previousState
              };

            } else {

              const breakdown =
                calculateDetailedBreakdown(
                  student.id
                );


              state = {
                total:
                  Number(
                    breakdown.courseFeeTotal ||
                    0
                  ),
                pending:
                  Number(
                    breakdown.courseFeePending ||
                    0
                  ),
                exists:
                  Number(
                    breakdown.courseFeeTotal ||
                    0
                  ) > 0
              };

            }


            if (
              state.exists
            ) {

              if (
                totalCourseFee > 0 &&
                totalCourseFee !==
                  state.total
              ) {

                errors.push(
                  `Total Course Fee must match existing Course Fee ₹${money(state.total)}.`
                );

              }


              if (
                paidNow <= 0
              ) {

                errors.push(
                  "For an existing Course Fee, Paid Now must be greater than 0."
                );

              }


              if (
                paidNow >
                state.pending
              ) {

                errors.push(
                  `Paid Now cannot exceed remaining Course Fee ₹${money(state.pending)}.`
                );

              }


              if (
                paidNow > 0 &&
                paidNow <=
                  state.pending
              ) {

                state.pending =
                  Math.max(
                    state.pending -
                      paidNow,
                    0
                  );

              }

            } else {

              if (
                totalCourseFee <= 0
              ) {

                errors.push(
                  "Total Course Fee is required for the first Course Fee entry."
                );

              }


              if (
                totalCourseFee > 0 &&
                paidNow >
                  totalCourseFee
              ) {

                errors.push(
                  "Paid Now cannot exceed Total Course Fee."
                );

              }


              if (
                totalCourseFee > 0 &&
                paidNow >= 0 &&
                paidNow <=
                  totalCourseFee
              ) {

                state.total =
                  totalCourseFee;

                state.pending =
                  totalCourseFee -
                  paidNow;

                state.exists =
                  true;

              }

            }


            if (
              paidNow > 0 &&
              !paymentMode
            ) {

              errors.push(
                "Payment Mode is required when Paid Now is greater than 0."
              );

            }


            courseStateToCommit =
              state;

          }


          /* =============================================
             NON-COURSE AMOUNT VALIDATION
          ============================================= */

          if (
            amountType !==
            "fee"
          ) {

            if (
              Number.isNaN(
                amount
              )
            ) {

              errors.push(
                "Amount must be numeric."
              );

            } else if (
              amount <= 0
            ) {

              errors.push(
                "Amount must be greater than 0."
              );

            }


            if (
              status ===
                "paid" &&
              !paymentMode
            ) {

              errors.push(
                "Payment Mode is required when Status is Paid."
              );

            }

          }


          /* =============================================
             DUPLICATE ROW INSIDE EXCEL
          ============================================= */

          if (
            student
          ) {

            const signature = [
              student.id,
              amountType,
              normalizeImportText(
                title
              ),
              amountType ===
                "fee"
                ? `${totalCourseFee}|${paidNow}`
                : amount,
              academic.session,
              academic.semesterOrYear,
              academic.section,
              appliedDate
            ].join("|");


            if (
              batchSignatures.has(
                signature
              )
            ) {

              errors.push(
                "Duplicate row found in this Excel file."
              );

            } else {

              batchSignatures.add(
                signature
              );

            }


            /*
             * Prevent duplicate existing non-course heads.
             */

            if (
              amountType !==
              "fee"
            ) {

              const existingHeads =
                getFeeHeads(
                  student.id
                );


              const duplicateExisting =
                existingHeads.some(
                  item =>
                    normalizeImportText(
                      item.amountType
                    ) ===
                      amountType &&
                    normalizeImportText(
                      item.title
                    ) ===
                      normalizeImportText(
                        title
                      ) &&
                    Number(
                      item.amount ||
                      0
                    ) ===
                      Number(
                        amount ||
                        0
                      ) &&
                    normalizeImportText(
                      item.session
                    ) ===
                      normalizeImportText(
                        academic.session
                      ) &&
                    normalizeImportText(
                      item.semesterOrYear
                    ) ===
                      normalizeImportText(
                        academic.semesterOrYear
                      ) &&
                    normalizeImportText(
                      item.section
                    ) ===
                      normalizeImportText(
                        academic.section
                      ) &&
                    normalizeImportText(
                      item.appliedDate
                    ) ===
                      normalizeImportText(
                        appliedDate
                      )
                );


              if (
                duplicateExisting
              ) {

                errors.push(
                  "An identical fee / dues / fine record already exists for this student."
                );

              }

            }

          }


          /*
           * Only valid Course Fee rows affect validation
           * of later rows in the same workbook.
           */
          if (
            errors.length === 0 &&
            student &&
            amountType ===
              "fee" &&
            courseStateToCommit
          ) {

            simulatedCourse.set(
              student.id,
              courseStateToCommit
            );

          }


          return {
            rowNumber:
              index + 2,
            student,
            data: {
              registrationCode,
              rollNumber,
              email,
              studentName:
                student?.name ||
                studentName,
              collegeName:
                student?.collegeName ||
                collegeName,
              departmentName:
                student?.departmentName ||
                departmentName,
              branchName:
                student?.branchName ||
                branchName,
              amountType,
              title,
              totalCourseFee:
                Number.isNaN(
                  totalCourseFee
                )
                  ? 0
                  : totalCourseFee,
              paidNow:
                Number.isNaN(
                  paidNow
                )
                  ? 0
                  : paidNow,
              amount:
                Number.isNaN(
                  amount
                )
                  ? 0
                  : amount,
              status,
              paymentMode,
              dueDate,
              appliedDate,
              remarks,
              session:
                academic.session,
              academicMode:
                academic.academicMode,
              semesterOrYear:
                academic.semesterOrYear,
              section:
                academic.section
            },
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
     READ EXCEL FILE
  ========================================================= */

  const handleAmountImportFile =
    async e => {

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
       * Reset immediately so the same file
       * can be selected again after correction.
       */
      e.target.value = "";


      if (
        !file
      ) {

        return;

      }


      const fileName =
        file.name.toLowerCase();


      if (
        !fileName.endsWith(
          ".xlsx"
        ) &&
        !fileName.endsWith(
          ".xls"
        )
      ) {

        alert(
          "Please select an Excel file (.xlsx or .xls)."
        );

        return;

      }


      try {

        const buffer =
          await file.arrayBuffer();


        const workbook =
          XLSX.read(
            buffer,
            {
              type: "array"
            }
          );


        const importSheetName =
          workbook.SheetNames.find(
            name =>
              normalizeImportText(
                name
              ) ===
              "amount_import"
          ) ||
          workbook.SheetNames[0];


        if (
          !importSheetName
        ) {

          alert(
            "Excel file does not contain a worksheet."
          );

          return;

        }


        const worksheet =
          workbook.Sheets[
            importSheetName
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
          rawRows.length === 0
        ) {

          alert(
            "No import rows found in the Excel file."
          );

          return;

        }


        const validatedRows =
          validateAmountImportRows(
            rawRows
          );


        setImportFileName(
          file.name
        );


        setImportRows(
          validatedRows
        );


        setImportProgress({
          current: 0,
          total:
            validatedRows.filter(
              row =>
                row.errors.length ===
                0
            ).length
        });


        setShowImportModal(
          true
        );

      } catch (error) {

        console.error(
          "Excel read error:",
          error
        );


        alert(
          "Unable to read Excel file."
        );

      }

    };


  const validImportRows =
    useMemo(
      () =>
        importRows.filter(
          row =>
            row.errors.length ===
              0 &&
            row.importStatus !==
              "success"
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
     IMPORT VALID ROWS
  ========================================================= */

  const importValidAmountRows =
    async () => {

      if (!canImport) {
        alert(
          "You do not have Import permission."
        );
        return;
      }


      const rowsToImport =
        importRows.filter(
          row =>
            row.errors.length ===
              0 &&
            row.importStatus !==
              "success"
        );


      if (
        rowsToImport.length ===
        0
      ) {

        alert(
          "No valid rows are available for import."
        );

        return;

      }


      if (
        !window.confirm(
          `Import ${rowsToImport.length} valid fee / dues / fine record(s)?`
        )
      ) {

        return;

      }


      setImporting(
        true
      );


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


        try {

          const student =
            row.student;


          if (
            !student
          ) {

            throw new Error(
              "Student could not be resolved."
            );

          }


          if (!canAccessStudent(student)) {
            throw new Error(
              "Student belongs to another college."
            );
          }


          const data =
            row.data;


          const feeRef =
            getFeeRef(
              student.id
            );


          const feeSnap =
            await getDoc(
              feeRef
            );


          const oldFee =
            feeSnap.exists()
              ? feeSnap.data()
              : {
                  uid:
                    student.id,
                  studentId:
                    student.id,
                  feeHeads: [],
                  totalFee: 0,
                  courseFee: 0,
                  paidAmount: 0,
                  dueFee: 0,
                  isLocked: false
                };


          if (
            oldFee.isLocked
          ) {

            throw new Error(
              "Student fee record is locked."
            );

          }


          let oldFeeHeads =
            oldFee.feeHeads ||
            [];


          const newFeeHeads = [];


          const currentTime =
            new Date()
              .toISOString();


          /* =============================================
             COURSE FEE IMPORT
          ============================================= */

          if (
            data.amountType ===
            "fee"
          ) {

            const currentBreakdown =
              calculateDetailedBreakdownFromHeads(
                oldFeeHeads,
                Number(
                  oldFee.courseFee ||
                  oldFee.totalFee ||
                  0
                )
              );


            if (
              currentBreakdown.courseFeeTotal >
              0
            ) {

              if (
                data.totalCourseFee >
                  0 &&
                data.totalCourseFee !==
                  currentBreakdown.courseFeeTotal
              ) {

                throw new Error(
                  `Existing Course Fee is ₹${money(currentBreakdown.courseFeeTotal)}.`
                );

              }


              if (
                data.paidNow <= 0
              ) {

                throw new Error(
                  "Paid Now must be greater than 0 for an existing Course Fee."
                );

              }


              if (
                data.paidNow >
                currentBreakdown.courseFeePending
              ) {

                throw new Error(
                  `Payment exceeds remaining Course Fee ₹${money(currentBreakdown.courseFeePending)}.`
                );

              }


              const importStudentContext = {
                ...student,
                session:
                  data.session,
                academicMode:
                  data.academicMode,
                semesterOrYear:
                  data.semesterOrYear,
                section:
                  data.section
              };


              oldFeeHeads =
                applyPaymentToExistingCourseFee(
                  oldFeeHeads,
                  data.paidNow,
                  data.paymentMode,
                  data.remarks,
                  importStudentContext
                );

            } else {

              if (
                data.totalCourseFee <=
                0
              ) {

                throw new Error(
                  "Total Course Fee is required for the first Course Fee entry."
                );

              }


              if (
                data.paidNow >
                data.totalCourseFee
              ) {

                throw new Error(
                  "Paid Now cannot exceed Total Course Fee."
                );

              }


              const admissionGroupId =
                `excel_admission_${Date.now()}_${index}`;


              if (
                data.paidNow > 0
              ) {

                newFeeHeads.push({
                  id:
                    `${Date.now()}_excel_paid_${index}`,
                  admissionGroupId,
                  amountType:
                    "fee",
                  feePart:
                    "paid_at_admission",
                  title:
                    `${data.title} - Paid at Admission`,
                  amount:
                    data.paidNow,
                  originalTotalFee:
                    data.totalCourseFee,
                  status:
                    "paid",
                  paymentMode:
                    data.paymentMode,
                  remarks:
                    data.remarks,
                  dueDate: "",
                  paidDate:
                    data.appliedDate,
                  appliedDate:
                    data.appliedDate,
                  session:
                    data.session,
                  academicMode:
                    data.academicMode,
                  semesterOrYear:
                    data.semesterOrYear,
                  section:
                    data.section,
                  importSource:
                    "excel",
                  createdAt:
                    currentTime,
                  updatedAtText:
                    currentTime
                });

              }


              const balance =
                Math.max(
                  data.totalCourseFee -
                    data.paidNow,
                  0
                );


              if (
                balance > 0
              ) {

                newFeeHeads.push({
                  id:
                    `${Date.now()}_excel_balance_${index}`,
                  admissionGroupId,
                  amountType:
                    "fee",
                  feePart:
                    "balance",
                  title:
                    `${data.title} - Balance Fee`,
                  amount:
                    balance,
                  originalTotalFee:
                    data.totalCourseFee,
                  status:
                    "pending",
                  paymentMode: "",
                  remarks:
                    data.remarks,
                  dueDate:
                    data.dueDate,
                  appliedDate:
                    data.appliedDate,
                  session:
                    data.session,
                  academicMode:
                    data.academicMode,
                  semesterOrYear:
                    data.semesterOrYear,
                  section:
                    data.section,
                  importSource:
                    "excel",
                  createdAt:
                    currentTime,
                  updatedAtText:
                    currentTime
                });

              }

            }

          }


          /* =============================================
             DUES / FINE / FACILITY / OTHER IMPORT
          ============================================= */

          else {

            newFeeHeads.push({
              id:
                `${Date.now()}_excel_${index}`,
              amountType:
                data.amountType,
              title:
                data.title,
              amount:
                Number(
                  data.amount ||
                  0
                ),
              status:
                data.status,
              paymentMode:
                data.paymentMode,
              remarks:
                data.remarks,
              dueDate:
                data.dueDate,
              appliedDate:
                data.appliedDate,
              paidDate:
                data.status ===
                  "paid"
                  ? data.appliedDate
                  : "",
              session:
                data.session,
              academicMode:
                data.academicMode,
              semesterOrYear:
                data.semesterOrYear,
              section:
                data.section,
              facilityOpted:
                data.amountType ===
                "facility",
              importSource:
                "excel",
              createdAt:
                currentTime,
              updatedAtText:
                currentTime
            });

          }


          const updatedFeeHeads = [
            ...oldFeeHeads,
            ...newFeeHeads
          ];


          await saveStudentFeeRecord(
            student,
            feeRef,
            oldFee,
            feeSnap.exists(),
            updatedFeeHeads
          );


          if (
            data.amountType ===
              "attendance_fine" ||
            String(data.title || "")
              .toLowerCase()
              .includes("attendance")
          ) {
            await syncAttendanceFineToAttendancePage(
              student,
              updatedFeeHeads,
              {
                source: "AttendanceFineImport"
              }
            );
          }


          updatedRows[index] = {
            ...row,
            importStatus:
              "success",
            importMessage:
              "Imported successfully"
          };

        } catch (error) {

          console.error(
            `Amount import row ${row.rowNumber}:`,
            error
          );


          updatedRows[index] = {
            ...row,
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


      await fetchStudentsAndFees();


      setImporting(
        false
      );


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
     EXPORT ROWS
  ========================================================= */

  const getExportRows = () => {

    const rows = [];


    filteredStudents.forEach(
      student => {

        const feeRecord =
          studentFees[
            student.id
          ];


        const feeHeads =
          feeRecord?.feeHeads ||
          [];


        if (
          feeHeads.length ===
          0
        ) {

          rows.push({
            registrationCode:
              student.registrationCode ||
              "",

            rollNumber:
              student.rollNumber ||
              "",

            studentName:
              student.name ||
              "",

            email:
              student.email ||
              "",

            collegeName:
              student.collegeName ||
              "",

            departmentName:
              student.departmentName ||
              "",

            branchName:
              student.branchName ||
              "",

            session:
              student.session ||
              "",

            semesterOrYear:
              `${student.academicMode || ""} - ${student.semesterOrYear || ""}`,

            section:
              student.section ||
              "",

            amountType: "",

            title: "",

            amount: "",

            status:
              feeRecord?.status ||
              "No Fee Record",

            appliedDate: "",

            paymentMode: "",

            dueDate: "",

            remarks: "",

            lockStatus:
              feeRecord?.isLocked
                ? "Locked"
                : "Unlocked",

            createdAt: "",

            updatedAtText: ""
          });

        } else {

          feeHeads.forEach(
            item => {

              rows.push({
                registrationCode:
                  student.registrationCode ||
                  "",

                rollNumber:
                  student.rollNumber ||
                  "",

                studentName:
                  student.name ||
                  "",

                email:
                  student.email ||
                  "",

                collegeName:
                  student.collegeName ||
                  "",

                departmentName:
                  student.departmentName ||
                  "",

                branchName:
                  student.branchName ||
                  "",

                session:
                  item.session ||
                  student.session ||
                  "",

                semesterOrYear:
                  `${item.academicMode || student.academicMode || ""} - ${item.semesterOrYear || student.semesterOrYear || ""}`,

                section:
                  item.section ||
                  student.section ||
                  "",

                amountType:
                  item.amountType ||
                  "",

                title:
                  item.title ||
                  "",

                amount:
                  item.amount ||
                  0,

                status:
                  item.status ||
                  "",

                appliedDate:
                  item.appliedDate ||
                  "",

                paymentMode:
                  item.paymentMode ||
                  "",

                dueDate:
                  item.dueDate ||
                  "",

                remarks:
                  item.remarks ||
                  "",

                lockStatus:
                  feeRecord?.isLocked
                    ? "Locked"
                    : "Unlocked",

                createdAt:
                  item.createdAt ||
                  "",

                updatedAtText:
                  item.updatedAtText ||
                  ""
              });

            }
          );

        }

      }
    );


    return rows;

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


    const rows =
      getExportRows();


    let table =
      "<table><thead><tr>";


    exportColumns.forEach(
      col => {

        const label =
          exportableColumns.find(
            item =>
              item.key ===
              col
          )?.label ||
          col;


        table +=
          `<th>${label}</th>`;

      }
    );


    table +=
      "</tr></thead><tbody>";


    rows.forEach(row => {

      table += "<tr>";


      exportColumns.forEach(
        col => {

          table +=
            `<td>${row[col] ?? ""}</td>`;

        }
      );


      table += "</tr>";

    });


    table +=
      "</tbody></table>";


    const blob =
      new Blob(
        [table],
        {
          type:
            "application/vnd.ms-excel"
        }
      );


    const url =
      URL.createObjectURL(
        blob
      );


    const a =
      document.createElement(
        "a"
      );


    a.href =
      url;


    a.download =
      "student_amount_records.xls";


    a.click();


    URL.revokeObjectURL(
      url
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


    const rows =
      getExportRows();


    let html = `
      <html>
        <head>

          <title>
            Student Amount Records
          </title>

          <style>

            body {
              font-family: Arial, sans-serif;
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
              border: 1px solid #333;
              padding: 5px;
              text-align: left;
            }

            th {
              background: #f1f1f1;
            }

          </style>

        </head>

        <body>

          <h3>
            Student Amount Records
          </h3>

          <table>

            <thead>

              <tr>
    `;


    exportColumns.forEach(
      col => {

        const label =
          exportableColumns.find(
            item =>
              item.key ===
              col
          )?.label ||
          col;


        html +=
          `<th>${label}</th>`;

      }
    );


    html +=
      "</tr></thead><tbody>";


    rows.forEach(row => {

      html += "<tr>";


      exportColumns.forEach(
        col => {

          html +=
            `<td>${row[col] ?? ""}</td>`;

        }
      );


      html += "</tr>";

    });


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
        "Please allow popup to export PDF."
      );

      return;

    }


    printWindow.document.write(
      html
    );


    printWindow.document.close();


    printWindow.print();

  };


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
              Student Hub
            </li>
            <li className="breadcrumb-item active">
              Add Fees / Dues / Fine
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
              Student Hub
            </li>
            <li className="breadcrumb-item active">
              Add Fees / Dues / Fine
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
                    Active Role: {" "}
                    <strong>{activeRole}</strong>
                  </small>

                  <small className="d-block">
                    Page: {" "}
                    <strong>{pagePath}</strong>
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
            Student Hub
          </li>

          <li className="breadcrumb-item active">
            Add Fees / Dues / Fine
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">
            <div className="col-12">
              <div className="alert alert-info">
                Showing fee records only for {" "}
                <strong>
                  {
                    colleges.find(
                      item =>
                        item.id ===
                        currentUserCollegeId
                    )?.name ||
                    currentUserCollegeName ||
                    "Assigned College"
                  }
                </strong>.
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


            {/* =================================================
                MAIN CARD
            ================================================= */}

            <div className="card mb-3">

              {/* =================================================
                  PAGE TOOLBAR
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
                      Add Student Fees / Dues / Fine
                    </u>

                  </div>


                  <div
                    className="d-flex flex-wrap align-items-center"
                    style={{
                      gap: "7px"
                    }}
                  >

                    {canDownload && (
                      <button
                        type="button"
                        className="btn btn-info btn-sm"
                        onClick={
                          downloadAmountImportSample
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
                          onClick={() =>
                            importFileRef.current?.click()
                          }
                        >
                          Upload Amount Excel
                        </button>


                        <input
                          ref={
                            importFileRef
                          }
                          type="file"
                          accept=".xlsx,.xls"
                          style={{
                            display: "none"
                          }}
                          onChange={
                            handleAmountImportFile
                          }
                        />
                      </>
                    )}


                    <span
                      className="badge bg-info d-flex align-items-center"
                      style={{
                        padding: "7px 12px"
                      }}
                    >
                      Showing: {filteredStudents.length}
                    </span>

                  </div>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    SEARCH / FILTER / EXPORT
                ================================================= */}

                <div
                  className="mb-4"
                  style={{
                    border: "1px solid #e5e8ed",
                    borderRadius: "6px",
                    background: "#f8f9fb",
                    padding: "15px"
                  }}
                >

                  <div
                    className="d-flex justify-content-between align-items-center mb-3"
                    style={{
                      borderBottom: "1px solid #e5e8ed",
                      paddingBottom: "10px"
                    }}
                  >

                    <h6
                      className="mb-0"
                      style={{
                        fontWeight: "600",
                        fontSize: "14px"
                      }}
                    >
                      Search, Filter & Export
                    </h6>


                    {(searchText ||
                      filters.collegeId ||
                      filters.departmentId ||
                      filters.branchId ||
                      filters.session ||
                      filters.semesterOrYear ||
                      filters.section) && (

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


                  {/* ================= FIRST ROW ================= */}

                  <div className="row gutters align-items-end">


                    {/* Search */}

                    <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Search Student
                        </label>


                        <div className="input-group">

                          <div className="input-group-prepend">

                            <span
                              className="input-group-text"
                              style={{
                                height: "38px"
                              }}
                            >
                              🔍
                            </span>

                          </div>


                          <input
                            className="form-control"
                            style={{
                              height: "38px"
                            }}
                            placeholder="Name, roll no, registration code, email..."
                            value={
                              searchText
                            }
                            onChange={e =>
                              setSearchText(
                                e.target.value
                              )
                            }
                          />

                        </div>

                      </div>

                    </div>


                    {/* College */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          College
                        </label>


                        {isSuperAdmin ? (

                          <select
                            className="form-control"
                            style={{
                              height: "38px"
                            }}
                            name="collegeId"
                            value={
                              filters.collegeId
                            }
                            onChange={
                              handleFilterChange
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
                              height: "38px"
                            }}
                            value={
                              colleges.find(
                                item =>
                                  item.id ===
                                  currentUserCollegeId
                              )?.name ||
                              currentUserCollegeName ||
                              "Assigned College"
                            }
                            readOnly
                          />

                        )}

                      </div>

                    </div>


                    {/* Department */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Department
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height: "38px"
                          }}
                          name="departmentId"
                          value={
                            filters.departmentId
                          }
                          onChange={
                            handleFilterChange
                          }
                          disabled={
                            !filters.collegeId
                          }
                        >

                          <option value="">
                            All Departments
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


                    {/* Branch */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Branch
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height: "38px"
                          }}
                          name="branchId"
                          value={
                            filters.branchId
                          }
                          onChange={
                            handleFilterChange
                          }
                          disabled={
                            !filters.departmentId
                          }
                        >

                          <option value="">
                            All Branches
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


                    {/* Session */}

                    <div className="col-xl-2 col-lg-2 col-md-3 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Session
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height: "38px"
                          }}
                          name="session"
                          value={
                            filters.session
                          }
                          onChange={
                            handleFilterChange
                          }
                          disabled={
                            !filters.branchId
                          }
                        >

                          <option value="">
                            All Sessions
                          </option>


                          {sessions.map(
                            item => (

                              <option
                                key={
                                  item.id
                                }
                                value={
                                  item.session
                                }
                              >
                                {
                                  item.session
                                }
                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>

                  </div>


                  {/* ================= SECOND ROW ================= */}

                  <div className="row gutters align-items-end">


                    {/* Semester / Year */}

                    <div className="col-xl-3 col-lg-3 col-md-4 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Semester / Year
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height: "38px"
                          }}
                          name="semesterOrYear"
                          value={
                            filters.semesterOrYear
                          }
                          onChange={
                            handleFilterChange
                          }
                          disabled={
                            !filters.session
                          }
                        >

                          <option value="">
                            All Semester / Year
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
                                  filters.academicMode
                                }{" "}
                                -{" "}
                                {
                                  unit
                                }
                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    {/* Section */}

                    <div className="col-xl-2 col-lg-2 col-md-4 col-sm-6">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Section
                        </label>


                        <select
                          className="form-control"
                          style={{
                            height: "38px"
                          }}
                          name="section"
                          value={
                            filters.section
                          }
                          onChange={
                            handleFilterChange
                          }
                          disabled={
                            !filters.semesterOrYear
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


                    {/* Export */}

                    <div className="col-xl-4 col-lg-4 col-md-8 col-sm-12">

                      <div className="form-group mb-2">

                        <label
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            marginBottom: "6px"
                          }}
                        >
                          Export Filtered Records
                        </label>


                        {canExport ? (

                          <div className="dropdown">

                            <button
                              type="button"
                              className="btn btn-success dropdown-toggle w-100"
                              data-bs-toggle="dropdown"
                              data-toggle="dropdown"
                              data-bs-auto-close="outside"
                              style={{
                                height: "38px"
                              }}
                            >
                              Export Options
                            </button>


                          <div
                            className="dropdown-menu dropdown-menu-end p-3"
                            style={{
                              minWidth: "330px",
                              maxHeight: "500px",
                              overflowY: "auto"
                            }}
                          >

                            <div
                              className="mb-2"
                              style={{
                                fontWeight: "600",
                                fontSize: "13px"
                              }}
                            >
                              Select Export Fields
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
                                    id={`amount-export-${column.key}`}
                                    checked={
                                      exportColumns.includes(
                                        column.key
                                      )
                                    }
                                    onChange={e => {

                                      if (
                                        e.target.checked
                                      ) {

                                        setExportColumns(
                                          prev => [
                                            ...prev,
                                            column.key
                                          ]
                                        );

                                      } else {

                                        setExportColumns(
                                          prev =>
                                            prev.filter(
                                              item =>
                                                item !==
                                                column.key
                                            )
                                        );

                                      }

                                    }}
                                  />


                                  <label
                                    className="form-check-label"
                                    htmlFor={`amount-export-${column.key}`}
                                  >
                                    {
                                      column.label
                                    }
                                  </label>

                                </div>

                              )
                            )}


                            <hr className="my-2" />


                            <small className="text-muted d-block mb-2">

                              {
                                exportColumns.length
                              } field(s) selected

                              {" | "}

                              {
                                filteredStudents.length
                              } student(s) filtered

                            </small>


                            <div className="row gutters">

                              <div className="col-6">

                                <button
                                  type="button"
                                  className="btn btn-success btn-sm w-100"
                                  disabled={
                                    exportColumns.length ===
                                      0
                                  }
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
                                  disabled={
                                    exportColumns.length ===
                                      0
                                  }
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

                        ) : (

                          <button
                            type="button"
                            className="btn btn-secondary w-100"
                            style={{
                              height: "38px"
                            }}
                            disabled
                          >
                            Export Disabled
                          </button>

                        )}

                      </div>

                    </div>


                    {/* Quick import info */}

                    <div className="col-xl-3 col-lg-3 col-md-12 col-sm-12">

                      <div
                        className="border rounded px-3 py-2 mb-2"
                        style={{
                          minHeight: "38px",
                          background: "#fff"
                        }}
                      >

                        <small className="text-muted d-block">
                          Bulk Excel Import
                        </small>

                        <strong
                          style={{
                            fontSize: "12px"
                          }}
                        >
                          Fee + Dues + Fine + Facility
                        </strong>

                      </div>

                    </div>

                  </div>


                  {/* ================= ACTIVE FILTERS ================= */}

                  {(searchText ||
                    filters.collegeId ||
                    filters.departmentId ||
                    filters.branchId ||
                    filters.session ||
                    filters.semesterOrYear ||
                    filters.section) && (

                    <div
                      className="mt-2 pt-2 d-flex flex-wrap align-items-center"
                      style={{
                        borderTop: "1px solid #e5e8ed",
                        gap: "5px"
                      }}
                    >

                      <small
                        className="text-muted"
                        style={{
                          fontWeight: "600",
                          lineHeight: "25px"
                        }}
                      >
                        Active Filters:
                      </small>


                      {filters.collegeId && (

                        <span className="badge bg-info">
                          College:{" "}
                          {
                            colleges.find(
                              item =>
                                item.id ===
                                filters.collegeId
                            )?.name
                          }
                        </span>

                      )}


                      {filters.departmentId && (

                        <span className="badge bg-info">
                          Department:{" "}
                          {
                            departments.find(
                              item =>
                                item.id ===
                                filters.departmentId
                            )?.name
                          }
                        </span>

                      )}


                      {filters.branchId && (

                        <span className="badge bg-secondary">
                          Branch:{" "}
                          {
                            branches.find(
                              item =>
                                item.id ===
                                filters.branchId
                            )?.name
                          }
                        </span>

                      )}


                      {filters.session && (

                        <span className="badge bg-dark">
                          Session:{" "}
                          {
                            filters.session
                          }
                        </span>

                      )}


                      {filters.semesterOrYear && (

                        <span className="badge bg-info">
                          {
                            filters.academicMode
                          }{" "}
                          {
                            filters.semesterOrYear
                          }
                        </span>

                      )}


                      {filters.section && (

                        <span className="badge bg-success">
                          Section:{" "}
                          {
                            filters.section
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

                <div className="card">

                  <div className="card-header">

                    <b>
                      Student Fee Records
                    </b>

                  </div>


                  <div className="card-body table-responsive">

                    <table
                      className="table table-bordered mb-0"
                      style={{
                        minWidth: "1500px"
                      }}
                    >

                      <thead>

                        <tr>

                          <th>
                            Reg. Code
                          </th>

                          <th>
                            Roll No
                          </th>

                          <th>
                            Name
                          </th>

                          <th>
                            Branch
                          </th>

                          <th>
                            Session
                          </th>

                          <th>
                            Sem / Year
                          </th>

                          <th>
                            Section
                          </th>

                          <th>
                            Course Fee
                          </th>

                          <th>
                            Paid
                          </th>

                          <th>
                            Facility
                          </th>

                          <th>
                            Fine
                          </th>

                          <th>
                            Pending
                          </th>

                          <th>
                            Attendance Fine
                          </th>

                          <th>
                            Lock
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

                        {filteredStudents.map(
                          student => {

                            const summary =
                              calculateFeeSummary(
                                student.id
                              );


                            const breakdown =
                              calculateDetailedBreakdown(
                                student.id
                              );


                            const feeRecord =
                              studentFees[
                                student.id
                              ];


                            return (

                              <tr
                                key={
                                  student.id
                                }
                              >

                                <td>
                                  {student.registrationCode}
                                </td>

                                <td>
                                  {student.rollNumber}
                                </td>

                                <td>
                                  {student.name}
                                </td>

                                <td>
                                  {student.branchName}
                                </td>

                                <td>
                                  {student.session}
                                </td>

                                <td>

                                  {student.academicMode} - {student.semesterOrYear}

                                </td>

                                <td>
                                  {student.section}
                                </td>


                                {/* Course Fee */}

                                <td>

                                  <b>

                                    ₹{money(
                                      breakdown.courseFeeTotal
                                    )}

                                  </b>

                                </td>


                                {/* Paid */}

                                <td className="text-success">

                                  ₹{money(
                                    summary.paidAmount
                                  )}

                                </td>


                                {/* Facility */}

                                <td>

                                  ₹{money(
                                    breakdown.facilityTotal
                                  )}

                                </td>


                                {/* Fine */}

                                <td>

                                  ₹{money(
                                    breakdown.fineTotal
                                  )}

                                </td>


                                {/* Pending */}

                                <td className="text-danger fw-bold">

                                  ₹{money(
                                    summary.pendingAmount
                                  )}

                                </td>


                                {/* Attendance Fine */}

                                <td>

                                  ₹{money(
                                    breakdown.attendanceFine
                                  )}

                                </td>


                                {/* Lock */}

                                <td>

                                  {feeRecord?.isLocked
                                    ? "Locked"
                                    : "Unlocked"
                                  }

                                </td>


                                {/* Status */}

                                <td>

                                  {feeRecord
                                    ? summary.status
                                    : "No Fee Record"
                                  }

                                </td>


                                {/* Action */}

                                <td
                                  style={{
                                    whiteSpace:
                                      "nowrap"
                                  }}
                                >

                                  {canAdd && (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm me-1"
                                      disabled={
                                        feeRecord?.isLocked
                                      }
                                      onClick={() =>
                                        openAddAmountModal(
                                          student
                                        )
                                      }
                                    >

                                      + Add

                                    </button>
                                  )}


                                  <button
                                    type="button"
                                    className="btn btn-info btn-sm me-1"
                                    onClick={() => {

                                      setViewStudent(
                                        student
                                      );

                                      setFineForm(
                                        getEmptyFineForm()
                                      );

                                      setOpenSemester("");

                                      setEditingFeeHeads({});

                                    }}
                                  >

                                    View

                                  </button>


                                  {canEdit && (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm me-1"
                                        disabled={
                                          !feeRecord ||
                                          feeRecord?.isLocked
                                        }
                                        onClick={() =>
                                          markAllClear(
                                            student
                                          )
                                        }
                                      >

                                        All Clear

                                      </button>


                                      <button
                                        type="button"
                                        className={
                                          feeRecord?.isLocked
                                            ? "btn btn-warning btn-sm"
                                            : "btn btn-secondary btn-sm"
                                        }
                                        disabled={
                                          !feeRecord
                                        }
                                        onClick={() =>
                                          toggleLockStatus(
                                            student
                                          )
                                        }
                                      >

                                        {feeRecord?.isLocked
                                          ? "Unlock"
                                          : "Lock"
                                        }

                                      </button>
                                    </>
                                  )}

                                </td>

                              </tr>

                            );

                          }
                        )}


                        {filteredStudents.length ===
                          0 && (

                          <tr>

                            <td
                              colSpan="16"
                              className="text-center"
                            >

                              No students found

                            </td>

                          </tr>

                        )}

                      </tbody>

                    </table>

                  </div>

                </div>

              </div>

            </div>


            {/* =================================================
                ADD FEE / PAYMENT MODAL
            ================================================= */}

            {showAddModal &&
              selectedStudent &&
              canAdd && (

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
                      submitAmount
                    }
                  >


                    {/* Header */}

                    <div
                      className="modal-header"
                      style={
                        modalFixedSectionStyle
                      }
                    >

                      <h5 className="modal-title">

                        Add Amount / Facility - {selectedStudent.name}

                      </h5>


                      <button
                        type="button"
                        className="btn-close"
                        onClick={() => {

                          setShowAddModal(
                            false
                          );

                          setSelectedStudent(
                            null
                          );

                        }}
                      />

                    </div>


                    {/* Body */}

                    <div
                      className="modal-body"
                      style={
                        modalBodyStyle
                      }
                    >


                      {/* Student Info */}

                      <div className="alert alert-info">

                        <b>
                          Student:
                        </b>{" "}

                        {selectedStudent.name}

                        &nbsp; | &nbsp;

                        <b>
                          Roll:
                        </b>{" "}

                        {selectedStudent.rollNumber}

                        &nbsp; | &nbsp;

                        <b>
                          Registration:
                        </b>{" "}

                        {selectedStudent.registrationCode}


                        <br />


                        <b>
                          Existing Course Fee:
                        </b>{" "}

                        ₹{money(
                          existingBreakdown.courseFeeTotal
                        )}

                        &nbsp; | &nbsp;


                        <b>
                          Existing Paid:
                        </b>{" "}

                        <span className="text-success">

                          ₹{money(
                            existingBreakdown.courseFeePaid
                          )}

                        </span>

                        &nbsp; | &nbsp;


                        <b>
                          Existing Pending:
                        </b>{" "}

                        <span className="text-danger">

                          ₹{money(
                            existingPending
                          )}

                        </span>

                      </div>


                      {/* =================================================
                          AMOUNT FORM
                      ================================================= */}

                      <div className="border p-3 mb-3">

                        <div className="row">


                          {/* Type */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Amount Type

                            </label>


                            <select
                              className="form-control"
                              value={
                                amountForm.amountType
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  amountType:
                                    e.target.value,

                                  amount: "",

                                  paidNow: "",

                                  /*
                                   * Do NOT erase existing
                                   * totalFee unnecessarily.
                                   */
                                  totalFee:
                                    hasExistingCourseFee
                                      ? String(
                                          existingBreakdown.courseFeeTotal
                                        )
                                      : amountForm.totalFee
                                })
                              }
                            >

                              <option value="fee">
                                Fee
                              </option>

                              <option value="dues">
                                Dues
                              </option>

                              <option value="fine">
                                Fine
                              </option>

                              <option value="attendance_fine">
                                Attendance Fine
                              </option>

                              <option value="exam_fee">
                                Exam Fee
                              </option>

                              <option value="library_fine">
                                Library Fine
                              </option>

                              <option value="sports_fine">
                                Sports Fine
                              </option>

                              <option value="hostel_fee">
                                Hostel Fee
                              </option>

                              <option value="transport_fee">
                                Transport Fee
                              </option>

                              <option value="facility">
                                Facility
                              </option>

                              <option value="other">
                                Other
                              </option>

                            </select>

                          </div>


                          {/* Title */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Title

                            </label>


                            <input
                              className="form-control"
                              placeholder="Fee / Fine / Dues Title"
                              value={
                                amountForm.title
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  title:
                                    e.target.value
                                })
                              }
                            />

                          </div>


                          {/* =================================================
                              COURSE FEE
                          ================================================= */}

                          {amountForm.amountType ===
                          "fee" ? (

                            <>

                              {/* Total Course Fee */}

                              <div className="col-md-4 mb-3">

                                <label className="form-label fw-bold">

                                  Total Course Fee

                                </label>


                                <div className="input-group">

                                  <span className="input-group-text">

                                    ₹

                                  </span>


                                  <input
                                    type="number"
                                    min="0"
                                    className="form-control fw-bold"
                                    placeholder="120000"
                                    value={
                                      hasExistingCourseFee
                                        ? existingBreakdown.courseFeeTotal
                                        : amountForm.totalFee
                                    }
                                    readOnly={
                                      hasExistingCourseFee
                                    }
                                    onChange={e =>
                                      setAmountForm({
                                        ...amountForm,

                                        totalFee:
                                          e.target.value
                                      })
                                    }
                                  />

                                </div>


                                {hasExistingCourseFee && (

                                  <small className="text-muted">

                                    Course Fee already registered. New payment will reduce its balance.

                                  </small>

                                )}

                              </div>


                              {/* Paying Now */}

                              <div className="col-md-4 mb-3">

                                <label className="form-label fw-bold">

                                  Paying Right Now

                                </label>


                                <div className="input-group">

                                  <span className="input-group-text">

                                    ₹

                                  </span>


                                  <input
                                    type="number"
                                    min="0"
                                    className="form-control"
                                    placeholder="20000"
                                    value={
                                      amountForm.paidNow
                                    }
                                    onChange={e =>
                                      setAmountForm({
                                        ...amountForm,

                                        paidNow:
                                          e.target.value
                                      })
                                    }
                                  />

                                </div>

                              </div>


                              {/* Balance */}

                              <div className="col-md-4 mb-3">

                                <label className="form-label fw-bold">

                                  Course Fee Balance

                                </label>


                                <div className="input-group">

                                  <span className="input-group-text">

                                    ₹

                                  </span>


                                  <input
                                    className="form-control text-danger fw-bold"
                                    value={
                                      money(
                                        feeBalance
                                      )
                                    }
                                    readOnly
                                  />

                                </div>

                              </div>

                            </>

                          ) : (

                            /* =============================================
                               NORMAL AMOUNT
                            ============================================= */

                            <div className="col-md-4 mb-3">

                              <label className="form-label fw-bold">

                                Amount

                              </label>


                              <div className="input-group">

                                <span className="input-group-text">

                                  ₹

                                </span>


                                <input
                                  type="number"
                                  min="0"
                                  className="form-control"
                                  placeholder="Amount"
                                  value={
                                    amountForm.amount
                                  }
                                  onChange={e =>
                                    setAmountForm({
                                      ...amountForm,

                                      amount:
                                        e.target.value
                                    })
                                  }
                                />

                              </div>

                            </div>

                          )}


                          {/* Status for other amounts */}

                          {amountForm.amountType !==
                            "fee" && (

                            <div className="col-md-3 mb-3">

                              <label className="form-label fw-bold">

                                Status

                              </label>


                              <select
                                className="form-control"
                                value={
                                  amountForm.status
                                }
                                onChange={e =>
                                  setAmountForm({
                                    ...amountForm,

                                    status:
                                      e.target.value
                                  })
                                }
                              >

                                <option value="pending">
                                  Pending
                                </option>

                                <option value="paid">
                                  Paid
                                </option>

                                <option value="waived">
                                  Waived
                                </option>

                                <option value="applied">
                                  Applied
                                </option>

                                <option value="approved">
                                  Approved
                                </option>

                                <option value="rejected">
                                  Rejected
                                </option>

                              </select>

                            </div>

                          )}


                          {/* Payment Mode */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Payment Mode

                            </label>


                            <select
                              className="form-control"
                              value={
                                amountForm.paymentMode
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  paymentMode:
                                    e.target.value
                                })
                              }
                            >

                              <option value="">
                                Payment Mode
                              </option>

                              <option value="cash">
                                Cash
                              </option>

                              <option value="upi">
                                UPI
                              </option>

                              <option value="bank_transfer">
                                Bank Transfer
                              </option>

                              <option value="cheque">
                                Cheque
                              </option>

                              <option value="online">
                                Online
                              </option>

                              <option value="manual_clear">
                                Manual Clear
                              </option>

                            </select>

                          </div>


                          {/* Due Date */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Due Date

                            </label>


                            <input
                              type="date"
                              className="form-control"
                              value={
                                amountForm.dueDate
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  dueDate:
                                    e.target.value
                                })
                              }
                            />

                          </div>


                          {/* Session */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Session

                            </label>


                            <input
                              className="form-control"
                              value={
                                amountForm.session
                              }
                              readOnly
                            />

                          </div>


                          {/* Academic Mode */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Academic Mode

                            </label>


                            <input
                              className="form-control"
                              value={
                                amountForm.academicMode
                              }
                              readOnly
                            />

                          </div>


                          {/* Semester */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Semester / Year

                            </label>


                            <select
                              className="form-control"
                              value={
                                amountForm.semesterOrYear
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  semesterOrYear:
                                    e.target.value
                                })
                              }
                            >

                              <option value="">
                                Select
                              </option>


                              {academicUnits.length > 0 ? (

                                academicUnits.map(
                                  (
                                    unit,
                                    index
                                  ) => (

                                    <option
                                      key={index}
                                      value={unit}
                                    >

                                      {unit}

                                    </option>

                                  )
                                )

                              ) : (

                                <option
                                  value={
                                    selectedStudent.semesterOrYear
                                  }
                                >

                                  {selectedStudent.semesterOrYear}

                                </option>

                              )}

                            </select>

                          </div>


                          {/* Section */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Section

                            </label>


                            <select
                              className="form-control"
                              value={
                                amountForm.section
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  section:
                                    e.target.value
                                })
                              }
                            >

                              <option value="">
                                Select Section
                              </option>


                              {sections.length > 0 ? (

                                sections.map(
                                  (
                                    section,
                                    index
                                  ) => (

                                    <option
                                      key={index}
                                      value={section}
                                    >

                                      {section}

                                    </option>

                                  )
                                )

                              ) : (

                                <option
                                  value={
                                    selectedStudent.section
                                  }
                                >

                                  {selectedStudent.section}

                                </option>

                              )}

                            </select>

                          </div>


                          {/* Remarks */}

                          <div className="col-md-4 mb-3">

                            <label className="form-label fw-bold">

                              Remarks

                            </label>


                            <input
                              className="form-control"
                              placeholder="Remarks"
                              value={
                                amountForm.remarks
                              }
                              onChange={e =>
                                setAmountForm({
                                  ...amountForm,

                                  remarks:
                                    e.target.value
                                })
                              }
                            />

                          </div>

                        </div>

                      </div>


                      {/* =================================================
                          FACILITIES
                      ================================================= */}

                      {amountForm.amountType ===
                        "fee" && (

                        <>

                          <h5>
                            Facilities Opted
                          </h5>


                          <div className="table-responsive mb-3">

                            <table className="table table-bordered">

                              <thead className="table-light">

                                <tr>

                                  <th width="80">
                                    Opt
                                  </th>

                                  <th>
                                    Facility
                                  </th>

                                  <th width="250">
                                    Amount
                                  </th>

                                </tr>

                              </thead>


                              <tbody>

                                {facilityRows.map(
                                  (
                                    facility,
                                    index
                                  ) => (

                                    <tr
                                      key={
                                        facility.name
                                      }
                                    >

                                      <td className="text-center">

                                        <input
                                          type="checkbox"
                                          checked={
                                            facility.selected
                                          }
                                          onChange={() =>
                                            toggleFacility(
                                              index
                                            )
                                          }
                                        />

                                      </td>


                                      <td>

                                        {facility.name}

                                      </td>


                                      <td>

                                        <div className="input-group">

                                          <span className="input-group-text">

                                            ₹

                                          </span>


                                          <input
                                            type="number"
                                            min="0"
                                            className="form-control"
                                            placeholder="Amount"
                                            disabled={
                                              !facility.selected
                                            }
                                            value={
                                              facility.amount
                                            }
                                            onChange={e =>
                                              updateFacilityAmount(
                                                index,
                                                e.target.value
                                              )
                                            }
                                          />

                                        </div>

                                      </td>

                                    </tr>

                                  )
                                )}

                              </tbody>

                            </table>

                          </div>


                          {/* =================================================
                              ADMISSION FEE SUMMARY
                          ================================================= */}

                          <div className="card mb-3">

                            <div className="card-header">

                              <b>
                                Admission Fee Summary
                              </b>

                            </div>


                            <div className="card-body">

                              <table className="table table-bordered mb-0">

                                <tbody>


                                  {/* Total Fee */}

                                  <tr>

                                    <th>
                                      Total Course Fee
                                    </th>

                                    <td className="fw-bold">

                                      ₹{money(
                                        totalAdmissionFee
                                      )}

                                    </td>

                                  </tr>


                                  {/* Previous Paid */}

                                  {hasExistingCourseFee && (

                                    <tr>

                                      <th>
                                        Previously Paid Course Fee
                                      </th>

                                      <td className="text-success fw-bold">

                                        ₹{money(
                                          previouslyPaidCourseFee
                                        )}

                                      </td>

                                    </tr>

                                  )}


                                  {/* Paying Now */}

                                  <tr>

                                    <th>
                                      Amount Paying Right Now
                                    </th>

                                    <td className="text-success fw-bold">

                                      ₹{money(
                                        amountPaidNow
                                      )}

                                    </td>

                                  </tr>


                                  {/* Balance */}

                                  <tr>

                                    <th>
                                      Course Fee Balance After Payment
                                    </th>

                                    <td className="text-danger fw-bold">

                                      ₹{money(
                                        feeBalance
                                      )}

                                    </td>

                                  </tr>


                                  {/* New Facilities */}

                                  {selectedFacilities.map(
                                    facility => (

                                      <tr
                                        key={
                                          facility.name
                                        }
                                      >

                                        <td
                                          style={{
                                            paddingLeft:
                                              "35px"
                                          }}
                                        >

                                          + {facility.name}

                                        </td>

                                        <td>

                                          ₹{money(
                                            facility.amount
                                          )}

                                        </td>

                                      </tr>

                                    )
                                  )}


                                  <tr>

                                    <th>
                                      New Facility Amount
                                    </th>

                                    <td>

                                      ₹{money(
                                        facilityTotal
                                      )}

                                    </td>

                                  </tr>


                                  {/* Other Pending */}

                                  {existingOtherPending >
                                    0 && (

                                    <tr>

                                      <th>

                                        Existing Other Pending

                                        <small className="text-muted ms-2">

                                          (Facility / Fine / Dues)

                                        </small>

                                      </th>

                                      <td className="text-danger">

                                        ₹{money(
                                          existingOtherPending
                                        )}

                                      </td>

                                    </tr>

                                  )}


                                  {/* Admission Amount */}

                                  <tr>

                                    <th>
                                      Total Course Fee + New Facilities
                                    </th>

                                    <td className="fw-bold">

                                      ₹{money(
                                        newGrandTotal
                                      )}

                                    </td>

                                  </tr>


                                  {/* New pending */}

                                  <tr className="table-warning">

                                    <th>
                                      Course + New Facility Pending
                                    </th>

                                    <td className="text-danger fw-bold">

                                      ₹{money(
                                        newGrandPending
                                      )}

                                    </td>

                                  </tr>


                                  {/* Final */}

                                  <tr className="table-danger">

                                    <th
                                      style={{
                                        fontSize:
                                          "16px"
                                      }}
                                    >

                                      TOTAL PENDING AFTER SAVE

                                    </th>

                                    <td
                                      className="text-danger fw-bold"
                                      style={{
                                        fontSize:
                                          "18px"
                                      }}
                                    >

                                      ₹{money(
                                        pendingAfterSave
                                      )}

                                    </td>

                                  </tr>

                                </tbody>

                              </table>

                            </div>

                          </div>

                        </>

                      )}

                    </div>


                    {/* Footer */}

                    <div
                      className="modal-footer"
                      style={
                        modalFixedSectionStyle
                      }
                    >

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {

                          setShowAddModal(
                            false
                          );

                          setSelectedStudent(
                            null
                          );

                        }}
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
                          : "Save Amount"
                        }

                      </button>

                    </div>

                  </form>

                </div>

              </div>

            )}


            {/* =================================================
                VIEW STUDENT POPUP
            ================================================= */}

            {viewStudent && (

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


                    {/* Header */}

                    <div
                      className="modal-header"
                      style={
                        modalFixedSectionStyle
                      }
                    >

                      <h5 className="modal-title">

                        Fee / Facility / Fine Details - {viewStudent.name}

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


                    {/* Body */}

                    <div
                      className="modal-body"
                      style={
                        modalBodyStyle
                      }
                    >

                      {(() => {

                        const summary =
                          calculateFeeSummary(
                            viewStudent.id
                          );


                        const breakdown =
                          calculateDetailedBreakdown(
                            viewStudent.id
                          );


                        const feeRecord =
                          studentFees[
                            viewStudent.id
                          ];


                        const facilities =
                          getFacilityRecords(
                            viewStudent.id
                          );


                        const fines =
                          getFineRecords(
                            viewStudent.id
                          );


                        const grouped =
                          groupFeeHeadsSemesterWise(
                            viewStudent.id
                          );


                        return (

                          <>


                            {/* =========================================
                                FEE SUMMARY
                            ========================================= */}

                            <h5>
                              Student Fee Summary
                            </h5>


                            <table className="table table-bordered">

                              <tbody>


                                <tr>

                                  <th>
                                    Roll No
                                  </th>

                                  <td>
                                    {viewStudent.rollNumber}
                                  </td>

                                  <th>
                                    Registration
                                  </th>

                                  <td>
                                    {viewStudent.registrationCode}
                                  </td>

                                </tr>


                                {/* Course Fee */}

                                <tr className="table-primary">

                                  <th>
                                    Total Course Fee
                                  </th>

                                  <td className="fw-bold">

                                    ₹{money(
                                      breakdown.courseFeeTotal
                                    )}

                                  </td>


                                  <th>
                                    Course Fee Paid
                                  </th>

                                  <td className="text-success fw-bold">

                                    ₹{money(
                                      breakdown.courseFeePaid
                                    )}

                                  </td>

                                </tr>


                                {/* Course Pending */}

                                <tr>

                                  <th>
                                    Course Fee Pending
                                  </th>

                                  <td className="text-danger fw-bold">

                                    ₹{money(
                                      breakdown.courseFeePending
                                    )}

                                  </td>


                                  <th>
                                    Facility Total
                                  </th>

                                  <td>

                                    ₹{money(
                                      breakdown.facilityTotal
                                    )}

                                  </td>

                                </tr>


                                {/* Facility */}

                                <tr>

                                  <th>
                                    Facility Pending
                                  </th>

                                  <td className="text-danger">

                                    ₹{money(
                                      breakdown.facilityPending
                                    )}

                                  </td>


                                  <th>
                                    Fine Total
                                  </th>

                                  <td>

                                    ₹{money(
                                      breakdown.fineTotal
                                    )}

                                  </td>

                                </tr>


                                {/* Fine */}

                                <tr>

                                  <th>
                                    Fine Pending
                                  </th>

                                  <td className="text-danger">

                                    ₹{money(
                                      breakdown.finePending
                                    )}

                                  </td>


                                  <th>
                                    Attendance Fine
                                  </th>

                                  <td>

                                    ₹{money(
                                      breakdown.attendanceFine
                                    )}

                                  </td>

                                </tr>


                                {/* Total Pending */}

                                <tr className="table-danger">

                                  <th>
                                    TOTAL PENDING
                                  </th>

                                  <td className="text-danger fw-bold">

                                    ₹{money(
                                      summary.pendingAmount
                                    )}

                                  </td>


                                  <th>
                                    Overall Paid
                                  </th>

                                  <td className="text-success fw-bold">

                                    ₹{money(
                                      summary.paidAmount
                                    )}

                                  </td>

                                </tr>


                                <tr>

                                  <th>
                                    Status
                                  </th>

                                  <td>

                                    {summary.status}

                                  </td>


                                  <th>
                                    Lock Status
                                  </th>

                                  <td>

                                    {feeRecord?.isLocked
                                      ? "Locked"
                                      : "Unlocked"
                                    }

                                  </td>

                                </tr>

                              </tbody>

                            </table>


                            {/* =========================================
                                ADD FINE
                            ========================================= */}

                            {canAdd && (

                            <div className="card mb-3">

                              <div className="card-header">

                                <b>
                                  Add Fine
                                </b>

                              </div>


                              <div className="card-body">

                                <div className="row align-items-end">


                                  {/* Fine Title */}

                                  <div className="col-md-5 mb-2">

                                    <label className="form-label fw-bold">

                                      Fine Title

                                    </label>


                                    <input
                                      className="form-control"
                                      placeholder="Late Fine / Attendance Fine / Library Fine"
                                      value={
                                        fineForm.title
                                      }
                                      disabled={
                                        !canAdd ||
                                        feeRecord?.isLocked
                                      }
                                      onChange={e =>
                                        setFineForm({
                                          ...fineForm,

                                          title:
                                            e.target.value
                                        })
                                      }
                                    />

                                  </div>


                                  {/* Fine Amount */}

                                  <div className="col-md-3 mb-2">

                                    <label className="form-label fw-bold">

                                      Fine Amount

                                    </label>


                                    <div className="input-group">

                                      <span className="input-group-text">

                                        ₹

                                      </span>


                                      <input
                                        type="number"
                                        min="0"
                                        className="form-control"
                                        placeholder="Amount"
                                        value={
                                          fineForm.amount
                                        }
                                        disabled={
                                          feeRecord?.isLocked
                                        }
                                        onChange={e =>
                                          setFineForm({
                                            ...fineForm,

                                            amount:
                                              e.target.value
                                          })
                                        }
                                      />

                                    </div>

                                  </div>


                                  {/* Applied Date */}

                                  <div className="col-md-3 mb-2">

                                    <label className="form-label fw-bold">

                                      Applied Date

                                    </label>


                                    <input
                                      type="date"
                                      className="form-control"
                                      value={
                                        fineForm.appliedDate
                                      }
                                      disabled={
                                        !canAdd ||
                                        feeRecord?.isLocked
                                      }
                                      onChange={e =>
                                        setFineForm({
                                          ...fineForm,

                                          appliedDate:
                                            e.target.value
                                        })
                                      }
                                    />

                                  </div>


                                  {/* Add Fine */}

                                  <div className="col-md-1 mb-2">

                                    <button
                                      type="button"
                                      className="btn btn-danger w-100"
                                      disabled={
                                        loading ||
                                        feeRecord?.isLocked
                                      }
                                      onClick={() =>
                                        addFineToStudent(
                                          viewStudent
                                        )
                                      }
                                    >

                                      Add

                                    </button>

                                  </div>

                                </div>


                                <small className="text-muted">

                                  If the Fine Title contains "Attendance", it is automatically counted under Attendance Fine.

                                </small>

                              </div>

                            </div>

                            )}


                            {/* =========================================
                                FINES TABLE
                            ========================================= */}

                            {fines.length > 0 && (

                              <>

                                <h5>
                                  Fine Details
                                </h5>


                                <div className="table-responsive">

                                  <table className="table table-bordered">

                                    <thead className="table-light">

                                      <tr>

                                        <th>
                                          Fine Title
                                        </th>

                                        <th>
                                          Amount
                                        </th>

                                        <th>
                                          Applied Date
                                        </th>

                                        <th>
                                          Status
                                        </th>

                                      </tr>

                                    </thead>


                                    <tbody>

                                      {fines.map(
                                        (
                                          fine,
                                          index
                                        ) => (

                                          <tr
                                            key={
                                              fine.id ||
                                              index
                                            }
                                          >

                                            <td>

                                              {fine.title}

                                            </td>

                                            <td>

                                              ₹{money(
                                                fine.amount
                                              )}

                                            </td>

                                            <td>

                                              {fine.appliedDate ||
                                                "-"
                                              }

                                            </td>

                                            <td>

                                              {fine.status}

                                            </td>

                                          </tr>

                                        )
                                      )}


                                      <tr className="table-warning">

                                        <th>
                                          Total Fine
                                        </th>

                                        <th>

                                          ₹{money(
                                            breakdown.fineTotal
                                          )}

                                        </th>

                                        <td />

                                        <td />

                                      </tr>

                                    </tbody>

                                  </table>

                                </div>

                              </>

                            )}


                            {/* =========================================
                                FACILITIES
                            ========================================= */}

                            {facilities.length > 0 && (

                              <>

                                <h5 className="mt-3">

                                  Facilities Opted

                                </h5>


                                <div className="table-responsive">

                                  <table className="table table-bordered">

                                    <thead className="table-light">

                                      <tr>

                                        <th>
                                          Facility
                                        </th>

                                        <th>
                                          Amount
                                        </th>

                                        <th>
                                          Status
                                        </th>

                                        <th>
                                          Applied Date
                                        </th>

                                      </tr>

                                    </thead>


                                    <tbody>

                                      {facilities.map(
                                        (
                                          facility,
                                          index
                                        ) => (

                                          <tr
                                            key={
                                              facility.id ||
                                              index
                                            }
                                          >

                                            <td>

                                              {facility.title}

                                            </td>

                                            <td>

                                              ₹{money(
                                                facility.amount
                                              )}

                                            </td>

                                            <td>

                                              {facility.status}

                                            </td>

                                            <td>

                                              {facility.appliedDate ||
                                                "-"
                                              }

                                            </td>

                                          </tr>

                                        )
                                      )}


                                      <tr className="table-warning">

                                        <th>
                                          Facility Total
                                        </th>

                                        <th>

                                          ₹{money(
                                            breakdown.facilityTotal
                                          )}

                                        </th>

                                        <td />

                                        <td />

                                      </tr>

                                    </tbody>

                                  </table>

                                </div>

                              </>

                            )}


                            {/* =========================================
                                SEMESTER WISE TRANSACTIONS
                            ========================================= */}

                            <h5 className="mt-3">

                              Semester Wise Transactions

                            </h5>


                            {Object.entries(
                              grouped
                            ).map(
                              ([
                                semesterTitle,
                                records
                              ]) => {

                                const isOpen =
                                  openSemester ===
                                  semesterTitle;


                                return (

                                  <div
                                    className="card mb-2"
                                    key={
                                      semesterTitle
                                    }
                                  >

                                    <div
                                      className="card-header"
                                      style={{
                                        cursor:
                                          "pointer"
                                      }}
                                      onClick={() =>
                                        setOpenSemester(

                                          isOpen
                                            ? ""
                                            : semesterTitle

                                        )
                                      }
                                    >

                                      <b>

                                        {isOpen
                                          ? "▼"
                                          : "▶"
                                        }

                                        {" "}

                                        {semesterTitle}

                                      </b>

                                    </div>


                                    {isOpen && (

                                      <div className="card-body table-responsive">

                                        <table className="table table-bordered">

                                          <thead>

                                            <tr>

                                              <th>
                                                Type
                                              </th>

                                              <th>
                                                Title
                                              </th>

                                              <th>
                                                Amount
                                              </th>

                                              <th>
                                                Status
                                              </th>

                                              <th>
                                                Applied Date
                                              </th>

                                              <th>
                                                Payment Mode
                                              </th>

                                              <th>
                                                Due Date
                                              </th>

                                              <th>
                                                Remarks
                                              </th>

                                              <th>
                                                Action
                                              </th>

                                            </tr>

                                          </thead>


                                          <tbody>

                                            {records.map(
                                              item => (

                                                <tr
                                                  key={
                                                    item.id ||
                                                    item.feeIndex
                                                  }
                                                >


                                                  {/* Type */}

                                                  <td>

                                                    <select
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "amountType",
                                                          item.amountType ||
                                                            "fee"
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "amountType",
                                                          e.target.value
                                                        )
                                                      }
                                                    >

                                                      <option value="fee">
                                                        Fee
                                                      </option>

                                                      <option value="facility">
                                                        Facility
                                                      </option>

                                                      <option value="dues">
                                                        Dues
                                                      </option>

                                                      <option value="fine">
                                                        Fine
                                                      </option>

                                                      <option value="attendance_fine">
                                                        Attendance Fine
                                                      </option>

                                                      <option value="exam_fee">
                                                        Exam Fee
                                                      </option>

                                                      <option value="library_fine">
                                                        Library Fine
                                                      </option>

                                                      <option value="sports_fine">
                                                        Sports Fine
                                                      </option>

                                                      <option value="hostel_fee">
                                                        Hostel Fee
                                                      </option>

                                                      <option value="transport_fee">
                                                        Transport Fee
                                                      </option>

                                                      <option value="other">
                                                        Other
                                                      </option>

                                                    </select>

                                                  </td>


                                                  {/* Title */}

                                                  <td>

                                                    <input
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "title",
                                                          item.title ||
                                                            ""
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "title",
                                                          e.target.value
                                                        )
                                                      }
                                                    />

                                                  </td>


                                                  {/* Amount */}

                                                  <td>

                                                    <input
                                                      type="number"
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "amount",
                                                          item.amount ||
                                                            0
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "amount",
                                                          e.target.value
                                                        )
                                                      }
                                                    />

                                                  </td>


                                                  {/* Status */}

                                                  <td>

                                                    <select
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "status",
                                                          item.status ||
                                                            "pending"
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "status",
                                                          e.target.value
                                                        )
                                                      }
                                                    >

                                                      <option value="pending">
                                                        Pending
                                                      </option>

                                                      <option value="paid">
                                                        Paid
                                                      </option>

                                                      <option value="partial">
                                                        Partial
                                                      </option>

                                                      <option value="waived">
                                                        Waived
                                                      </option>

                                                      <option value="applied">
                                                        Applied
                                                      </option>

                                                      <option value="approved">
                                                        Approved
                                                      </option>

                                                    </select>

                                                  </td>


                                                  {/* Applied Date */}

                                                  <td>

                                                    <input
                                                      type="date"
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "appliedDate",
                                                          item.appliedDate ||
                                                            ""
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "appliedDate",
                                                          e.target.value
                                                        )
                                                      }
                                                    />

                                                  </td>


                                                  {/* Payment Mode */}

                                                  <td>

                                                    <select
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "paymentMode",
                                                          item.paymentMode ||
                                                            ""
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "paymentMode",
                                                          e.target.value
                                                        )
                                                      }
                                                    >

                                                      <option value="">
                                                        Payment Mode
                                                      </option>

                                                      <option value="cash">
                                                        Cash
                                                      </option>

                                                      <option value="upi">
                                                        UPI
                                                      </option>

                                                      <option value="bank_transfer">
                                                        Bank Transfer
                                                      </option>

                                                      <option value="cheque">
                                                        Cheque
                                                      </option>

                                                      <option value="online">
                                                        Online
                                                      </option>

                                                      <option value="manual_clear">
                                                        Manual Clear
                                                      </option>

                                                    </select>

                                                  </td>


                                                  {/* Due Date */}

                                                  <td>

                                                    <input
                                                      type="date"
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "dueDate",
                                                          item.dueDate ||
                                                            ""
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "dueDate",
                                                          e.target.value
                                                        )
                                                      }
                                                    />

                                                  </td>


                                                  {/* Remark */}

                                                  <td>

                                                    <input
                                                      className="form-control"
                                                      disabled={
                                                        !canEdit ||
                                                        feeRecord?.isLocked
                                                      }
                                                      value={
                                                        getEditableFeeValue(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "remarks",
                                                          item.remarks ||
                                                            ""
                                                        )
                                                      }
                                                      onChange={e =>
                                                        handleEditableFeeChange(
                                                          viewStudent.id,
                                                          item.feeIndex,
                                                          "remarks",
                                                          e.target.value
                                                        )
                                                      }
                                                    />

                                                  </td>


                                                  {/* Update */}

                                                  <td>

                                                    <button
                                                      type="button"
                                                      className="btn btn-success btn-sm"
                                                      disabled={
                                                        !canEdit ||
                                                        loading ||
                                                        feeRecord?.isLocked
                                                      }
                                                      onClick={() =>
                                                        updateSingleFeeHead(
                                                          viewStudent,
                                                          item.feeIndex
                                                        )
                                                      }
                                                    >

                                                      Update

                                                    </button>

                                                  </td>

                                                </tr>

                                              )
                                            )}

                                          </tbody>

                                        </table>

                                      </div>

                                    )}

                                  </div>

                                );

                              }
                            )}

                          </>

                        );

                      })()}

                    </div>


                    {/* Footer */}

                    <div
                      className="modal-footer"
                      style={
                        modalFixedSectionStyle
                      }
                    >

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
                    maxWidth: "1300px"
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
                        modalFixedSectionStyle
                      }
                    >

                      <div>

                        <h5 className="modal-title">
                          Import Student Fee / Dues / Fine from Excel
                        </h5>

                        <small className="text-muted">
                          {importFileName}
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
                      style={
                        modalBodyStyle
                      }
                    >

                      {/* ================= SUMMARY ================= */}

                      <div className="row gutters mb-3">

                        <div className="col-md-4">

                          <div className="alert alert-primary mb-0">

                            <strong>
                              Total Rows:
                            </strong>{" "}
                            {importRows.length}

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-success mb-0">

                            <strong>
                              Ready to Import:
                            </strong>{" "}
                            {validImportRows.length}

                          </div>

                        </div>


                        <div className="col-md-4">

                          <div className="alert alert-danger mb-0">

                            <strong>
                              Invalid Rows:
                            </strong>{" "}
                            {invalidImportRows.length}

                          </div>

                        </div>

                      </div>


                      {/* ================= PROGRESS ================= */}

                      {importing && (

                        <div className="mb-3">

                          <div className="d-flex justify-content-between">

                            <small>
                              Importing records...
                            </small>

                            <small>
                              {importProgress.current}
                              /
                              {importProgress.total}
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


                      <div className="table-responsive">

                        <table className="table table-bordered table-sm">

                          <thead>

                            <tr>

                              <th>
                                Excel Row
                              </th>

                              <th>
                                Student
                              </th>

                              <th>
                                Roll / Reg.
                              </th>

                              <th>
                                Academic
                              </th>

                              <th>
                                Type
                              </th>

                              <th>
                                Title
                              </th>

                              <th>
                                Total Fee
                              </th>

                              <th>
                                Paid Now
                              </th>

                              <th>
                                Amount
                              </th>

                              <th>
                                Status
                              </th>

                              <th>
                                Applied Date
                              </th>

                              <th
                                style={{
                                  minWidth: "320px"
                                }}
                              >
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
                                    {row.rowNumber}
                                  </td>


                                  <td>

                                    <strong>
                                      {
                                        row.student?.name ||
                                        row.data.studentName ||
                                        "-"
                                      }
                                    </strong>

                                    <br />

                                    <small>
                                      {
                                        row.student?.email ||
                                        row.data.email ||
                                        ""
                                      }
                                    </small>

                                  </td>


                                  <td>

                                    <div>
                                      <b>Roll:</b>{" "}
                                      {
                                        row.student?.rollNumber ||
                                        row.data.rollNumber ||
                                        "-"
                                      }
                                    </div>

                                    <div>
                                      <b>Reg:</b>{" "}
                                      {
                                        row.student?.registrationCode ||
                                        row.data.registrationCode ||
                                        "-"
                                      }
                                    </div>

                                  </td>


                                  <td>

                                    <div>
                                      {
                                        row.data.session ||
                                        "-"
                                      }
                                    </div>

                                    <small>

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
                                        row.data.semesterOrYear ||
                                        "-"
                                      }

                                      {" | Sec. "}

                                      {
                                        row.data.section ||
                                        "-"
                                      }

                                    </small>

                                  </td>


                                  <td>
                                    {row.data.amountType}
                                  </td>


                                  <td>
                                    {row.data.title || "-"}
                                  </td>


                                  <td>

                                    {row.data.amountType ===
                                    "fee" ? (

                                      <>
                                        ₹{money(
                                          row.data.totalCourseFee
                                        )}
                                      </>

                                    ) : (

                                      "-"

                                    )}

                                  </td>


                                  <td>

                                    {row.data.amountType ===
                                    "fee" ? (

                                      <>
                                        ₹{money(
                                          row.data.paidNow
                                        )}
                                      </>

                                    ) : (

                                      "-"

                                    )}

                                  </td>


                                  <td>

                                    {row.data.amountType !==
                                    "fee" ? (

                                      <>
                                        ₹{money(
                                          row.data.amount
                                        )}
                                      </>

                                    ) : (

                                      "-"

                                    )}

                                  </td>


                                  <td>
                                    {row.data.status}
                                  </td>


                                  <td>
                                    {
                                      row.data.appliedDate ||
                                      "-"
                                    }
                                  </td>


                                  <td>

                                    {row.importStatus ===
                                    "success" ? (

                                      <span className="text-success fw-bold">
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

                                    ) : row.errors.length >
                                      0 ? (

                                      <ul
                                        className="mb-0 ps-3 text-danger"
                                        style={{
                                          fontSize: "11px"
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
                                              {error}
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

                          Invalid rows are skipped automatically.
                          Correct those rows in Excel and upload the file again.

                        </div>

                      )}

                    </div>


                    <div
                      className="modal-footer"
                      style={
                        modalFixedSectionStyle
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
                            downloadAmountImportSample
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
                          importValidAmountRows
                        }
                      >

                        {importing
                          ? "Importing..."
                          : `Import Valid Rows (${validImportRows.length})`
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


export default AddAmount;
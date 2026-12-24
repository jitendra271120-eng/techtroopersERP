import React, { useEffect, useMemo, useState } from "react";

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

import { auth, db } from "../firebase/firebase";
import { uid } from "../Login/AuthUser";
import { onAuthStateChanged } from "firebase/auth";

import * as XLSX from "xlsx";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


/* =========================================================
   ROLE HELPER
========================================================= */

const normalizeRole = value => {

  return String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      /[\s_-]/g,
      ""
    );

};


export const StudentPayment = () => {

  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canExport
  } = usePagePermissions();


  /* =========================================================
     ACTIVE ROLE

     Only the role selected in the top ERP role switcher
     controls this page.
  ========================================================= */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) === "superadmin";


  const isStudentActive =
    normalizeRole(
      activeRole
    ) === "student";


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
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sections, setSections] = useState([]);
  const [academicUnits, setAcademicUnits] = useState([]);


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


  /* =========================================================
     SEARCH
  ========================================================= */

  const [searchText, setSearchText] = useState("");


  /* =========================================================
     VIEW / PAYMENT
  ========================================================= */

  const [viewStudent, setViewStudent] = useState(null);

  const [openSemester, setOpenSemester] = useState("");

  const [paymentModal, setPaymentModal] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState(null);

  const [selectedFeeIndex, setSelectedFeeIndex] = useState(null);

  const [selectedFeeItem, setSelectedFeeItem] = useState(null);


  /* =========================================================
     PAYMENT FORM
  ========================================================= */

  const [paymentForm, setPaymentForm] = useState({
    paymentOption: "manual",
    amountPaid: "",
    paymentMode: "cash",
    transactionNumber: "",
    transactionId: "",
    remarks: ""
  });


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
      key: "total",
      label: "Total Amount"
    },

    {
      key: "paid",
      label: "Paid Amount"
    },

    {
      key: "pending",
      label: "Pending Amount"
    },

    {
      key: "attendanceFine",
      label: "Attendance Fine"
    },

    {
      key: "paymentStatus",
      label: "Payment Status"
    }

  ];


  const [exportColumns, setExportColumns] = useState(
    exportableColumns.map(
      item => item.key
    )
  );


  /* =========================================================
     LOADING
  ========================================================= */

  const [loading, setLoading] = useState(false);

  const [pageLoading, setPageLoading] = useState(false);


  /* =========================================================
     CURRENT LOGGED-IN ERP USER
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
     COLLEGE SCOPE

     superAdmin:
     may choose any college.

     student:
     sees only own payment record.

     all other active roles:
     college is automatically locked to the logged-in user's
     assigned college.
  ========================================================= */

  useEffect(() => {

    if (
      currentUserLoading ||
      permissionLoading
    ) {

      return;

    }


    if (
      !canView
    ) {

      return;

    }


    if (
      isSuperAdmin ||
      isStudentActive
    ) {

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
        academicMode: "",
        semesterOrYear: "",
        section: ""
      });


      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSections([]);
      setAcademicUnits([]);

      return;

    }


    setScopeError("");


    setFilters(prev => ({
      ...prev,
      collegeId: currentUserCollegeId,
      departmentId: "",
      branchId: "",
      session: "",
      academicMode: "",
      semesterOrYear: "",
      section: ""
    }));


    fetchDepartments(
      currentUserCollegeId
    );

  }, [
    activeRole,
    isSuperAdmin,
    isStudentActive,
    currentUserCollegeId,
    currentUserLoading,
    permissionLoading,
    canView
  ]);


  /* =========================================================
     INITIAL LOAD / ACTIVE ROLE CHANGE
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading
    ) {

      return;

    }


    if (!canView) {

      setStudents([]);
      setStudentFees({});

      return;

    }


    if (
      !isSuperAdmin &&
      !isStudentActive &&
      !currentUserCollegeId
    ) {

      setStudents([]);
      setStudentFees({});

      return;

    }


    loadInitialData();

  }, [
    activeRole,
    permissionLoading,
    currentUserLoading,
    canView,
    isSuperAdmin,
    isStudentActive,
    currentUserCollegeId
  ]);


  const loadInitialData = async () => {

    try {

      setPageLoading(true);

      await Promise.all([
        fetchColleges(),
        fetchStudentsAndFees()
      ]);

    } finally {

      setPageLoading(false);

    }

  };


  /* =========================================================
     FETCH COLLEGES

     superAdmin:
     all colleges.

     other roles:
     only logged-in user's own college.
  ========================================================= */

  const fetchColleges = async () => {

    try {

      if (isSuperAdmin) {

        const snap =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );


        const data =
          snap.docs.map(
            d => ({
              id: d.id,
              ...d.data()
            })
          );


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


      const directCollege =
        await getDoc(
          doc(
            db,
            "colleges",
            currentUserCollegeId
          )
        );


      if (directCollege.exists()) {

        const ownCollege = {
          id: directCollege.id,
          ...directCollege.data()
        };


        setColleges([
          ownCollege
        ]);

        return [
          ownCollege
        ];

      }


      /*
       * Fallback for projects where collegeId may contain
       * a code/custom identifier instead of the Firestore
       * document id.
       */

      const snap =
        await getDocs(
          collection(
            db,
            "colleges"
          )
        );


      const ownCollege =
        snap.docs
          .map(
            d => ({
              id: d.id,
              ...d.data()
            })
          )
          .find(
            item =>
              item.id === currentUserCollegeId ||
              item.collegeId === currentUserCollegeId ||
              item.code === currentUserCollegeId
          );


      setColleges(
        ownCollege
          ? [ownCollege]
          : []
      );


      return ownCollege
        ? [ownCollege]
        : [];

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
        !isStudentActive &&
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


      if (
        !isSuperAdmin &&
        !isStudentActive
      ) {

        const departmentAllowed =
          departments.some(
            item =>
              item.id ===
              departmentId &&
              item.collegeId ===
              currentUserCollegeId
          );


        if (!departmentAllowed) {

          setBranches([]);

          return [];

        }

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

        return [];

      }


      if (
        !isSuperAdmin &&
        !isStudentActive
      ) {

        const branchAllowed =
          branches.some(
            item =>
              item.id ===
              branchId &&
              (
                !item.collegeId ||
                item.collegeId ===
                  currentUserCollegeId
              )
          );


        if (!branchAllowed) {

          setSessions([]);

          return [];

        }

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

     student:
     own record only.

     superAdmin:
     all students.

     all other active roles:
     own college students only.
  ========================================================= */

  const fetchStudentsAndFees = async () => {

    try {

      let studentList = [];


      if (isStudentActive) {

        if (currentERPUser) {

          studentList = [
            {
              ...currentERPUser,
              id:
                currentERPUser.id ||
                uid
            }
          ];

        } else {

          const studentQuery =
            query(
              collection(
                db,
                "users"
              ),
              where(
                "uid",
                "==",
                uid
              )
            );


          const studentSnap =
            await getDocs(
              studentQuery
            );


          studentList =
            studentSnap.docs.map(
              d => ({
                id: d.id,
                ...d.data()
              })
            );

        }

      } else if (isSuperAdmin) {

        const studentQuery =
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
          );


        const studentSnap =
          await getDocs(
            studentQuery
          );


        studentList =
          studentSnap.docs.map(
            d => ({
              id: d.id,
              ...d.data()
            })
          );

      } else {

        if (!currentUserCollegeId) {

          setStudents([]);
          setStudentFees({});

          return;

        }


        const studentQuery =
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
              "collegeId",
              "==",
              currentUserCollegeId
            )
          );


        const studentSnap =
          await getDocs(
            studentQuery
          );


        studentList =
          studentSnap.docs.map(
            d => ({
              id: d.id,
              ...d.data()
            })
          );

      }


      setStudents(
        studentList
      );


      /* ================= FEE DATA ================= */

      const feeSnap =
        await getDocs(
          collection(
            db,
            "studentFee"
          )
        );


      const allowedStudentKeys =
        new Set();


      studentList.forEach(
        student => {

          if (student.id) {

            allowedStudentKeys.add(
              student.id
            );

          }


          if (student.uid) {

            allowedStudentKeys.add(
              student.uid
            );

          }

        }
      );


      const feeMap = {};


      feeSnap.docs.forEach(d => {

        const data = {
          id: d.id,
          ...d.data()
        };


        const recordKeys = [
          d.id,
          data.studentId,
          data.uid
        ].filter(Boolean);


        const belongsToVisibleStudent =
          recordKeys.some(
            key =>
              allowedStudentKeys.has(
                key
              )
          );


        if (
          !belongsToVisibleStudent
        ) {

          return;

        }


        recordKeys.forEach(
          key => {

            feeMap[key] =
              data;

          }
        );

      });


      setStudentFees(
        feeMap
      );

    } catch (error) {

      console.error(
        "Student/Fee Error:",
        error
      );


      setStudents([]);
      setStudentFees({});

    }

  };


  /* =========================================================
     FILTER CHANGE
  ========================================================= */

  const handleFilterChange = async e => {

    const {
      name,
      value
    } = e.target;


    /* ================= COLLEGE ================= */

    if (
      name ===
      "collegeId"
    ) {

      /*
       * Only active superAdmin may change College.
       * Every other active role is locked to the
       * logged-in user's assigned college.
       */

      if (
        !isSuperAdmin &&
        !isStudentActive
      ) {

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

        academicMode:
          "",

        semesterOrYear:
          "",

        section:
          ""

      });


      setDepartments([]);

      setBranches([]);

      setSessions([]);

      setSections([]);

      setAcademicUnits([]);

      setSearchText("");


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

        academicMode:
          department?.schemeType ||
          "",

        branchId:
          "",

        session:
          "",

        semesterOrYear:
          "",

        section:
          ""

      }));


      setAcademicUnits(

        Array.isArray(
          department?.schemeValues
        )
          ? department.schemeValues
          : []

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

        semesterOrYear:
          "",

        section:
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

        semesterOrYear:
          "",

        section:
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
          value,

        section:
          ""

      }));


      return;

    }


    /* ================= SECTION ================= */

    setFilters(prev => ({

      ...prev,

      [name]:
        value

    }));

  };


  /* =========================================================
     CLEAR FILTER
  ========================================================= */

  const clearFilters = async () => {

    const lockedCollegeId =
      !isSuperAdmin &&
      !isStudentActive
        ? currentUserCollegeId
        : "";


    setFilters({

      collegeId:
        lockedCollegeId,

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
    setSearchText("");


    if (lockedCollegeId) {

      await fetchDepartments(
        lockedCollegeId
      );

    }

  };


  /* =========================================================
     LOOKUP MAPS
  ========================================================= */

  const collegeMap =
    useMemo(
      () =>
        Object.fromEntries(
          colleges.map(
            item => [
              item.id,
              item.name
            ]
          )
        ),
      [colleges]
    );


  const departmentMap =
    useMemo(
      () =>
        Object.fromEntries(
          departments.map(
            item => [
              item.id,
              item.name
            ]
          )
        ),
      [departments]
    );


  const branchMap =
    useMemo(
      () =>
        Object.fromEntries(
          branches.map(
            item => [
              item.id,
              item.name
            ]
          )
        ),
      [branches]
    );


  /* =========================================================
     CURRENT COLLEGE NAME / STUDENT SCOPE
  ========================================================= */

  const currentCollegeName =
    useMemo(
      () => {

        if (isSuperAdmin) {

          return "All Colleges";

        }


        return (
          collegeMap[
            currentUserCollegeId
          ] ||
          currentERPUser?.collegeName ||
          "-"
        );

      },
      [
        isSuperAdmin,
        collegeMap,
        currentUserCollegeId,
        currentERPUser
      ]
    );


  const canAccessStudent = student => {

    if (!student) {

      return false;

    }


    if (isStudentActive) {

      return (
        student.id ===
          currentERPUser?.id ||
        student.uid ===
          uid ||
        student.id ===
          uid
      );

    }


    if (isSuperAdmin) {

      return true;

    }


    return (
      Boolean(
        currentUserCollegeId
      ) &&
      student.collegeId ===
        currentUserCollegeId
    );

  };


  const openStudentPaymentDetails = student => {

    if (!canView) {

      alert(
        "You do not have View permission."
      );

      return;

    }


    if (
      !canAccessStudent(
        student
      )
    ) {

      alert(
        "You cannot view payment details for a student from another college."
      );

      return;

    }


    setViewStudent(
      student
    );

    setOpenSemester("");

  };


  /* =========================================================
     GET FEE RECORD
  ========================================================= */

  const getFeeRecord =
    studentId => {

      const student =
        students.find(
          item =>
            item.id ===
            studentId
        );


      return (
        studentFees[
          studentId
        ] ||
        studentFees[
          student?.uid
        ] ||
        null
      );

    };


  /* =========================================================
     GET FEE REFERENCE
  ========================================================= */

  const getFeeRef =
    studentId => {

      const feeRecord =
        getFeeRecord(
          studentId
        );


      return doc(

        db,

        "studentFee",

        feeRecord?.id ||
          studentId

      );

    };


  /* =========================================================
     GET FEE HEADS
  ========================================================= */

  const getFeeHeads =
    studentId => {

      return (
        getFeeRecord(
          studentId
        )?.feeHeads ||
        []
      );

    };


  /* =========================================================
     SHARED ATTENDANCE-FINE / PAYMENT HELPERS

     SOURCE OF TRUTH:
     - StudentAttendance.jsx owns the ASSESSED attendance fine.
     - StudentPayment.jsx owns payment transactions.
     - AddAmount.jsx and every summary read the SAME studentFee head.

     Canonical Attendance Fine head:
       amount / assessedFine = original assessed fine
       payAmount / paidAmount / amountPaid = cumulative amount received
       balanceAmount = assessedFine - cumulative paid
       status / paymentStatus = pending | partial | paid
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
    )
      .trim()
      .toLowerCase();

    return (
      amountType === "attendance_fine" ||
      title.includes("attendance")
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
      getAttendanceFineAssessedAmount(
        item
      );

    /*
     * Legacy compatibility:
     * If an old record already says paid/waived, treat it as
     * fully settled even if an old partial payAmount remains.
     */
    if (isPaidLike(item)) {
      return assessed;
    }

    const rawPaid =
      item?.payAmount ??
      item?.paidAmount ??
      item?.amountPaid ??
      0;

    let paid = Number(rawPaid || 0);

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
      getAttendanceFineAssessedAmount(
        item
      );

    const paid =
      getAttendanceFinePaidAmount(
        item
      );

    return Math.max(
      assessed - paid,
      0
    );

  };


  const getAccountingPaidAmount = item => {

    if (isAttendanceFineItem(item)) {
      return getAttendanceFinePaidAmount(
        item
      );
    }

    return isPaidLike(item)
      ? Math.max(
          Number(item?.amount || 0),
          0
        )
      : 0;

  };


  const getAccountingPendingAmount = item => {

    if (isAttendanceFineItem(item)) {
      return getAttendanceFineOutstandingAmount(
        item
      );
    }

    return isPaidLike(item)
      ? 0
      : Math.max(
          Number(item?.amount || 0),
          0
        );

  };


  const getCurrentPayableAmount = item => {

    if (!item) {
      return 0;
    }

    if (isAttendanceFineItem(item)) {
      return getAttendanceFineOutstandingAmount(
        item
      );
    }

    return isPaidLike(item)
      ? 0
      : Math.max(
          Number(item?.amount || 0),
          0
        );

  };


  const normalizeAttendanceFineItem = item => {

    if (!isAttendanceFineItem(item)) {
      return item;
    }

    const assessed =
      getAttendanceFineAssessedAmount(
        item
      );

    const paid =
      getAttendanceFinePaidAmount(
        item
      );

    const balance = Math.max(
      assessed - paid,
      0
    );

    const currentStatus =
      normalizeStatus(item?.status);

    const waived =
      currentStatus === "waived";

    const paymentStatus =
      waived || balance <= 0
        ? "paid"
        : paid > 0
          ? "partial"
          : "pending";

    return {
      ...item,
      amountType: "attendance_fine",
      title:
        item?.title ||
        "Attendance Fine",
      amount: assessed,
      assessedFine: assessed,
      payAmount: paid,
      paidAmount: paid,
      amountPaid: paid,
      balanceAmount:
        waived ? 0 : balance,
      status:
        waived
          ? "waived"
          : paymentStatus,
      paymentStatus
    };

  };


  const normalizeAttendanceFineHeads = feeHeads =>
    (feeHeads || []).map(
      normalizeAttendanceFineItem
    );


  /* =========================================================
     CALCULATE SUMMARY

     Attendance Fine is balance-aware:
       assessed 3750, paid 1000 => pending 2750
       assessed 3750, paid 3750 => pending 0
  ========================================================= */

  const calculateFeeSummary =
    feeHeads => {

      const normalizedHeads =
        normalizeAttendanceFineHeads(
          feeHeads
        );

      const total =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            Math.max(
              Number(item?.amount || 0),
              0
            ),
          0
        );


      const paid =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            getAccountingPaidAmount(
              item
            ),
          0
        );


      const pending =
        normalizedHeads.reduce(
          (sum, item) =>
            sum +
            getAccountingPendingAmount(
              item
            ),
          0
        );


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
        total,
        paid,
        pending,
        attendanceFine
      };

    };


  /* =========================================================
     COURSE FEE ONLY

     Never let StudentPayment overwrite totalFee/courseFee with
     Fine + Facility + Dues totals. AddAmount and StudentAttendance
     both depend on these fields representing COURSE FEE ONLY.
  ========================================================= */

  const calculateCourseFeeFromHeads = (
    feeHeads,
    feeData = {}
  ) => {

    const groups = {};

    (feeHeads || []).forEach(item => {

      if (
        normalizeStatus(item?.amountType) ===
          "fee" &&
        Number(
          item?.originalTotalFee || 0
        ) > 0
      ) {

        const key =
          item?.admissionGroupId ||
          "main_fee";

        groups[key] = Math.max(
          Number(groups[key] || 0),
          Number(
            item.originalTotalFee || 0
          )
        );

      }

    });


    const originalTotal =
      Object.values(groups).reduce(
        (sum, value) =>
          sum + Number(value || 0),
        0
      );


    if (originalTotal > 0) {
      return originalTotal;
    }


    const storedCourseFee = Number(
      feeData?.courseFee ||
      feeData?.totalFee ||
      0
    );


    if (storedCourseFee > 0) {
      return storedCourseFee;
    }


    return (feeHeads || [])
      .filter(
        item =>
          normalizeStatus(
            item?.amountType
          ) === "fee"
      )
      .reduce(
        (sum, item) =>
          sum +
          Math.max(
            Number(item?.amount || 0),
            0
          ),
        0
      );

  };


  /* =========================================================
     SYNC ATTENDANCE PAYMENT BACK TO ATTENDANCE COLLECTION

     StudentAttendance reads the same cumulative payment fields,
     so a payment completed here immediately becomes the paid /
     balance state there on next load.
  ========================================================= */

  const syncAttendancePaymentToAttendance = async (
    student,
    attendanceFineHead,
    paymentHistoryEntry = null
  ) => {

    if (
      !student ||
      !isAttendanceFineItem(
        attendanceFineHead
      )
    ) {
      return;
    }


    const attendanceDocId =
      student.rollNumber ||
      student.registrationCode ||
      student.id;


    if (!attendanceDocId) {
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

    const balance = Math.max(
      assessed - paid,
      0
    );

    const paymentStatus =
      balance <= 0
        ? "paid"
        : paid > 0
          ? "partial"
          : "pending";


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
      type: "student_payment_transaction",
      source: "StudentPayment",
      fineAmount: assessed,
      autoCalculatedFine: assessed,
      payAmount: paid,
      paidAmount: paid,
      balanceAmount: balance,
      paymentStatus,
      transactionPaidAmount:
        Number(
          paymentHistoryEntry?.amountPaid ||
          0
        ),
      transactionNumber:
        paymentHistoryEntry?.transactionNumber ||
        "",
      transactionId:
        paymentHistoryEntry?.transactionId ||
        "",
      paymentMode:
        paymentHistoryEntry?.paymentMode ||
        "",
      notes:
        paymentHistoryEntry?.remarks ||
        attendanceFineHead?.remarks ||
        "",
      updatedAt: nowIso
    };


    await setDoc(
      attendanceRef,
      {
        attendanceFine: assessed,
        attendanceFinePayAmount: paid,
        attendanceFinePaidAmount: paid,
        attendanceFineBalanceAmount:
          balance,
        attendanceFinePaymentStatus:
          paymentStatus,
        attendanceFineLastUpdatedAt:
          nowIso,
        attendanceFineHistory: [
          ...(oldAttendance.attendanceFineHistory || []),
          historyEntry
        ],
        updatedAt:
          serverTimestamp()
      },
      {
        merge: true
      }
    );

  };


  /* =========================================================
     MONEY FORMAT
  ========================================================= */

  const money = value => {

    return Number(
      value || 0
    ).toLocaleString(
      "en-IN"
    );

  };


  /* =========================================================
     FILTERED STUDENTS

     IMPORTANT:
     ADMIN LIST IS EMPTY UNTIL COLLEGE IS SELECTED.
  ========================================================= */

  const filteredStudents =
    useMemo(() => {

      /*
       * Student account should always see
       * only his/her own loaded record.
       */

      if (isStudentActive) {

        return students.filter(
          student =>
            canAccessStudent(
              student
            )
        );

      }


      /*
       * Admin / staff:
       * no list until a college is selected.
       */

      if (!filters.collegeId) {

        return [];

      }


      const search =
        searchText
          .trim()
          .toLowerCase();


      return students

        .filter(student => {

          /* ================= COLLEGE SCOPE ================= */

          const collegeScopeMatch =
            isSuperAdmin ||
            (
              currentUserCollegeId &&
              student.collegeId ===
                currentUserCollegeId
            );


          /* ================= FILTER ================= */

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


          /* ================= SEARCH ================= */

          const searchableText = [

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

            student.section

          ]

            .filter(
              value =>
                value !== null &&
                value !== undefined
            )

            .join(" ")

            .toLowerCase();


          const matchSearch =
            !search ||
            searchableText.includes(
              search
            );


          return (
            collegeScopeMatch &&
            matchFilter &&
            matchSearch
          );

        })

        .sort(
          (a, b) =>
            String(
              a.name || ""
            ).localeCompare(
              String(
                b.name || ""
              )
            )
        );

    }, [
      students,
      filters,
      searchText,
      isStudentActive,
      isSuperAdmin,
      currentUserCollegeId,
      currentERPUser
    ]);


  /* =========================================================
     FILTERED COUNT BEFORE SEARCH

     This gives total students according to
     academic filters and search result separately.
  ========================================================= */

  const academicFilteredCount =
    useMemo(() => {

      if (isStudentActive) {

        return students.filter(
          student =>
            canAccessStudent(
              student
            )
        ).length;

      }


      if (!filters.collegeId) {

        return 0;

      }


      return students.filter(
        student => {

          const collegeScopeMatch =
            isSuperAdmin ||
            (
              currentUserCollegeId &&
              student.collegeId ===
                currentUserCollegeId
            );


          return (
            collegeScopeMatch &&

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
            )
          );

        }
      ).length;

    }, [
      students,
      filters,
      isStudentActive,
      isSuperAdmin,
      currentUserCollegeId,
      currentERPUser
    ]);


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
          item =>
            item.id ===
            studentId
        );


      return feeHeads.reduce(
        (
          group,
          item,
          index
        ) => {

          const key =
            `${item.session || student?.session || ""} | ${
              item.academicMode ||
              student?.academicMode ||
              ""
            } ${
              item.semesterOrYear ||
              student?.semesterOrYear ||
              ""
            } | Section ${
              item.section ||
              student?.section ||
              ""
            }`;


          if (
            !group[
              key
            ]
          ) {

            group[
              key
            ] = [];

          }


          group[
            key
          ].push({

            ...item,

            feeIndex:
              index

          });


          return group;

        },
        {}
      );

    };


  /* =========================================================
     GENERATE TRANSACTION NUMBER
  ========================================================= */

  const generateTransactionNumber =
    () => {

      return (
        `COLG-${Date.now()}-${Math.floor(
          1000 +
          Math.random() *
            9000
        )}`
      );

    };


  /* =========================================================
     GENERATE FEE TRANSACTION NUMBER
  ========================================================= */

  const generateFeeTransactionNumber =
    async (
      student,
      feeIndex
    ) => {

      if (!canEdit) {

        alert(
          "You do not have Edit permission to generate a transaction number."
        );

        return;

      }


      if (isStudentActive) {

        alert(
          "Students cannot generate accounts transaction numbers."
        );

        return;

      }


      if (
        !canAccessStudent(
          student
        )
      ) {

        alert(
          "You cannot update fee data for a student from another college."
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
            "Fee record not found"
          );

          return;

        }


        const feeData =
          feeSnap.data();


        const feeHeads =
          feeData.feeHeads ||
          [];


        if (
          !feeHeads[
            feeIndex
          ]
        ) {

          alert(
            "Selected fee record not found"
          );

          return;

        }


        const transactionNo =
          generateTransactionNumber();


        const updatedFeeHeads =
          feeHeads.map(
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

                adminTransactionNumber:
                  transactionNo,

                transactionGeneratedAt:
                  new Date().toISOString(),

                transactionGeneratedBy:
                  uid ||
                  "admin",

                paymentVerificationStatus:
                  "transaction_generated",

                updatedAtText:
                  new Date().toISOString()

              };

            }
          );


        await setDoc(

          feeRef,

          {

            ...feeData,

            feeHeads:
              updatedFeeHeads,

            updatedAt:
              serverTimestamp()

          },

          {
            merge: true
          }

        );


        await fetchStudentsAndFees();


        alert(
          `Transaction Number Generated: ${transactionNo}`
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
     OPEN PAYMENT MODAL
  ========================================================= */

  const openPaymentModal = (
    student,
    feeIndex,
    item
  ) => {

    if (!canAdd) {

      alert(
        "You do not have Add/Payment permission."
      );

      return;

    }


    if (
      !canAccessStudent(
        student
      )
    ) {

      alert(
        "You cannot make a payment for a student outside your permitted college."
      );

      return;

    }


    const currentPayableAmount =
      getCurrentPayableAmount(
        item
      );


    if (currentPayableAmount <= 0) {

      alert(
        "This payment head is already cleared."
      );

      return;

    }


    setSelectedStudent(
      student
    );


    setSelectedFeeIndex(
      feeIndex
    );


    setSelectedFeeItem(
      normalizeAttendanceFineItem(
        item
      )
    );


    setPaymentForm({

      paymentOption:
        "manual",

      amountPaid:
        currentPayableAmount,

      paymentMode:
        "cash",

      transactionNumber:
        "",

      transactionId:
        "",

      remarks:
        ""

    });


    setPaymentModal(true);

  };


  /* =========================================================
     SUBMIT PAYMENT
  ========================================================= */

  const submitPayment = async e => {

    e.preventDefault();


    if (!canAdd) {

      alert(
        "You do not have Add/Payment permission."
      );

      return;

    }


    if (
      selectedStudent &&
      !canAccessStudent(
        selectedStudent
      )
    ) {

      alert(
        "You cannot update payment for a student outside your permitted college."
      );

      return;

    }


    if (
      !selectedStudent ||
      selectedFeeIndex === null
    ) {

      alert(
        "Payment record not selected"
      );

      return;

    }


    if (
      paymentForm.paymentOption ===
      "online"
    ) {

      alert(
        "Online payment/Razorpay integration will be added later."
      );

      return;

    }


    if (
      !paymentForm.transactionNumber.trim()
    ) {

      alert(
        "Please enter transaction number given by accounts department."
      );

      return;

    }


    try {

      setLoading(true);


      const feeRef =
        getFeeRef(
          selectedStudent.id
        );


      const feeSnap =
        await getDoc(
          feeRef
        );


      if (!feeSnap.exists()) {

        alert(
          "Fee record not found"
        );

        return;

      }


      const feeData =
        feeSnap.data();


      const feeHeads =
        normalizeAttendanceFineHeads(
          feeData.feeHeads || []
        );


      const selectedFee =
        feeHeads[
          selectedFeeIndex
        ];


      if (!selectedFee) {

        alert(
          "Fee record not found"
        );

        return;

      }


      const adminTxn =
        String(
          selectedFee.adminTransactionNumber ||
          ""
        ).trim();


      const userTxn =
        String(
          paymentForm.transactionNumber ||
          ""
        ).trim();


      if (!adminTxn) {

        alert(
          "Transaction number has not been generated by admin/accounts department yet."
        );

        return;

      }


      if (
        adminTxn !==
        userTxn
      ) {

        alert(
          "Transaction number does not match. Payment cannot be updated."
        );

        return;

      }


      const amountBeingPaid =
        Number(
          paymentForm.amountPaid ||
          0
        );


      if (
        !Number.isFinite(amountBeingPaid) ||
        amountBeingPaid <= 0
      ) {

        alert(
          "Please enter valid payment amount."
        );

        return;

      }


      const isAttendancePayment =
        isAttendanceFineItem(
          selectedFee
        );


      const currentPayable =
        getCurrentPayableAmount(
          selectedFee
        );


      if (currentPayable <= 0) {

        alert(
          "This payment head is already cleared."
        );

        return;

      }


      if (
        amountBeingPaid >
        currentPayable
      ) {

        alert(
          `Amount Paid cannot exceed current pending amount ₹${money(
            currentPayable
          )}.`
        );

        return;

      }


      /*
       * Existing non-attendance heads keep the old behaviour:
       * one fee-head transaction clears the complete head.
       *
       * Attendance Fine supports PARTIAL payment because its assessed
       * amount is generated by StudentAttendance and payment may be
       * received in one or more transactions.
       */
      if (
        !isAttendancePayment &&
        amountBeingPaid !==
          currentPayable
      ) {

        alert(
          `For this payment record, Amount Paid must be ₹${money(
            currentPayable
          )}.`
        );

        return;

      }


      const nowIso =
        new Date().toISOString();


      let attendancePaymentHistoryEntry =
        null;


      const updatedFeeHeads =
        feeHeads.map(
          (
            item,
            index
          ) => {

            if (
              index !==
              selectedFeeIndex
            ) {

              return item;

            }


            /* =============================================
               ATTENDANCE FINE PAYMENT
               Keep assessment unchanged, update only payment.
            ============================================= */

            if (
              isAttendanceFineItem(
                item
              )
            ) {

              const assessed =
                getAttendanceFineAssessedAmount(
                  item
                );

              const previousPaid =
                getAttendanceFinePaidAmount(
                  item
                );

              const cumulativePaid =
                Math.min(
                  previousPaid +
                    amountBeingPaid,
                  assessed
                );

              const balanceAmount =
                Math.max(
                  assessed -
                    cumulativePaid,
                  0
                );

              const paymentStatus =
                balanceAmount <= 0
                  ? "paid"
                  : cumulativePaid > 0
                    ? "partial"
                    : "pending";


              attendancePaymentHistoryEntry = {
                type:
                  "student_payment_transaction",
                source:
                  "StudentPayment",
                amountPaid:
                  amountBeingPaid,
                previousPaidAmount:
                  previousPaid,
                cumulativePaidAmount:
                  cumulativePaid,
                assessedFine:
                  assessed,
                balanceAmount,
                paymentStatus,
                paymentMode:
                  paymentForm.paymentMode,
                transactionNumber:
                  userTxn,
                transactionId:
                  paymentForm.transactionId ||
                  "",
                remarks:
                  paymentForm.remarks ||
                  "Attendance Fine payment",
                paidAt:
                  nowIso,
                updatedAt:
                  nowIso
              };


              return {
                ...item,

                amountType:
                  "attendance_fine",

                title:
                  item.title ||
                  "Attendance Fine",

                /* Assessment remains owned by StudentAttendance */
                amount:
                  assessed,

                assessedFine:
                  assessed,

                /* Cumulative payment shared by all 3 pages */
                payAmount:
                  cumulativePaid,

                paidAmount:
                  cumulativePaid,

                amountPaid:
                  cumulativePaid,

                balanceAmount,

                status:
                  paymentStatus,

                paymentStatus,

                paymentMode:
                  paymentForm.paymentMode,

                transactionId:
                  paymentForm.transactionId ||
                  "",

                enteredTransactionNumber:
                  userTxn,

                matchedTransactionNumber:
                  adminTxn,

                paymentVerificationStatus:
                  "verified",

                remarks:
                  paymentForm.remarks ||
                  item.remarks ||
                  "",

                paymentUpdatedAt:
                  nowIso,

                lastPaymentAmount:
                  amountBeingPaid,

                lastPaymentAt:
                  nowIso,

                paidAt:
                  balanceAmount <= 0
                    ? nowIso
                    : item.paidAt ||
                      "",

                updatedAtText:
                  nowIso,

                history: [
                  ...(item.history || []),
                  attendancePaymentHistoryEntry
                ],

                paymentHistory: [
                  ...(item.paymentHistory || []),
                  attendancePaymentHistoryEntry
                ]
              };

            }


            /* =============================================
               NORMAL FEE / FACILITY / DUES / FINE PAYMENT
            ============================================= */

            return {
              ...item,

              status:
                "paid",

              paymentMode:
                paymentForm.paymentMode,

              transactionId:
                paymentForm.transactionId ||
                "",

              enteredTransactionNumber:
                userTxn,

              matchedTransactionNumber:
                adminTxn,

              paymentVerificationStatus:
                "verified",

              remarks:
                paymentForm.remarks ||
                item.remarks ||
                "",

              paidAmount:
                amountBeingPaid,

              paidAt:
                nowIso,

              updatedAtText:
                nowIso
            };

          }
        );


      const normalizedFeeHeads =
        normalizeAttendanceFineHeads(
          updatedFeeHeads
        );


      const summary =
        calculateFeeSummary(
          normalizedFeeHeads
        );


      const courseFee =
        calculateCourseFeeFromHeads(
          normalizedFeeHeads,
          feeData
        );


      const overallStatus =
        summary.pending <= 0
          ? "all_clear"
          : summary.paid > 0
            ? "partial"
            : "pending";


      const overallStatusText =
        summary.pending <= 0
          ? "All Clear - No Pending Dues"
          : summary.paid > 0
            ? "Partial"
            : "Pending";


      await setDoc(

        feeRef,

        {
          ...feeData,

          feeHeads:
            normalizedFeeHeads,

          /* Course fee only - never fine/facility grand total */
          totalFee:
            courseFee,

          courseFee,

          /* All charge heads assessed */
          grossAmount:
            summary.total,

          /* Includes partial Attendance Fine payment */
          paidAmount:
            summary.paid,

          /* Includes only remaining Attendance Fine balance */
          dueFee:
            summary.pending,

          /* Attendance Fine shown elsewhere = CURRENT BALANCE */
          attendanceFine:
            summary.attendanceFine,

          overallStatus,

          status:
            overallStatusText,

          /* Keep AddAmount lock state consistent after final payment. */
          isLocked:
            summary.pending <= 0
              ? true
              : Boolean(feeData.isLocked),

          lockedAt:
            summary.pending <= 0
              ? feeData.lockedAt || nowIso
              : feeData.lockedAt || null,

          lockReason:
            summary.pending <= 0
              ? feeData.lockReason ||
                "Auto locked because no dues found"
              : feeData.lockReason || "",

          updatedAt:
            serverTimestamp()
        },

        {
          merge: true
        }

      );


      /*
       * Critical sync:
       * Payment is written back to attendance/{roll/reg/id} as well.
       * StudentAttendance can therefore show Paid / Balance Left using
       * the exact same cumulative payment after this transaction.
       */
      if (isAttendancePayment) {

        const updatedAttendanceFineHead =
          normalizedFeeHeads[
            selectedFeeIndex
          ];

        await syncAttendancePaymentToAttendance(
          selectedStudent,
          updatedAttendanceFineHead,
          attendancePaymentHistoryEntry
        );

      }


      alert(
        isAttendancePayment
          ? summary.attendanceFine <= 0
            ? "Attendance Fine payment completed. Fine is now All Clear on all synced pages ✅"
            : `Attendance Fine payment updated. Remaining ₹${money(summary.attendanceFine)} ✅`
          : "Payment verified and updated successfully ✅"
      );


      setPaymentModal(false);

      setSelectedStudent(null);

      setSelectedFeeIndex(null);

      setSelectedFeeItem(null);


      await fetchStudentsAndFees();

    } catch (error) {

      console.error(
        "Payment Sync Error:",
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

    const feeHeads =
      getFeeHeads(
        student.id
      );


    const summary =
      calculateFeeSummary(
        feeHeads
      );


    switch (key) {

      case "collegeName":

        return (
          collegeMap[
            student.collegeId
          ] ||
          student.collegeName ||
          ""
        );


      case "departmentName":

        return (
          departmentMap[
            student.departmentId
          ] ||
          student.departmentName ||
          ""
        );


      case "branchName":

        return (
          branchMap[
            student.branchId
          ] ||
          student.branchName ||
          ""
        );


      case "total":

        return summary.total;


      case "paid":

        return summary.paid;


      case "pending":

        return summary.pending;


      case "attendanceFine":

        return summary.attendanceFine;


      case "paymentStatus":

        return summary.pending <=
          0
          ? "All Clear"
          : "Pending";


      default:

        return (
          student[
            key
          ] ?? ""
        );

    }

  };


  /* =========================================================
     EXPORT ROWS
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
                  item.key ===
                  key
              );


            if (
              !column
            ) {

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
        "No students available to export."
      );

      return;

    }


    if (
      exportColumns.length ===
      0
    ) {

      alert(
        "Please select at least one field."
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
        header => ({
          wch: Math.max(
            14,
            header.length + 3
          )
        })
      );


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Student Payments"
    );


    const collegeName =
      (
        collegeMap[
          filters.collegeId
        ] ||
        "Students"
      )
        .replace(
          /[^a-zA-Z0-9]/g,
          "_"
        );


    const branchName =
      (
        branchMap[
          filters.branchId
        ] ||
        ""
      )
        .replace(
          /[^a-zA-Z0-9]/g,
          "_"
        );


    const semester =
      (
        filters.semesterOrYear ||
        ""
      )
        .replace(
          /[^a-zA-Z0-9]/g,
          "_"
        );


    let fileName =
      `${collegeName}_Payment_Records`;


    if (
      branchName
    ) {

      fileName +=
        `_${branchName}`;

    }


    if (
      semester
    ) {

      fileName +=
        `_${semester}`;

    }


    XLSX.writeFile(
      workbook,
      `${fileName}.xlsx`
    );

  };


  /* =========================================================
     HTML ESCAPE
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
        "No students available to export."
      );

      return;

    }


    if (
      exportColumns.length ===
      0
    ) {

      alert(
        "Please select at least one field."
      );

      return;

    }


    const rows =
      getExportRows();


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


    let html = `

      <html>

      <head>

        <title>
          Student Payment Report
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

          .filterInfo {
            text-align: center;
            margin-bottom: 15px;
            font-size: 11px;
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
            vertical-align: top;
            text-align: left;
          }

          th {
            background: #f1f1f1;
          }

        </style>

      </head>

      <body>

        <h3>
          Student Payment Records
        </h3>

        <div class="filterInfo">

          ${escapeHtml(
            selectedCollegeName
          )}

          ${
            selectedDepartmentName
              ? ` | ${escapeHtml(selectedDepartmentName)}`
              : ""
          }

          ${
            selectedBranchName
              ? ` | ${escapeHtml(selectedBranchName)}`
              : ""
          }

          ${
            filters.session
              ? ` | Session: ${escapeHtml(filters.session)}`
              : ""
          }

          ${
            filters.semesterOrYear
              ? ` | ${escapeHtml(filters.academicMode)} ${escapeHtml(filters.semesterOrYear)}`
              : ""
          }

          ${
            filters.section
              ? ` | Section: ${escapeHtml(filters.section)}`
              : ""
          }

          <br/>

          Total Records:
          ${filteredStudents.length}

        </div>

        <table>

          <thead>

            <tr>

    `;


    Object.keys(
      rows[0]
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


    if (
      !printWindow
    ) {

      alert(
        "Please allow pop-ups for PDF export."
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
     SELECTED PAYMENT
  ========================================================= */

  const selectedFeeAmount =
    getCurrentPayableAmount(
      selectedFeeItem
    );


  const selectedAdminTxn =
    selectedFeeItem?.adminTransactionNumber ||
    "";


  /* =========================================================
     CLOSE SENSITIVE UI WHEN PERMISSION / ROLE CHANGES
  ========================================================= */

  useEffect(() => {

    if (!canView) {

      setViewStudent(null);
      setPaymentModal(false);
      setShowExportModal(false);

    }


    if (!canAdd) {

      setPaymentModal(false);

    }


    if (!canExport) {

      setShowExportModal(false);

    }


    if (
      viewStudent &&
      !canAccessStudent(
        viewStudent
      )
    ) {

      setViewStudent(null);
      setPaymentModal(false);

    }

  }, [
    activeRole,
    canView,
    canAdd,
    canExport,
    currentUserCollegeId,
    isSuperAdmin,
    isStudentActive
  ]);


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
              Student Payment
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
              Student Payment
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
            Student Hub
          </li>

          <li className="breadcrumb-item active">
            Student Payment
          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {!isStudentActive &&
          !isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Showing student payment data only for{" "}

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


            {/* =================================================
                ADMIN FILTER PANEL
            ================================================= */}

            {!isStudentActive && (

              <div className="card mb-3">


                {/* ================= HEADER ================= */}

                <div className="card-header">

                  <div className="d-flex justify-content-between align-items-center flex-wrap">

                    <div className="card-title mb-0">

                      <u>
                        Student Payment - Search & Filter
                      </u>

                    </div>


                    <div
                      className="d-flex align-items-center flex-wrap"
                      style={{
                        gap: "7px"
                      }}
                    >


                      {filters.collegeId && (

                        <span
                          className="badge bg-danger"
                          style={{
                            padding:
                              "8px 12px"
                          }}
                        >

                          Students:{" "}

                          {
                            academicFilteredCount
                          }

                        </span>

                      )}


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
                          Export
                        </button>

                      )}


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

                </div>


                {/* ================= BODY ================= */}

                <div className="card-body">


                  <div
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
                              name="collegeId"
                              value={
                                filters.collegeId
                              }
                              onChange={
                                handleFilterChange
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
                            name="departmentId"
                            value={
                              filters.departmentId
                            }
                            disabled={
                              !filters.collegeId
                            }
                            onChange={
                              handleFilterChange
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
                            name="branchId"
                            value={
                              filters.branchId
                            }
                            disabled={
                              !filters.departmentId
                            }
                            onChange={
                              handleFilterChange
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
                            name="session"
                            value={
                              filters.session
                            }
                            disabled={
                              !filters.branchId
                            }
                            onChange={
                              handleFilterChange
                            }
                          >

                            <option value="">
                              All Sessions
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
                            name="semesterOrYear"
                            value={
                              filters.semesterOrYear
                            }
                            disabled={
                              !filters.session
                            }
                            onChange={
                              handleFilterChange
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

                                  {filters.academicMode
                                    ? `${filters.academicMode} - `
                                    : ""
                                  }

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
                            name="section"
                            value={
                              filters.section
                            }
                            disabled={
                              !filters.semesterOrYear
                            }
                            onChange={
                              handleFilterChange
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


                      {/* ================= SEARCH ================= */}

                      <div className="col-xl-4 col-lg-4 col-md-8 col-sm-12">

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
                              placeholder="Name, Roll No, Registration Code, Email, Mobile..."
                              value={
                                searchText
                              }
                              disabled={
                                !filters.collegeId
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


                      {/* ================= EXPORT ================= */}

                      <div className="col-xl-2 col-lg-2 col-md-4 col-sm-12">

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
                              className="btn btn-success w-100"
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
                        ACTIVE FILTERS / RESULTS
                    ================================================= */}

                    {filters.collegeId && (

                      <div
                        className="mt-2 pt-2"
                        style={{
                          borderTop:
                            "1px solid #e5e8ed"
                        }}
                      >

                        <div className="d-flex align-items-center flex-wrap"
                          style={{
                            gap:
                              "5px"
                          }}
                        >

                          <small
                            className="text-muted"
                            style={{
                              fontWeight:
                                "600"
                            }}
                          >
                            Showing:
                          </small>


                          <span className="badge bg-success">

                            {
                              collegeMap[
                                filters.collegeId
                              ]
                            }

                          </span>


                          {filters.departmentId && (

                            <span className="badge bg-info">

                              {
                                departmentMap[
                                  filters.departmentId
                                ]
                              }

                            </span>

                          )}


                          {filters.branchId && (

                            <span className="badge bg-secondary">

                              {
                                branchMap[
                                  filters.branchId
                                ]
                              }

                            </span>

                          )}


                          {filters.session && (

                            <span className="badge bg-info">

                              Session:{" "}
                              {
                                filters.session
                              }

                            </span>

                          )}


                          {filters.semesterOrYear && (

                            <span className="badge bg-danger">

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


                          <span
                            className="badge bg-success"
                            style={{
                              marginLeft:
                                "5px"
                            }}
                          >

                            Total:{" "}

                            {
                              academicFilteredCount
                            }

                          </span>


                          {searchText && (

                            <span className="badge bg-warning text-dark">

                              Search Result:{" "}

                              {
                                filteredStudents.length
                              }

                            </span>

                          )}

                        </div>

                      </div>

                    )}

                  </div>

                </div>

              </div>

            )}


            {/* =================================================
                PAYMENT RECORDS CARD
            ================================================= */}

            <div className="card">


              <div className="card-header">

                <div className="d-flex justify-content-between align-items-center flex-wrap">

                  <div className="card-title mb-0">

                    <u>
                      Student Payment Records
                    </u>

                  </div>


                  <div>

                    {(isStudentActive ||
                      filters.collegeId) && (

                      <span
                        className="badge bg-danger"
                        style={{
                          padding:
                            "8px 12px"
                        }}
                      >
                        Students:{" "}
                        {
                          filteredStudents.length
                        }
                      </span>

                    )}

                  </div>

                </div>

              </div>


              <div className="card-body table-responsive">


                {/* =================================================
                    BEFORE COLLEGE SELECTION
                ================================================= */}

                {!isStudentActive &&
                  !filters.collegeId ? (

                  <div className="alert alert-info mb-0">

                    Please select a <b>College</b> above to display students.

                    You can then further filter them by Department, Branch,
                    Session, Semester / Year and Section.

                  </div>

                ) : pageLoading ? (

                  <div className="text-center py-4">

                    Loading student payment records...

                  </div>

                ) : (

                  <table
                    className="table table-bordered table-hover align-middle mb-0"
                    style={{
                      minWidth:
                        "1200px"
                    }}
                  >

                    <thead>

                      <tr>

                        <th>
                          #
                        </th>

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
                          Semester / Year
                        </th>

                        <th>
                          Section
                        </th>

                        <th>
                          Total
                        </th>

                        <th>
                          Paid
                        </th>

                        <th>
                          Pending
                        </th>

                        <th>
                          Attendance Fine
                        </th>

                        <th>
                          Status
                        </th>

                        <th
                          style={{
                            minWidth:
                              "110px"
                          }}
                        >
                          Action
                        </th>

                      </tr>

                    </thead>


                    <tbody>

                      {filteredStudents.map(
                        (
                          student,
                          index
                        ) => {

                          const feeHeads =
                            getFeeHeads(
                              student.id
                            );


                          const summary =
                            calculateFeeSummary(
                              feeHeads
                            );


                          return (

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
                                  student.branchName ||
                                  branchMap[
                                    student.branchId
                                  ] ||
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


                              <td className="fw-bold">

                                ₹
                                {
                                  money(
                                    summary.total
                                  )
                                }

                              </td>


                              <td className="text-success fw-bold">

                                ₹
                                {
                                  money(
                                    summary.paid
                                  )
                                }

                              </td>


                              <td className="text-danger fw-bold">

                                ₹
                                {
                                  money(
                                    summary.pending
                                  )
                                }

                              </td>


                              <td>

                                ₹
                                {
                                  money(
                                    summary.attendanceFine
                                  )
                                }

                              </td>


                              <td>

                                {summary.pending <=
                                0 ? (

                                  <span className="badge bg-success">
                                    All Clear
                                  </span>

                                ) : (

                                  <span className="badge bg-warning text-dark">
                                    Pending
                                  </span>

                                )}

                              </td>


                              <td>

                                {summary.pending <=
                                0 ? (

                                  <button
                                    type="button"
                                    className="btn btn-success btn-sm"
                                    disabled
                                  >
                                    All Clear
                                  </button>

                                ) : (

                                  <button
                                    type="button"
                                    className="btn btn-info btn-sm"
                                    onClick={() =>
                                      openStudentPaymentDetails(
                                        student
                                      )
                                    }
                                  >
                                    {canAdd
                                      ? "View & Pay"
                                      : "View"
                                    }
                                  </button>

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
                            colSpan="14"
                            className="text-center py-4 text-muted"
                          >

                            {searchText

                              ? "No student matched your search."

                              : "No students found for the selected filters."
                            }

                          </td>

                        </tr>

                      )}

                    </tbody>

                  </table>

                )}

              </div>

            </div>


            {/* =================================================
                VIEW STUDENT PAYMENT DETAILS
            ================================================= */}

            {viewStudent && canView && (

              <div
                className="modal fade show d-block"
                style={{
                  background: "#00000080",
                  position: "fixed",
                  inset: 0,
                  overflow: "hidden",
                  padding: "10px 0",
                  zIndex: 1050
                }}
              >

                <div
                  className="modal-dialog modal-xl"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "1180px",
                    height: "calc(100vh - 20px)",
                    margin: "0 auto"
                  }}
                >

                  <div
                    className="modal-content"
                    style={{
                      height: "100%",
                      maxHeight: "100%",
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden"
                    }}
                  >


                    <div
                      className="modal-header"
                      style={{
                        flexShrink: 0
                      }}
                    >

                      <h5 className="modal-title">

                        Student Payment Details -{" "}

                        {
                          viewStudent.name
                        }

                      </h5>


                      <button
                        type="button"
                        className="close"
                        aria-label="Close"
                        onClick={() =>
                          setViewStudent(
                            null
                          )
                        }
                        style={{
                          fontSize: "28px",
                          lineHeight: "1",
                          opacity: "1",
                          color: "#ffffff",
                          textShadow: "none"
                        }}
                      >
                        <span aria-hidden="true">&times;</span>
                      </button>

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        flex: "1 1 auto",
                        minHeight: 0,
                        overflowY: "auto",
                        overflowX: "hidden",
                        WebkitOverflowScrolling: "touch"
                      }}
                    >


                      {/* ================= STUDENT INFO ================= */}

                      <div className="alert alert-info">

                        <strong>
                          Roll:
                        </strong>{" "}

                        {
                          viewStudent.rollNumber
                        }

                        {" | "}

                        <strong>
                          Registration:
                        </strong>{" "}

                        {
                          viewStudent.registrationCode
                        }

                        {" | "}

                        <strong>
                          Branch:
                        </strong>{" "}

                        {
                          viewStudent.branchName
                        }

                        {" | "}

                        <strong>
                          Semester:
                        </strong>{" "}

                        {
                          viewStudent.academicMode
                        }{" "}

                        {
                          viewStudent.semesterOrYear
                        }

                      </div>


                      {Object.entries(

                        groupFeeHeadsSemesterWise(
                          viewStudent.id
                        )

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

                                  {
                                    isOpen
                                      ? "▼"
                                      : "▶"
                                  }

                                  {" "}

                                  {
                                    semesterTitle
                                  }

                                </b>

                              </div>


                              {isOpen && (

                                <div className="card-body table-responsive">

                                  <table
                                    className="table table-bordered mb-0"
                                    style={{
                                      minWidth:
                                        "900px"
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
                                          Amount
                                        </th>

                                        <th>
                                          Status
                                        </th>

                                        <th>
                                          Due Date
                                        </th>

                                        <th>
                                          Txn No.
                                        </th>

                                        <th>
                                          Remark
                                        </th>

                                        <th>
                                          Payment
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

                                            <td>
                                              {
                                                item.amountType
                                              }
                                            </td>


                                            <td>
                                              {
                                                item.title
                                              }
                                            </td>


                                            <td>

                                              {isAttendanceFineItem(item) ? (
                                                <>
                                                  <div>
                                                    ₹{money(
                                                      getAttendanceFineAssessedAmount(
                                                        item
                                                      )
                                                    )}
                                                  </div>

                                                  <small className={
                                                    getAttendanceFineOutstandingAmount(item) <= 0
                                                      ? "text-success"
                                                      : "text-danger"
                                                  }>
                                                    Due ₹{money(
                                                      getAttendanceFineOutstandingAmount(
                                                        item
                                                      )
                                                    )}
                                                  </small>
                                                </>
                                              ) : (
                                                <>
                                                  ₹{money(
                                                    item.amount
                                                  )}
                                                </>
                                              )}

                                            </td>


                                            <td>

                                              {isPaidLike(item) ? (

                                                <span className="badge bg-success">
                                                  {normalizeStatus(item.status) === "waived"
                                                    ? "Waived"
                                                    : "Paid"}
                                                </span>

                                              ) : (

                                                <span className="badge bg-warning text-dark">

                                                  {normalizeStatus(item.paymentStatus || item.status) === "partial"
                                                    ? "Partial"
                                                    : "Pending"}

                                                </span>

                                              )}

                                            </td>


                                            <td>

                                              {
                                                item.dueDate ||
                                                "-"
                                              }

                                            </td>


                                            <td>

                                              {item.adminTransactionNumber ? (

                                                <span className="badge bg-danger">

                                                  {
                                                    item.adminTransactionNumber
                                                  }

                                                </span>

                                              ) : (

                                                "-"

                                              )}


                                              {!isStudentActive &&
                                                canEdit &&
                                                getCurrentPayableAmount(item) > 0 && (

                                                <div className="mt-1">

                                                  <button
                                                    type="button"
                                                    className="btn btn-warning btn-sm"
                                                    disabled={
                                                      loading
                                                    }
                                                    onClick={() =>
                                                      generateFeeTransactionNumber(
                                                        viewStudent,
                                                        item.feeIndex
                                                      )
                                                    }
                                                  >
                                                    Generate Txn
                                                  </button>

                                                </div>

                                              )}

                                            </td>


                                            <td>

                                              {
                                                item.remarks ||
                                                "-"
                                              }

                                            </td>


                                            <td>

                                              {getCurrentPayableAmount(item) > 0 ? (

                                                canAdd ? (

                                                  <button
                                                    type="button"
                                                    className="btn btn-success btn-sm"
                                                    onClick={() =>
                                                      openPaymentModal(
                                                        viewStudent,
                                                        item.feeIndex,
                                                        item
                                                      )
                                                    }
                                                  >
                                                    Pay Now
                                                  </button>

                                                ) : (

                                                  <span className="badge bg-warning text-dark">
                                                    Payment Restricted
                                                  </span>

                                                )

                                              ) : (

                                                <span className="badge bg-success">
                                                  Paid
                                                </span>

                                              )}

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


                      {Object.keys(

                        groupFeeHeadsSemesterWise(
                          viewStudent.id
                        )

                      ).length ===
                        0 && (

                        <div className="alert alert-warning">

                          No fee records found for this student.

                        </div>

                      )}

                    </div>


                    <div
                      className="modal-footer d-flex flex-wrap"
                      style={{
                        flexShrink: 0,
                        position: "sticky",
                        bottom: 0,
                        background: "#ffffff",
                        zIndex: 5,
                        borderTop: "1px solid #dee2e6",
                        gap: "8px",
                        paddingBottom: "max(12px, env(safe-area-inset-bottom))"
                      }}
                    >

                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{
                          minWidth: "110px"
                        }}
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
                PAYMENT MODAL
            ================================================= */}

            {paymentModal && canAdd && (

              <div
                className="modal fade show d-block"
                style={{
                  background: "#00000080",
                  position: "fixed",
                  inset: 0,
                  overflow: "hidden",
                  WebkitOverflowScrolling: "touch",
                  padding: "10px 0",
                  zIndex: 1060
                }}
              >

                <div
                  className="modal-dialog"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "520px",
                    height: "calc(100vh - 20px)",
                    margin: "0 auto"
                  }}
                >

                  <form
                    className="modal-content"
                    onSubmit={
                      submitPayment
                    }
                    style={{
                      height: "100%",
                      maxHeight: "100%",
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden"
                    }}
                  >

                    <div
                      className="modal-header"
                      style={{
                        flexShrink: 0
                      }}
                    >

                      <h5 className="modal-title">
                        Make Payment
                      </h5>


                      <button
                        type="button"
                        className="close"
                        aria-label="Close"
                        onClick={() =>
                          setPaymentModal(
                            false
                          )
                        }
                        style={{
                          fontSize: "28px",
                          lineHeight: "1",
                          opacity: "1",
                          color: "#ffffff",
                          textShadow: "none"
                        }}
                      >
                        <span aria-hidden="true">&times;</span>
                      </button>

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        overflowY: "auto",
                        WebkitOverflowScrolling: "touch",
                        flex: "1 1 auto",
                        minHeight: 0
                      }}
                    >


                      <div className="alert alert-info">

                        <b>
                          Current Payable:
                        </b>{" "}

                        ₹
                        {
                          money(
                            selectedFeeAmount
                          )
                        }


                        <br />


                        <b>
                          Accounts Transaction No:
                        </b>{" "}

                        {
                          selectedAdminTxn
                            ? selectedAdminTxn
                            : "Not generated yet"
                        }

                      </div>


                      <div className="mb-3">

                        <label>
                          Choose Payment Option
                        </label>


                        <select
                          className="form-control"
                          value={
                            paymentForm.paymentOption
                          }
                          onChange={
                            e =>
                              setPaymentForm(
                                prev => ({

                                  ...prev,

                                  paymentOption:
                                    e.target.value

                                })
                              )
                          }
                        >

                          <option value="manual">
                            Take Details Manually
                          </option>

                          <option value="online">
                            Make Payment Online
                          </option>

                        </select>

                      </div>


                      {paymentForm.paymentOption ===
                        "online" && (

                        <div className="alert alert-warning">

                          Razorpay/online payment integration will be added later.

                        </div>

                      )}


                      {paymentForm.paymentOption ===
                        "manual" && (

                        <>


                          <div className="mb-3">

                            <label>
                              Amount Paid
                            </label>


                            <input
                              type="number"
                              min="1"
                              max={selectedFeeAmount}
                              className="form-control"
                              value={
                                paymentForm.amountPaid
                              }
                              onChange={
                                e =>
                                  setPaymentForm(
                                    prev => ({

                                      ...prev,

                                      amountPaid:
                                        e.target.value

                                    })
                                  )
                              }
                              required
                            />

                          </div>


                          <div className="mb-3">

                            <label>
                              Payment Mode
                            </label>


                            <select
                              className="form-control"
                              value={
                                paymentForm.paymentMode
                              }
                              onChange={
                                e =>
                                  setPaymentForm(
                                    prev => ({

                                      ...prev,

                                      paymentMode:
                                        e.target.value

                                    })
                                  )
                              }
                            >

                              <option value="cash">
                                Cash
                              </option>

                              <option value="upi">
                                UPI
                              </option>

                              <option value="card">
                                Card
                              </option>

                              <option value="bank_transfer">
                                Bank Transfer
                              </option>

                              <option value="online">
                                Online
                              </option>

                            </select>

                          </div>


                          <div className="mb-3">

                            <label>
                              Transaction Number Given by Accounts Department
                            </label>


                            <input
                              className="form-control"
                              placeholder="Enter Accounts Transaction Number"
                              value={
                                paymentForm.transactionNumber
                              }
                              onChange={
                                e =>
                                  setPaymentForm(
                                    prev => ({

                                      ...prev,

                                      transactionNumber:
                                        e.target.value

                                    })
                                  )
                              }
                              required
                            />

                          </div>


                          <div className="mb-3">

                            <label>
                              Payment Reference / UPI / Bank Transaction ID
                            </label>


                            <input
                              className="form-control"
                              value={
                                paymentForm.transactionId
                              }
                              onChange={
                                e =>
                                  setPaymentForm(
                                    prev => ({

                                      ...prev,

                                      transactionId:
                                        e.target.value

                                    })
                                  )
                              }
                            />

                          </div>


                          <div className="mb-3">

                            <label>
                              Remarks
                            </label>


                            <textarea
                              className="form-control"
                              value={
                                paymentForm.remarks
                              }
                              onChange={
                                e =>
                                  setPaymentForm(
                                    prev => ({

                                      ...prev,

                                      remarks:
                                        e.target.value

                                    })
                                  )
                              }
                            />

                          </div>

                        </>

                      )}

                    </div>


                    <div
                      className="modal-footer d-flex flex-wrap"
                      style={{
                        flexShrink: 0,
                        position: "sticky",
                        bottom: 0,
                        background: "#ffffff",
                        zIndex: 3,
                        borderTop: "1px solid #dee2e6",
                        gap: "8px",
                        paddingBottom: "max(12px, env(safe-area-inset-bottom))"
                      }}
                    >

                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{
                          flex: "1 1 130px"
                        }}
                        onClick={() =>
                          setPaymentModal(
                            false
                          )
                        }
                      >
                        Cancel
                      </button>


                      <button
                        type="submit"
                        className="btn btn-success"
                        style={{
                          flex: "1 1 170px"
                        }}
                        disabled={
                          loading
                        }
                      >

                        {loading
                          ? "Processing..."
                          : "Submit Payment"
                        }

                      </button>

                    </div>

                  </form>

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
                  background: "#00000080",
                  position: "fixed",
                  inset: 0,
                  overflow: "hidden",
                  padding: "10px 0",
                  zIndex: 1050
                }}
              >

                <div
                  className="modal-dialog modal-lg"
                  style={{
                    width: "calc(100% - 20px)",
                    maxWidth: "820px",
                    height: "calc(100vh - 20px)",
                    margin: "0 auto"
                  }}
                >

                  <div
                    className="modal-content"
                    style={{
                      height: "100%",
                      maxHeight: "100%",
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden"
                    }}
                  >


                    <div
                      className="modal-header"
                      style={{
                        flexShrink: 0
                      }}
                    >

                      <div>

                        <h5 className="modal-title">
                          Export Student Payment Records
                        </h5>


                        <small className="text-muted">

                          Exporting{" "}

                          <strong>
                            {
                              filteredStudents.length
                            }
                          </strong>

                          {" "}currently filtered student(s)

                        </small>

                      </div>


                      <button
                        type="button"
                        className="close"
                        aria-label="Close"
                        onClick={() =>
                          setShowExportModal(
                            false
                          )
                        }
                        style={{
                          fontSize: "28px",
                          lineHeight: "1",
                          opacity: "1",
                          color: "#ffffff",
                          textShadow: "none"
                        }}
                      >
                        <span aria-hidden="true">&times;</span>
                      </button>

                    </div>


                    <div
                      className="modal-body"
                      style={{
                        flex: "1 1 auto",
                        minHeight: 0,
                        overflowY: "auto",
                        overflowX: "hidden",
                        WebkitOverflowScrolling: "touch"
                      }}
                    >


                      {/* ================= FILTER INFO ================= */}

                      <div className="alert alert-info">

                        <strong>
                          Current Filter:
                        </strong>


                        <br />


                        College:{" "}

                        {
                          collegeMap[
                            filters.collegeId
                          ] ||
                          "All"
                        }


                        {" | "}


                        Department:{" "}

                        {
                          departmentMap[
                            filters.departmentId
                          ] ||
                          "All"
                        }


                        {" | "}


                        Branch:{" "}

                        {
                          branchMap[
                            filters.branchId
                          ] ||
                          "All"
                        }


                        {" | "}


                        Session:{" "}

                        {
                          filters.session ||
                          "All"
                        }


                        {" | "}


                        Semester / Year:{" "}

                        {
                          filters.semesterOrYear ||
                          "All"
                        }


                        {" | "}


                        Section:{" "}

                        {
                          filters.section ||
                          "All"
                        }


                        {searchText && (

                          <>
                            <br />

                            Search:{" "}

                            <strong>
                              {
                                searchText
                              }
                            </strong>
                          </>

                        )}

                      </div>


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


                    <div
                      className="modal-footer d-flex flex-wrap"
                      style={{
                        flexShrink: 0,
                        position: "sticky",
                        bottom: 0,
                        background: "#ffffff",
                        zIndex: 5,
                        borderTop: "1px solid #dee2e6",
                        gap: "8px",
                        paddingBottom: "max(12px, env(safe-area-inset-bottom))"
                      }}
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


export default StudentPayment;
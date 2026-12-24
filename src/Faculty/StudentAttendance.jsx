import React, { useEffect, useMemo, useState } from "react";

import {

  collection,

  getDocs,

  query,

  where,

  doc,

  getDoc,

  setDoc,

  serverTimestamp,

  writeBatch

} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";



const clean = value => String(value ?? "").trim();

const lower = value => clean(value).toLowerCase();

const same = (a, b) => lower(a) === lower(b);

const normalizeRole = role =>
  lower(
    typeof role === "object"
      ? role?.value || role?.name || role?.label
      : role
  ).replace(/[\s_-]/g, "");

export const StudentAttendance = () => {

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canApprove,
    canReject,
    canExport,
    canPrint,
    canDownload
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isStudent = activeRoleKey === "student";

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  const [startPercentage, setStartPercentage] = useState(0);



  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [sections, setSections] = useState([]);

  const [academicUnits, setAcademicUnits] = useState([]);



  const [filters, setFilters] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    session: "",

    semesterOrYear: "",

    section: ""

  });



  const [attendanceRows, setAttendanceRows] = useState([]);

  const [search, setSearch] = useState("");

  const [lockFilter, setLockFilter] = useState("all");

  const [loading, setLoading] = useState(false);

  const [bulkLoading, setBulkLoading] = useState(false);

  const [historyStudent, setHistoryStudent] = useState(null);

  const [studentSearch, setStudentSearch] = useState("");

  const [showExportModal, setShowExportModal] = useState(false);

  const [savingFineId, setSavingFineId] = useState("");

  const [unlockingId, setUnlockingId] = useState("");

  const [savingAdminId, setSavingAdminId] = useState("");



  const exportableColumns = [

    { key: "rollNumber", label: "Roll Number" },

    { key: "registrationCode", label: "Registration Code" },

    { key: "name", label: "Student Name" },

    { key: "collegeName", label: "College" },

    { key: "departmentName", label: "Department" },

    { key: "branchName", label: "Branch" },

    { key: "session", label: "Session" },

    { key: "semesterOrYear", label: "Semester / Year" },

    { key: "section", label: "Section" },

    { key: "totalClasses", label: "Total Classes" },

    { key: "present", label: "Present" },

    { key: "absent", label: "Absent" },

    { key: "attendancePercentage", label: "Attendance %" },

    { key: "assessedFine", label: "Assessed Fine" },

    { key: "autoFine", label: "Auto Fine (Current Due)" },

    { key: "payAmount", label: "Pay Amount" },

    { key: "balanceAmount", label: "Balance Left" },

    { key: "paymentStatus", label: "Payment Status" },

    { key: "adminStatus", label: "Admin Status" },

    { key: "lockStatus", label: "Lock Status" },

    { key: "notes", label: "Admin Notes" },

    { key: "lastUpdatedAt", label: "Last Updated" }

  ];



  const [exportColumns, setExportColumns] = useState(

    exportableColumns.map(c => c.key)

  );



  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async firebaseUser => {
        setCurrentUser(firebaseUser || null);
        setScopeError("");

        if (!firebaseUser) {
          setUserProfile(null);
          setScopedCollegeId("");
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
              firebaseUid: firebaseUser.uid,
              ...directSnap.data()
            };
          }

          if (!profile && firebaseUser.email) {
            const profileSnap = await getDocs(
              query(
                collection(db, "users"),
                where("email", "==", firebaseUser.email)
              )
            );

            if (!profileSnap.empty) {
              profile = {
                id: profileSnap.docs[0].id,
                firebaseUid: firebaseUser.uid,
                ...profileSnap.docs[0].data()
              };
            }
          }

          if (!profile) {
            setUserProfile(null);
            setScopeError(
              "Your ERP user profile was not found."
            );
          } else {
            setUserProfile(profile);
          }
        } catch (error) {
          console.error(
            "ERP profile load error:",
            error
          );

          setUserProfile(null);
          setScopeError(
            "Unable to determine the logged-in ERP user profile."
          );
        } finally {
          setAuthReady(true);
        }
      }
    );

    return () => unsubscribe();
  }, []);

  const currentUserCollegeKey =
    userProfile?.collegeId ||
    userProfile?.college?.id ||
    userProfile?.college?.value ||
    userProfile?.collegeCode ||
    (typeof userProfile?.college === "string"
      ? userProfile.college
      : "") ||
    userProfile?.collegeName ||
    "";

  const resolveOwnCollege = async () => {
    if (!currentUserCollegeKey) return null;

    try {
      const directSnap = await getDoc(
        doc(
          db,
          "colleges",
          String(currentUserCollegeKey)
        )
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data()
        };
      }
    } catch (error) {
      console.warn(
        "Direct college lookup failed:",
        error
      );
    }

    const fields = [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName"
    ];

    for (const field of fields) {
      try {
        const snap = await getDocs(
          query(
            collection(db, "colleges"),
            where(
              field,
              "==",
              currentUserCollegeKey
            )
          )
        );

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data()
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

  const clearRoleScopedState = () => {
    setFilters({
      collegeId: "",
      departmentId: "",
      branchId: "",
      session: "",
      semesterOrYear: "",
      section: ""
    });

    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setSessions([]);
    setSections([]);
    setAcademicUnits([]);
    setAttendanceRows([]);
    setSearch("");
    setStudentSearch("");
    setLockFilter("all");
    setHistoryStudent(null);
    setShowExportModal(false);
    setSavingFineId("");
    setUnlockingId("");
    setSavingAdminId("");
    setStartPercentage(0);
  };

  const loadRoleScope = async () => {
    if (!canView || !currentUser || !userProfile) {
      return;
    }

    setScopeError("");

    if (isSuperAdmin) {
      const snap = await getDocs(
        collection(db, "colleges")
      );

      setColleges(
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }))
      );

      setScopedCollegeId("");
      return;
    }

    const ownCollege = await resolveOwnCollege();

    if (!ownCollege) {
      setScopedCollegeId("");
      setColleges([]);
      setAttendanceRows([]);
      setScopeError(
        "No valid college is assigned to your ERP user account."
      );
      return;
    }

    setScopedCollegeId(ownCollege.id);
    setColleges([ownCollege]);

    const baseFilters = {
      collegeId: ownCollege.id,
      departmentId: "",
      branchId: "",
      session: "",
      semesterOrYear: "",
      section: ""
    };

    if (!isStudent) {
      setFilters(baseFilters);
      await fetchDepartments(ownCollege.id);
      return;
    }

    const studentDepartmentId =
      clean(userProfile.departmentId);

    const studentBranchId =
      clean(userProfile.branchId);

    const studentSession =
      clean(
        userProfile.session ||
        userProfile.academicSession
      );

    const studentUnit =
      clean(
        userProfile.semesterOrYear ||
        userProfile.semester ||
        userProfile.year
      );

    const studentSection =
      clean(userProfile.section);

    const finalFilters = {
      collegeId: ownCollege.id,
      departmentId: studentDepartmentId,
      branchId: studentBranchId,
      session: studentSession,
      semesterOrYear: studentUnit,
      section: studentSection
    };

    setFilters(finalFilters);

    if (studentDepartmentId) {
      const departmentSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );

      const departmentList =
        departmentSnap.docs
          .map(d => ({
            id: d.id,
            ...d.data()
          }))
          .filter(
            item =>
              !item.status ||
              same(item.status, "active")
          );

      setDepartments(departmentList);

      const department = departmentList.find(
        item => item.id === studentDepartmentId
      );

      const units = Array.isArray(
        department?.schemeValues
      )
        ? department.schemeValues
        : [];

      setAcademicUnits(
        studentUnit && !units.some(
          value => same(value, studentUnit)
        )
          ? [...units, studentUnit]
          : units
      );
    }

    if (studentBranchId) {
      const branchSnap = await getDocs(
        query(
          collection(db, "branches"),
          where(
            "departmentId",
            "==",
            studentDepartmentId
          )
        )
      );

      setBranches(
        branchSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }))
      );

      const sessionSnap = await getDocs(
        query(
          collection(db, "sessions"),
          where("branchId", "==", studentBranchId)
        )
      );

      const sessionList =
        sessionSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      if (
        studentSession &&
        !sessionList.some(item =>
          same(item.session, studentSession)
        )
      ) {
        sessionList.push({
          id: `profile_${studentSession}`,
          session: studentSession,
          sections: studentSection
            ? [studentSection]
            : []
        });
      }

      setSessions(sessionList);

      const sessionRecord = sessionList.find(
        item =>
          same(item.session, studentSession)
      );

      const sectionList = Array.isArray(
        sessionRecord?.sections
      )
        ? sessionRecord.sections
        : [];

      setSections(
        studentSection &&
          !sectionList.some(value =>
            same(value, studentSection)
          )
          ? [...sectionList, studentSection]
          : sectionList
      );
    }
  };

  useEffect(() => {
    if (
      permissionLoading ||
      !authReady
    ) {
      return;
    }

    clearRoleScopedState();
    setScopeError("");

    if (!canView) return;

    if (!currentUser || !userProfile) {
      return;
    }

    loadRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    currentUser?.uid,
    userProfile?.id,
    currentUserCollegeKey
  ]);

  useEffect(() => {
    if (
      permissionLoading ||
      !authReady ||
      !canView ||
      !currentUser ||
      !userProfile
    ) {
      setAttendanceRows([]);
      return;
    }

    fetchStudentsAndAttendance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters,
    permissionLoading,
    authReady,
    canView,
    activeRole,
    currentUser?.uid,
    userProfile?.id
  ]);

  const canAccessCollege = targetCollegeId => {
    if (isSuperAdmin) return true;

    return (
      Boolean(scopedCollegeId) &&
      String(targetCollegeId || "") ===
      String(scopedCollegeId)
    );
  };

  const isCurrentStudent = student => {
    if (!isStudent) return true;
    if (!student || !userProfile) return false;

    const ids = [
      userProfile.id,
      userProfile.uid,
      userProfile.firebaseUid,
      currentUser?.uid
    ]
      .filter(Boolean)
      .map(String);

    if (
      student.id &&
      ids.includes(String(student.id))
    ) {
      return true;
    }

    if (
      student.uid &&
      ids.includes(String(student.uid))
    ) {
      return true;
    }

    if (
      userProfile.email &&
      student.email &&
      same(
        userProfile.email,
        student.email
      )
    ) {
      return true;
    }

    if (
      userProfile.registrationCode &&
      student.registrationCode &&
      same(
        userProfile.registrationCode,
        student.registrationCode
      )
    ) {
      return true;
    }

    if (
      userProfile.rollNumber &&
      student.rollNumber &&
      same(
        userProfile.rollNumber,
        student.rollNumber
      )
    ) {
      return true;
    }

    return false;
  };

  const canAccessRow = row => {
    if (!row?.student) return false;

    if (
      !canAccessCollege(
        row.student.collegeId ||
        filters.collegeId
      )
    ) {
      return false;
    }

    return isCurrentStudent(row.student);
  };

  const canSaveFineRow = row => {
    if (
      !row ||
      isStudent ||
      row.isLocked ||
      !canAccessRow(row)
    ) {
      return false;
    }

    return row.hasAttendanceFineRecord
      ? canEdit
      : canAdd;
  };

  const canUnlockFineRow = row =>
    Boolean(
      row &&
      !isStudent &&
      row.isLocked &&
      canEdit &&
      canAccessRow(row)
    );

  const canChangeAdminStatusTo = (
    row,
    status
  ) => {
    if (
      !row ||
      isStudent ||
      !row.hasAttendanceFineRecord ||
      !canAccessRow(row)
    ) {
      return false;
    }

    if (status === "approved") {
      return canApprove;
    }

    if (status === "rejected") {
      return canReject;
    }

    return canEdit;
  };

  const fetchDepartments = async collegeId => {

    const q = query(

      collection(db, "departments"),

      where("collegeId", "==", collegeId),

      where("status", "==", "active")

    );

    const snap = await getDocs(q);

    setDepartments(snap.docs.map(d => ({ id: d.id, ...d.data() })));

  };



  const fetchBranches = async departmentId => {

    if (
      !isSuperAdmin &&
      !scopedCollegeId
    ) {
      setBranches([]);
      return;
    }

    const q = query(collection(db, "branches"), where("departmentId", "==", departmentId));

    const snap = await getDocs(q);

    setBranches(snap.docs.map(d => ({ id: d.id, ...d.data() })));

  };



  const fetchSessions = async branchId => {

    if (
      !isSuperAdmin &&
      !scopedCollegeId
    ) {
      setSessions([]);
      return;
    }

    const q = query(collection(db, "sessions"), where("branchId", "==", branchId));

    const snap = await getDocs(q);

    setSessions(snap.docs.map(d => ({ id: d.id, ...d.data() })));

  };



  const handleFilter = (name, value) => {

    if (isStudent) {
      return;
    }

    if (
      name === "collegeId" &&
      !isSuperAdmin
    ) {
      return;
    }

    const updated = { ...filters, [name]: value };



    if (name === "collegeId") {

      updated.departmentId = "";

      updated.branchId = "";

      updated.session = "";

      updated.semesterOrYear = "";

      updated.section = "";



      setDepartments([]);

      setBranches([]);

      setSessions([]);

      setSections([]);

      setAcademicUnits([]);



      if (value) fetchDepartments(value);

    }



    if (name === "departmentId") {

      updated.branchId = "";

      updated.session = "";

      updated.semesterOrYear = "";

      updated.section = "";



      const dept = departments.find(d => d.id === value);

      setAcademicUnits(dept?.schemeValues || []);



      setBranches([]);

      setSessions([]);

      setSections([]);



      if (value) fetchBranches(value);

    }



    if (name === "branchId") {

      updated.session = "";

      updated.semesterOrYear = "";

      updated.section = "";



      setSessions([]);

      setSections([]);



      if (value) fetchSessions(value);

    }



    if (name === "session") {

      updated.semesterOrYear = "";

      updated.section = "";



      const sDoc = sessions.find(s => s.session === value);

      setSections(sDoc?.sections || []);

    }



    if (name === "semesterOrYear") {

      updated.section = "";

    }



    setFilters(updated);

  };



  const fetchRules = async () => {

    if (
      !filters.collegeId ||
      !filters.departmentId ||
      !canAccessCollege(filters.collegeId)
    ) {

      setStartPercentage(0);

      return { rulesData: [], start: 0 };

    }



    const snap = await getDocs(

      query(

        collection(db, "attendance_rules"),

        where("collegeId", "==", filters.collegeId),

        where("departmentId", "==", filters.departmentId)

      )

    );



    if (!snap.empty) {

      const data = snap.docs[0].data();

      setStartPercentage(data.startPercentage || 0);



      return {

        rulesData: data.rules || [],

        start: data.startPercentage || 0

      };

    }



    setStartPercentage(0);

    return { rulesData: [], start: 0 };

  };



  const calculateFine = (percentage, rulesData, start) => {

    const perc = Number(percentage || 0);



    if (perc >= Number(start || 0)) return 0;



    const deficit = Number(start || 0) - perc;



    const matchedRule = rulesData.find(

      r => perc < Number(r.below) && perc >= Number(r.above)

    );



    if (!matchedRule) return 0;



    return Math.round(deficit * Number(matchedRule.amount || 0));

  };



  const getPaymentStatus = (paidAmount, fineAmount) => {

    const paid = Math.max(Number(paidAmount || 0), 0);

    const fine = Math.max(Number(fineAmount || 0), 0);



    if (fine <= 0) return "paid";

    if (paid <= 0) return "pending";

    if (paid >= fine) return "paid";

    return "partial";

  };



  const formatCurrency = value =>

    new Intl.NumberFormat("en-IN", {

      style: "currency",

      currency: "INR",

      maximumFractionDigits: 0

    }).format(Number(value || 0));



  // =============================================================
  // ATTENDANCE FINE SYNC HELPERS
  // Shared studentFee fee-head fields are also used by AddAmount.jsx.
  // =============================================================

  const isAttendanceFineHead = item => {

    const amountType = String(
      item?.amountType || ""
    )
      .trim()
      .toLowerCase();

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


  const isPaidAttendanceFineHead = item => {

    const status = String(
      item?.status || ""
    )
      .trim()
      .toLowerCase();

    const paymentStatus = String(
      item?.paymentStatus || ""
    )
      .trim()
      .toLowerCase();

    return (
      status === "paid" ||
      status === "waived" ||
      paymentStatus === "paid"
    );

  };


  const getStoredAttendanceFinePaidAmount = item => {

    if (!item) return 0;

    const assessed = Math.max(
      Number(
        item?.assessedFine ??
        item?.amount ??
        0
      ) || 0,
      0
    );

    // IMPORTANT SYNC RULE:
    // If the shared fee record says Attendance Fine is PAID/WAIVED,
    // it is fully cleared even when an older partial payAmount is still
    // present in Firestore (for example assessed 3750, old payAmount 1000).
    // In that case StudentAttendance must show Pay Amount = assessed fine
    // and Balance Left / Current Auto Fine = 0.
    if (isPaidAttendanceFineHead(item)) {
      return assessed;
    }

    const explicitRaw =
      item?.payAmount ??
      item?.paidAmount ??
      item?.amountPaid;

    const hasExplicit =
      explicitRaw !== undefined &&
      explicitRaw !== null &&
      String(explicitRaw).trim() !== "";

    let paid = hasExplicit
      ? Number(explicitRaw || 0)
      : 0;

    if (!Number.isFinite(paid)) {
      paid = 0;
    }

    return Math.min(
      Math.max(paid, 0),
      assessed
    );

  };


  const getAccountingPaidForHead = item => {

    if (isAttendanceFineHead(item)) {
      return getStoredAttendanceFinePaidAmount(item);
    }

    const status = String(
      item?.status || ""
    )
      .trim()
      .toLowerCase();

    return (
      status === "paid" ||
      status === "waived"
    )
      ? Math.max(Number(item?.amount || 0), 0)
      : 0;

  };


  const getAccountingPendingForHead = item => {

    if (isAttendanceFineHead(item)) {

      const assessed = Math.max(
        Number(
          item?.assessedFine ??
          item?.amount ??
          0
        ) || 0,
        0
      );

      return Math.max(
        assessed -
          getStoredAttendanceFinePaidAmount(item),
        0
      );

    }

    const status = String(
      item?.status || ""
    )
      .trim()
      .toLowerCase();

    return (
      status === "paid" ||
      status === "waived"
    )
      ? 0
      : Math.max(Number(item?.amount || 0), 0);

  };


  const calculateCourseFeeOnly = (
    feeHeads,
    existingFee = {}
  ) => {

    const feeHeadTotal = (feeHeads || [])
      .filter(
        item =>
          String(item?.amountType || "")
            .trim()
            .toLowerCase() === "fee"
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

    if (feeHeadTotal > 0) {
      return feeHeadTotal;
    }

    return Math.max(
      Number(
        existingFee?.courseFee ??
        existingFee?.totalFee ??
        0
      ) || 0,
      0
    );

  };


  /* =============================================================
     STUDENT FEE DOCUMENT RESOLVER

     AddAmount / StudentPayment support both:
       studentFee/{studentId}
     and legacy auto-ID studentFee documents.

     StudentAttendance must resolve the SAME document, otherwise a
     payment made from StudentPayment could be invisible here.
  ============================================================= */

  const resolveStudentFeeDocument = async student => {

    const candidateIds = [
      student?.id,
      student?.uid,
      student?.firebaseUid
    ]
      .filter(Boolean)
      .map(String);


    /* Preferred modern structure: studentFee/{studentId} */
    for (const candidateId of candidateIds) {

      try {

        const directRef = doc(
          db,
          "studentFee",
          candidateId
        );

        const directSnap =
          await getDoc(directRef);

        if (directSnap.exists()) {
          return {
            ref: directRef,
            id: directSnap.id,
            data: directSnap.data(),
            exists: true
          };
        }

      } catch (error) {

        console.warn(
          "Direct studentFee lookup failed:",
          error
        );

      }

    }


    /* Legacy structure: auto-ID document with studentId / uid field */
    for (const field of ["studentId", "uid"]) {

      for (const candidateId of candidateIds) {

        try {

          const snap = await getDocs(
            query(
              collection(db, "studentFee"),
              where(
                field,
                "==",
                candidateId
              )
            )
          );

          if (!snap.empty) {

            const matchedDoc =
              snap.docs[0];

            return {
              ref: doc(
                db,
                "studentFee",
                matchedDoc.id
              ),
              id: matchedDoc.id,
              data: matchedDoc.data(),
              exists: true
            };

          }

        } catch (error) {

          console.warn(
            `Legacy studentFee lookup failed for ${field}:`,
            error
          );

        }

      }

    }


    const fallbackId = String(
      student?.id ||
      student?.uid ||
      ""
    );

    return {
      ref: doc(
        db,
        "studentFee",
        fallbackId
      ),
      id: fallbackId,
      data: null,
      exists: false
    };

  };


  // IMPORTANT:

  // The signature represents the assessed fine only.

  // Payment/admin verification is intentionally NOT part of the lock signature.

  const makeFineSignature = row => {

    return [

      filters.session,

      filters.semesterOrYear,

      filters.section || "ALL",

      row.student?.id || "",

      row.totalClasses,

      row.totalPresent,

      row.absent,

      row.percentage,

      row.autoFine,

      row.payAmount

    ].join("_");

  };



  const fetchStudentsAndAttendance = async () => {

    if (
      !canView ||
      !currentUser ||
      !userProfile
    ) {
      setAttendanceRows([]);
      return;
    }

    if (
      !filters.collegeId ||
      !canAccessCollege(filters.collegeId)
    ) {
      setAttendanceRows([]);
      return;
    }

    if (

      !filters.collegeId ||

      !filters.departmentId ||

      !filters.branchId ||

      !filters.session ||

      !filters.semesterOrYear

    ) {

      setAttendanceRows([]);

      return;

    }



    setLoading(true);



    try {

      const { rulesData, start } = await fetchRules();



      let q = query(

        collection(db, "users"),

        where("role", "==", "student"),

        where("collegeId", "==", filters.collegeId),

        where("departmentId", "==", filters.departmentId),

        where("branchId", "==", filters.branchId),

        where("session", "==", filters.session),

        where("semesterOrYear", "==", filters.semesterOrYear),

        where("status", "==", "active")

      );



      if (filters.section) {

        q = query(q, where("section", "==", filters.section));

      }



      const snap = await getDocs(q);

      let studentList = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      if (isStudent) {
        studentList = studentList.filter(
          student => isCurrentStudent(student)
        );
      }



      const rows = await Promise.all(

        studentList.map(async student => {

          const attendanceDocId = student.rollNumber || student.registrationCode || student.id;

          const attendanceSnap = await getDoc(doc(db, "attendance", attendanceDocId));



          let totalClasses = 0;

          let totalPresent = 0;

          let notes = "";

          let attendanceFineHistory = [];

          let attendanceFineLocked = false;

          let lastFineSignature = "";



          if (attendanceSnap.exists()) {

            const data = attendanceSnap.data();

            notes = data.notes || "";

            attendanceFineHistory = data.attendanceFineHistory || [];

            attendanceFineLocked = data.attendanceFineLocked || false;

            lastFineSignature = data.attendanceFineSignature || "";



            const sessionData = data.sessions?.[filters.session];



            if (sessionData) {

              Object.values(sessionData.subjects || {}).forEach(sub => {

                totalClasses += Number(sub.totalClasses || 0);

                totalPresent += Number(sub.present || 0);

              });

            }

          }



          const absent = Math.max(totalClasses - totalPresent, 0);

          const percentage =

            totalClasses === 0

              ? 0

              : Number(((totalPresent / totalClasses) * 100).toFixed(2));



          const autoFine = calculateFine(percentage, rulesData, start);



          const feeInfo =
            await resolveStudentFeeDocument(
              student
            );

          const feeData =
            feeInfo.exists
              ? feeInfo.data
              : null;



          const attendanceFineHead =
            feeData?.feeHeads?.find(
              f =>
                String(f.title || "")
                  .trim()
                  .toLowerCase() ===
                "attendance fine"
            ) ||
            feeData?.feeHeads?.find(
              isAttendanceFineHead
            );



          // Fine model:

          // autoFine = ORIGINAL/ASSESSED attendance fine calculated by rules.

          // payAmount = total amount already received against the assessed fine.

          // balanceAmount = assessed fine - paid amount.

          // currentAutoFine = the CURRENT payable fine shown in the Auto Fine column.

          // This keeps accounting totals correct while allowing the UI to reduce

          // Auto Fine immediately after a payment. Older paidAmount/amountPaid

          // fields remain compatible.

          const storedPaidAmount =
            getStoredAttendanceFinePaidAmount(
              attendanceFineHead
            );

          // Never let an old payment exceed the fine currently assessed
          // by the attendance rules. If attendance later creates a larger
          // fine, only the extra balance becomes payable.
          const payAmount = Math.min(
            Math.max(storedPaidAmount, 0),
            Math.max(autoFine, 0)
          );

          const balanceAmount = Math.max(
            autoFine - payAmount,
            0
          );

          // Current Auto Fine is the unpaid portion.

          // Example: assessed ₹3,750 - paid ₹1,000 = current auto fine ₹2,750.

          const currentAutoFine = balanceAmount;

          const paymentStatus = getPaymentStatus(payAmount, autoFine);



          const effectiveLocked =

            attendanceFineLocked === true ||

            attendanceFineHead?.locked === true;



          const row = {

            student,

            attendanceDocId,

            totalClasses,

            totalPresent,

            absent,

            percentage,

            // Keep autoFine as the original assessed amount for persistence/calculation.

            autoFine,

            currentAutoFine,

            payAmount,

            originalPayAmount: payAmount,

            balanceAmount,

            paymentStatus,

            adminStatus: attendanceFineHead?.adminStatus || "not_verified",

            notes,

            feeStatus: feeData?.status || "",

            lastUpdatedAt:

              attendanceFineHead?.paymentUpdatedAt ||

              attendanceFineHead?.updatedAt ||

              attendanceFineHistory?.[attendanceFineHistory.length - 1]?.updatedAt ||

              "",

            attendanceFineHistory,

            attendanceFineLocked: effectiveLocked,

            lastFineSignature,

            hasAttendanceFineRecord: Boolean(attendanceFineHead),

          };



          const currentSignature = makeFineSignature(row);



          return {

            ...row,

            currentSignature,

            isLocked: effectiveLocked

          };

        })

      );



      setAttendanceRows(rows);

    } catch (err) {

      alert(err.message);

    } finally {

      setLoading(false);

    }

  };



  const updateRowField = (studentId, field, value) => {

    const currentRow = attendanceRows.find(
      row => row.student.id === studentId
    );

    if (!canSaveFineRow(currentRow)) {
      return;
    }

    setAttendanceRows(prev =>

      prev.map(row => {

        if (row.student.id !== studentId) return row;



        const updated = { ...row, [field]: value };



        if (field === "payAmount") {

          const fine = Math.max(Number(updated.autoFine || 0), 0);

          let pay = Math.max(Number(value || 0), 0);



          // Do not allow payment greater than calculated attendance fine.

          if (pay > fine) pay = fine;



          updated.payAmount = pay;

          updated.balanceAmount = Math.max(fine - pay, 0);

          // Keep Auto Fine display synchronized with Balance Left while typing.

          updated.currentAutoFine = updated.balanceAmount;

          updated.paymentStatus = getPaymentStatus(pay, fine);



          if (updated.paymentStatus !== "paid") {

            updated.adminStatus = "not_verified";

          }

        }



        const currentSignature = makeFineSignature(updated);



        return {

          ...updated,

          currentSignature,

          // Lock/unlock is controlled only by the persisted lock flag.

          isLocked: updated.attendanceFineLocked === true

        };

      })

    );

  };



  const calculateStudentFeeTotals = (
    feeHeads,
    existingFee = {}
  ) => {

    const grossAmount = (feeHeads || []).reduce(
      (sum, item) =>
        sum +
        Math.max(
          Number(item?.amount || 0),
          0
        ),
      0
    );

    const paidAmount = (feeHeads || []).reduce(
      (sum, item) =>
        sum +
        getAccountingPaidForHead(item),
      0
    );

    const dueFee = (feeHeads || []).reduce(
      (sum, item) =>
        sum +
        getAccountingPendingForHead(item),
      0
    );

    const courseFee = calculateCourseFeeOnly(
      feeHeads,
      existingFee
    );

    const overallStatus =
      dueFee <= 0
        ? "all_clear"
        : paidAmount > 0
          ? "partial"
          : "pending";

    return {
      courseFee,
      grossAmount,
      paidAmount,
      dueFee,
      overallStatus,
      status:
        overallStatus === "all_clear"
          ? "All Clear - No Pending Dues"
          : overallStatus === "partial"
            ? "Partial"
            : "Pending"
    };

  };



  const updateAttendanceFineInStudentFee = async (row, mode = "single") => {

    if (!canAccessRow(row)) {
      throw new Error(
        "You cannot update another college/student record."
      );
    }

    if (!canSaveFineRow(row)) {
      throw new Error(
        row?.hasAttendanceFineRecord
          ? "Edit permission is required to update this attendance fine."
          : "Add permission is required to create this attendance fine."
      );
    }

    if (row.isLocked) {

      throw new Error(`${row.student.name} is locked. Unlock the record before editing.`);

    }



    const student = row.student;

    const fineAmount = Math.max(Number(row.autoFine || 0), 0);

    const payAmount = Math.max(Number(row.payAmount || 0), 0);



    if (payAmount > fineAmount) {

      throw new Error(

        `Pay Amount cannot be greater than Auto Fine (${formatCurrency(fineAmount)}).`

      );

    }



    const balanceAmount = Math.max(fineAmount - payAmount, 0);

    const paymentStatus = getPaymentStatus(payAmount, fineAmount);

    const currentSignature = makeFineSignature({ ...row, payAmount });



    const feeInfo =
      await resolveStudentFeeDocument(
        student
      );

    const feeRef =
      feeInfo.ref;



    let existingFee =
      feeInfo.exists
        ? feeInfo.data
        : {};

    let feeHeads = [
      ...(existingFee.feeHeads || [])
    ];



    let index = feeHeads.findIndex(

      f =>
        String(f.title || "")
          .trim()
          .toLowerCase() ===
        "attendance fine"

    );

    if (index < 0) {
      index = feeHeads.findIndex(
        isAttendanceFineHead
      );
    }



    const previousFine = index >= 0 ? feeHeads[index] : null;

    const previousPayAmount =
      getStoredAttendanceFinePaidAmount(
        previousFine
      );



    const nowIso = new Date().toISOString();

    const adminStatus =

      paymentStatus === "paid"

        ? row.adminStatus || "not_verified"

        : "not_verified";



    const historyEntry = {

      type: "fine_payment_update",

      fineAmount,

      previousPayAmount,

      payAmount,

      balanceAmount,

      autoCalculatedFine: fineAmount,

      attendancePercentage: Number(row.percentage || 0),

      totalClasses: Number(row.totalClasses || 0),

      present: Number(row.totalPresent || 0),

      absent: Number(row.absent || 0),

      paymentStatus,

      adminStatus,

      notes: row.notes || "",

      updateMode: mode,

      signature: currentSignature,

      updatedAt: nowIso

    };



    const attendanceFineObj = {

      ...(previousFine || {}),

      amountType: "attendance_fine",

      title: "Attendance Fine",

      amount: fineAmount,

      assessedFine: fineAmount,

      payAmount,

      paidAmount: payAmount,

      amountPaid: payAmount,

      balanceAmount,

      status: paymentStatus,

      paymentStatus,

      adminStatus,

      remarks: `Attendance ${row.percentage}% | Auto fine ${formatCurrency(fineAmount)}`,

      updatedFrom: "StudentAttendance",

      updatedAt: nowIso,

      locked: true,

      signature: currentSignature,

      history: [

        ...(previousFine?.history || []),

        historyEntry

      ]

    };



    if (index >= 0) {

      feeHeads[index] = attendanceFineObj;

    } else {

      feeHeads.push(attendanceFineObj);

    }



    // Recalculate the full shared fee summary from feeHeads.
    // This keeps AddAmount.jsx and StudentAttendance.jsx on the same
    // accounting model and avoids double-counting an attendance payment.
    const totals = calculateStudentFeeTotals(
      feeHeads,
      existingFee
    );



    await setDoc(

      feeRef,

      {

        ...existingFee,

        studentId: student.id,

        uid: student.uid || student.id,

        registrationCode: student.registrationCode || "",

        rollNumber: student.rollNumber || "",

        studentName: student.name || "",

        email: student.email || "",

        collegeId: student.collegeId || "",

        collegeName: student.collegeName || "",

        departmentId: student.departmentId || "",

        departmentName: student.departmentName || "",

        branchId: student.branchId || "",

        branchName: student.branchName || "",

        session: student.session || "",

        academicMode: student.academicMode || "",

        semesterOrYear: student.semesterOrYear || "",

        section: student.section || "",

        feeHeads,

        // totalFee/courseFee remain COURSE FEE ONLY so AddAmount.jsx
        // does not mistake fines/facilities for tuition/course fee.
        totalFee: totals.courseFee,

        courseFee: totals.courseFee,

        grossAmount: totals.grossAmount,

        paidAmount: totals.paidAmount,

        dueFee: totals.dueFee,

        attendanceFine: balanceAmount,

        overallStatus: totals.overallStatus,

        status: totals.status,

        updatedAt: serverTimestamp()

      },

      { merge: true }

    );



    const attendanceRef = doc(db, "attendance", row.attendanceDocId);

    const attendanceSnap = await getDoc(attendanceRef);

    const oldAttendance = attendanceSnap.exists() ? attendanceSnap.data() : {};



    const attendanceHistory = [

      ...(oldAttendance.attendanceFineHistory || []),

      {

        ...historyEntry,

        amount: fineAmount,

        percentage: Number(row.percentage || 0)

      }

    ];



    await setDoc(

      attendanceRef,

      {

        notes: row.notes || "",

        attendanceFine: fineAmount,

        attendanceFinePayAmount: payAmount,

        attendanceFinePaidAmount: payAmount,

        attendanceFineBalanceAmount: balanceAmount,

        attendanceFinePaymentStatus: paymentStatus,

        attendanceFineAdminStatus: adminStatus,

        attendanceFineLastUpdatedAt: nowIso,

        attendanceFineHistory: attendanceHistory,

        attendanceFineSignature: currentSignature,

        attendanceFineLocked: true,

        updatedAt: serverTimestamp()

      },

      { merge: true }

    );

  };



  const handleUpdateSingleFine = async row => {

    if (savingFineId) return;

    if (!canSaveFineRow(row)) {
      alert(
        row?.hasAttendanceFineRecord
          ? "You do not have Edit permission for this record."
          : "You do not have Add permission for this record."
      );
      return;
    }



    try {

      setSavingFineId(row.student.id);

      await updateAttendanceFineInStudentFee(row, "single");

      alert("Pay Amount saved and record locked successfully ");

      await fetchStudentsAndAttendance();

    } catch (err) {

      alert(err.message);

    } finally {

      setSavingFineId("");

    }

  };





  const handleBulkUpdateAllFines = async () => {

    if (isStudent) {
      alert("Student login cannot update attendance fines.");
      return;
    }

    const unlockedRows = filteredRows.filter(
      row => canSaveFineRow(row)
    );



    if (!unlockedRows.length) {

      alert("No unlocked records found to update.");

      return;

    }



    if (

      !window.confirm(

        `Only unlocked students will be updated. Continue for ${unlockedRows.length} students?`

      )

    ) {

      return;

    }



    try {

      setBulkLoading(true);



      let updatedCount = 0;

      let skippedCount = 0;



      for (const row of unlockedRows) {

        try {

          await updateAttendanceFineInStudentFee(row, "bulk");

          updatedCount++;

        } catch {

          skippedCount++;

        }

      }



      alert(`Bulk update completed  Updated: ${updatedCount}, Skipped: ${skippedCount}`);

      fetchStudentsAndAttendance();

    } catch (err) {

      alert(err.message);

    } finally {

      setBulkLoading(false);

    }

  };





  const handleAdminStatusChange = async (row, newStatus) => {

    if (!row || !row.student?.id) return;

    if (
      !canChangeAdminStatusTo(
        row,
        newStatus
      )
    ) {
      alert(
        newStatus === "approved"
          ? "Approve permission is required."
          : newStatus === "rejected"
            ? "Reject permission is required."
            : "Edit permission is required."
      );
      return;
    }



    const previousStatus = row.adminStatus || "not_verified";



    if (newStatus === previousStatus || savingAdminId === row.student.id) {

      return;

    }



    if (!row.hasAttendanceFineRecord) {

      alert(

        "Please save and lock the Pay Amount first. After that, Admin Status can be updated independently."

      );

      return;

    }



    // Optimistic update: immediately reflect selection in the table.

    setAttendanceRows(prev =>

      prev.map(item =>

        item.student.id === row.student.id

          ? { ...item, adminStatus: newStatus }

          : item

      )

    );



    try {

      setSavingAdminId(row.student.id);



      const nowIso = new Date().toISOString();



      const feeInfo =
        await resolveStudentFeeDocument(
          row.student
        );

      const feeRef =
        feeInfo.ref;

      const attendanceRef = doc(db, "attendance", row.attendanceDocId);



      const [feeSnap, attendanceSnap] = await Promise.all([

        getDoc(feeRef),

        getDoc(attendanceRef)

      ]);



      if (!feeSnap.exists()) {

        throw new Error(

          "Student fee record not found. Please save the Pay Amount first."

        );

      }



      const feeData = feeSnap.data();

      const feeHeads = [...(feeData.feeHeads || [])];



      const fineIndex = feeHeads.findIndex(

        f => String(f.title || "").toLowerCase() === "attendance fine"

      );



      if (fineIndex < 0) {

        throw new Error(

          "Attendance Fine record not found. Please save the Pay Amount first."

        );

      }



      const currentFineHead = feeHeads[fineIndex] || {};



      const storedPreviousStatus =

        currentFineHead.adminStatus ||

        previousStatus ||

        "not_verified";



      const adminHistoryEntry = {

        type: "admin_status_update",



        fineAmount: Number(

          currentFineHead.assessedFine ??

          currentFineHead.amount ??

          row.autoFine ??

          0

        ),



        payAmount: Number(

          currentFineHead.payAmount ??

          currentFineHead.paidAmount ??

          row.payAmount ??

          0

        ),



        balanceAmount: Number(

          currentFineHead.balanceAmount ??

          row.balanceAmount ??

          0

        ),



        paymentStatus:

          currentFineHead.paymentStatus ||

          currentFineHead.status ||

          row.paymentStatus ||

          "pending",



        previousAdminStatus: storedPreviousStatus,

        newAdminStatus: newStatus,

        adminStatus: newStatus,



        attendancePercentage: Number(row.percentage || 0),

        totalClasses: Number(row.totalClasses || 0),

        present: Number(row.totalPresent || 0),

        absent: Number(row.absent || 0),



        notes: row.notes || "",

        updateMode: "admin_status",

        updatedAt: nowIso

      };



      // Update Attendance Fine head, but DO NOT modify its lock.

      feeHeads[fineIndex] = {

        ...currentFineHead,

        adminStatus: newStatus,

        adminUpdatedAt: nowIso,

        updatedAt: nowIso,

        history: [

          ...(currentFineHead.history || []),

          adminHistoryEntry

        ]

      };



      const oldAttendance = attendanceSnap.exists()

        ? attendanceSnap.data()

        : {};



      const attendanceHistory = [

        ...(oldAttendance.attendanceFineHistory || []),

        {

          ...adminHistoryEntry,

          percentage: Number(row.percentage || 0)

        }

      ];



      /*

        Admin Status and Fine Lock are intentionally separate.



        Fine Lock:

          - protects Pay Amount from accidental editing.



        Admin Status:

          - can still be changed while the fine is locked.

          - saves immediately when the dropdown changes.

      */

      const batch = writeBatch(db);



      batch.set(

        feeRef,

        {

          feeHeads,

          updatedAt: serverTimestamp()

        },

        { merge: true }

      );



      batch.set(

        attendanceRef,

        {

          attendanceFineAdminStatus: newStatus,

          attendanceFineLastUpdatedAt: nowIso,

          attendanceFineHistory: attendanceHistory,

          updatedAt: serverTimestamp()

        },

        { merge: true }

      );



      await batch.commit();



      // Keep UI in sync without forcing the whole table to reload.

      setAttendanceRows(prev =>

        prev.map(item =>

          item.student.id === row.student.id

            ? {

              ...item,

              adminStatus: newStatus,

              lastUpdatedAt: nowIso,

              attendanceFineHistory: attendanceHistory

            }

            : item

        )

      );



    } catch (err) {



      // Restore the previous status if Firestore update fails.

      setAttendanceRows(prev =>

        prev.map(item =>

          item.student.id === row.student.id

            ? { ...item, adminStatus: previousStatus }

            : item

        )

      );



      alert(err.message);



    } finally {

      setSavingAdminId("");

    }

  };





  const handleUnlockStudent = async row => {

    if (!canUnlockFineRow(row)) {
      alert(
        "Edit permission is required to unlock this attendance fine."
      );
      return;
    }

    if (!window.confirm(`Unlock attendance fine for ${row.student.name}?`)) return;



    try {

      setUnlockingId(row.student.id);

      const nowIso = new Date().toISOString();

      const attendanceRef = doc(db, "attendance", row.attendanceDocId);



      // Clear BOTH the lock flag and signature. Previously the signature

      // remained equal to the current row and immediately made it look locked again.

      await setDoc(

        attendanceRef,

        {

          attendanceFineLocked: false,

          attendanceFineSignature: "",

          unlockedAt: nowIso,

          updatedAt: serverTimestamp()

        },

        { merge: true }

      );



      const feeInfo =
        await resolveStudentFeeDocument(
          row.student
        );

      const feeRef =
        feeInfo.ref;

      const feeSnap = await getDoc(feeRef);



      if (feeSnap.exists()) {

        const feeData = feeSnap.data();



        const feeHeads = (feeData.feeHeads || []).map(f => {

          if (isAttendanceFineHead(f)) {

            return {

              ...f,

              locked: false,

              signature: "",

              unlockedAt: nowIso

            };

          }

          return f;

        });



        await setDoc(

          feeRef,

          {

            feeHeads,

            updatedAt: serverTimestamp()

          },

          { merge: true }

        );

      }



      // Immediate local state change makes the UI responsive;

      // the refresh below then confirms persisted Firestore state.

      setAttendanceRows(prev =>

        prev.map(item =>

          item.student.id === row.student.id

            ? {

              ...item,

              attendanceFineLocked: false,

              lastFineSignature: "",

              isLocked: false

            }

            : item

        )

      );



      alert("Fine unlocked successfully. You can edit and save it again ");

      await fetchStudentsAndAttendance();

    } catch (err) {

      alert(err.message);

    } finally {

      setUnlockingId("");

    }

  };



  const filteredRows = useMemo(() => {

    const text = search.toLowerCase().trim();

    const studentText = studentSearch.toLowerCase().trim();



    return attendanceRows.filter(row => {

      if (lockFilter === "locked" && !row.isLocked) return false;

      if (lockFilter === "unlocked" && row.isLocked) return false;



      const s = row.student;



      const studentMatch = !studentText || [

        s.name,

        s.rollNumber,

        s.registrationCode,

        s.email,

        s.mobile

      ]

        .join(" ")

        .toLowerCase()

        .includes(studentText);



      if (!studentMatch) return false;



      if (!text) return true;



      return [

        s.name,

        s.rollNumber,

        s.registrationCode,

        s.email,

        s.mobile,

        row.percentage,

        row.currentAutoFine,

        row.payAmount,

        row.notes,

        row.paymentStatus,

        row.adminStatus,

        row.feeStatus,

        row.isLocked ? "locked" : "unlocked"

      ]

        .join(" ")

        .toLowerCase()

        .includes(text);

    });

  }, [attendanceRows, search, studentSearch, lockFilter]);



  const summary = useMemo(() => {

    const totalStudents = filteredRows.length;

    const totalClasses = filteredRows.reduce((sum, r) => sum + Number(r.totalClasses || 0), 0);

    const totalPresent = filteredRows.reduce((sum, r) => sum + Number(r.totalPresent || 0), 0);

    const totalFine = filteredRows.reduce((sum, r) => sum + Number(r.autoFine || 0), 0);

    const totalPaidAmount = filteredRows.reduce(

      (sum, r) => sum + Number(r.payAmount || 0),

      0

    );

    const totalOutstanding = filteredRows.reduce(

      (sum, r) => sum + Number(r.balanceAmount || 0),

      0

    );

    const locked = filteredRows.filter(r => r.isLocked).length;

    const unlocked = filteredRows.filter(r => !r.isLocked).length;

    const paid = filteredRows.filter(r => r.paymentStatus === "paid").length;



    const avgAttendance =

      totalClasses === 0 ? 0 : ((totalPresent / totalClasses) * 100).toFixed(2);



    const defaulters = filteredRows.filter(

      r => Number(r.percentage || 0) < Number(startPercentage || 0)

    ).length;



    return {

      totalStudents,

      totalClasses,

      totalPresent,

      avgAttendance,

      totalFine,

      totalPaidAmount,

      totalOutstanding,

      defaulters,

      locked,

      unlocked,

      paid

    };

  }, [filteredRows, startPercentage]);



  const getExportRows = () => {

    return filteredRows.map(row => ({

      rollNumber: row.student.rollNumber || "",

      registrationCode: row.student.registrationCode || "",

      name: row.student.name || "",

      collegeName: row.student.collegeName || "",

      departmentName: row.student.departmentName || "",

      branchName: row.student.branchName || "",

      session: row.student.session || "",

      semesterOrYear: `${row.student.academicMode || ""} - ${row.student.semesterOrYear || ""}`,

      section: row.student.section || "",

      totalClasses: row.totalClasses,

      present: row.totalPresent,

      absent: row.absent,

      attendancePercentage: row.percentage,

      assessedFine: row.autoFine,

      autoFine: row.currentAutoFine ?? row.balanceAmount ?? row.autoFine,

      payAmount: row.payAmount,

      balanceAmount: row.balanceAmount,

      paymentStatus: row.paymentStatus,

      adminStatus: row.adminStatus,

      lockStatus: row.isLocked ? "Locked" : "Unlocked",

      notes: row.notes,

      lastUpdatedAt: row.lastUpdatedAt

        ? new Date(row.lastUpdatedAt).toLocaleString()

        : ""

    }));

  };



  const exportToExcel = () => {

    if (!canExport) {
      alert("You do not have Export permission.");
      return;
    }

    const rows = getExportRows();



    let table = "<table><thead><tr>";



    exportColumns.forEach(col => {

      const label = exportableColumns.find(c => c.key === col)?.label || col;

      table += `<th>${label}</th>`;

    });



    table += "</tr></thead><tbody>";



    rows.forEach(row => {

      table += "<tr>";

      exportColumns.forEach(col => {

        table += `<td>${row[col] ?? ""}</td>`;

      });

      table += "</tr>";

    });



    table += "</tbody></table>";



    const blob = new Blob([table], {

      type: "application/vnd.ms-excel"

    });



    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;

    a.download = "student_attendance_fine_report.xls";

    a.click();

    URL.revokeObjectURL(url);

  };



  const exportToPDF = () => {

    if (!(canPrint || canDownload)) {
      alert(
        "You do not have Print/Download permission."
      );
      return;
    }

    const rows = getExportRows();



    let html = `

      <html>

      <head>

        <title>Student Attendance Fine Report</title>

        <style>

          body { font-family: Arial, sans-serif; }

          table { width: 100%; border-collapse: collapse; font-size: 10px; }

          th, td { border: 1px solid #333; padding: 5px; text-align: left; }

          th { background: #f1f1f1; }

          h3 { text-align: center; }

        </style>

      </head>

      <body>

        <h3>Student Attendance Fine Report</h3>

        <table>

          <thead>

            <tr>

    `;



    exportColumns.forEach(col => {

      const label = exportableColumns.find(c => c.key === col)?.label || col;

      html += `<th>${label}</th>`;

    });



    html += `</tr></thead><tbody>`;



    rows.forEach(row => {

      html += "<tr>";

      exportColumns.forEach(col => {

        html += `<td>${row[col] ?? ""}</td>`;

      });

      html += "</tr>";

    });



    html += `

          </tbody>

        </table>

      </body>

      </html>

    `;



    const printWindow = window.open("", "_blank");

    printWindow.document.write(html);

    printWindow.document.close();

    printWindow.print();

  };







  if (permissionLoading || !authReady) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Student Hub
            </li>
            <li className="breadcrumb-item active">
              Student Attendance
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading permissions and login scope...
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
              Student Hub
            </li>
            <li className="breadcrumb-item active">
              Student Attendance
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

    <div className="container-fluid attendance-admin-page">

      <style>{`

        .attendance-admin-page {

          --att-border: #e8edf4;

          --att-text: #1f2937;

          --att-muted: #6b7280;

        }



        /* User preference: completely square ERP design, no rounded corners. */

        .attendance-admin-page * {

          border-radius: 0 !important;

        }



        .attendance-admin-page .card {

          border: 1px solid var(--att-border);

          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);

          border-radius: 0;

          overflow: hidden;

        }



        .attendance-admin-page .card-header {

          background: #ffffff;

          border-bottom: 1px solid var(--att-border);

          padding: 16px 18px;

        }



        .attendance-admin-page .card-title {

          font-size: 15px;

          font-weight: 700;

          color: var(--att-text);

        }



        .attendance-admin-page .card-title u {

          text-decoration: none;

        }



        .attendance-admin-page .form-control,

        .attendance-admin-page .form-select {

          border-color: #dce3ec;

          border-radius: 0;

        }



        .attendance-admin-page .form-control:focus,

        .attendance-admin-page .form-select:focus {

          border-color: #86a8ff;

          box-shadow: 0 0 0 0.18rem rgba(35, 112, 242, 0.12);

        }



        .attendance-stat {

          min-height: 86px;

          padding: 14px 16px;

          border-radius: 0;

          border: 1px solid var(--att-border);

          background: #fff;

          display: flex;

          flex-direction: column;

          justify-content: center;

        }



        .attendance-stat span {

          font-size: 12px;

          color: var(--att-muted);

          font-weight: 600;

          margin-bottom: 5px;

        }



        .attendance-stat strong {

          font-size: 20px;

          color: var(--att-text);

          line-height: 1.1;

        }



        .stat-blue { border-left: 4px solid #2370f2; }

        .stat-teal { border-left: 4px solid #0f9f8f; }

        .stat-red { border-left: 4px solid #dc3545; }

        .stat-green { border-left: 4px solid #198754; }

        .stat-orange { border-left: 4px solid #f59e0b; }

        .stat-slate { border-left: 4px solid #64748b; }



        .attendance-table-wrap {

          border: 1px solid var(--att-border);

          border-radius: 0;

        }



        .attendance-table {

          margin-bottom: 0;

          font-size: 13px;

          white-space: nowrap;

          min-width: 1500px;

        }



        .attendance-table thead th {

          position: sticky;

          top: 0;

          z-index: 2;

          background: #f8fafc;

          color: #475569;

          border-bottom: 1px solid #dfe6ee;

          padding: 11px 10px;

          font-size: 12px;

          font-weight: 700;

          vertical-align: middle;

        }



        .attendance-table tbody td {

          padding: 11px 10px;

          border-color: #eef2f6;

          vertical-align: middle;

        }



        .attendance-table tbody tr:hover {

          background: #fbfdff;

        }



        .student-cell-name {

          font-weight: 700;

          color: #1f2937;

          margin-bottom: 3px;

        }



        .student-cell-meta {

          font-size: 11px;

          color: #7b8794;

          line-height: 1.45;

        }



        .attendance-percent {

          font-size: 16px;

          font-weight: 800;

          color: #1f2937;

        }



        .attendance-admin-page .btn {

          border-radius: 0;

          font-weight: 600;

        }

        .attendance-mobile-modal {
          position: fixed;
          inset: 0;
          padding: 10px;
          overflow: hidden;
        }

        .attendance-mobile-modal .modal-dialog {
          height: calc(100dvh - 20px);
          max-height: calc(100dvh - 20px);
          margin: 0 auto;
          display: flex;
          align-items: stretch;
        }

        .attendance-mobile-modal .modal-content {
          height: 100%;
          max-height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .attendance-mobile-modal .modal-header,
        .attendance-mobile-modal .modal-footer {
          flex: 0 0 auto;
        }

        .attendance-mobile-modal .modal-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto !important;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          max-height: none !important;
        }

        .attendance-mobile-modal .modal-footer {
          background: #fff;
          flex-wrap: wrap;
          padding-bottom: max(.75rem, env(safe-area-inset-bottom));
        }

        @media (max-width: 767px) {

          .attendance-stat {

            min-height: 74px;

          }

        }

      `}</style>

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">Student Hub</li>

          <li className="breadcrumb-item active">Student Attendance</li>

        </ol>

      </div>



      <div className="content-wrapper">

        <div className="row gutters">



          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

            {scopeError && (
              <div className="alert alert-danger py-2">
                {scopeError}
              </div>
            )}

            <div className="alert alert-light border py-2">
              <strong>Active Role:</strong>{" "}
              {activeRole || "-"}
              {!isSuperAdmin && (
                <>
                  {" "}• College access is locked to the logged-in ERP profile.
                </>
              )}
              {isStudent && (
                <>
                  {" "}• Showing only your own attendance/fine record.
                </>
              )}
            </div>

            <div className="card mb-3">

              <div className="card-header">

                <div className="card-title">

                  <u>Attendance Search & Filter Panel</u>

                </div>

              </div>



              <div className="card-body">

                <div className="row">

                  <div className="col-md-3 mb-2">

                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        value={filters.collegeId}
                        onChange={e =>
                          handleFilter(
                            "collegeId",
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          Select College
                        </option>

                        {colleges.map(c => (
                          <option
                            key={c.id}
                            value={c.id}
                          >
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          colleges.find(
                            c =>
                              c.id ===
                              filters.collegeId
                          )?.name ||
                          userProfile?.collegeName ||
                          "-"
                        }
                        readOnly
                      />
                    )}

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={filters.departmentId}

                      onChange={e => handleFilter("departmentId", e.target.value)}

                      disabled={isStudent || !filters.collegeId}

                    >

                      <option value="">Select Department</option>

                      {departments.map(d => (

                        <option key={d.id} value={d.id}>{d.name}</option>

                      ))}

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={filters.branchId}

                      onChange={e => handleFilter("branchId", e.target.value)}

                      disabled={isStudent || !filters.departmentId}

                    >

                      <option value="">Select Branch</option>

                      {branches.map(b => (

                        <option key={b.id} value={b.id}>{b.name}</option>

                      ))}

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={filters.session}

                      onChange={e => handleFilter("session", e.target.value)}

                      disabled={isStudent || !filters.branchId}

                    >

                      <option value="">Select Session</option>

                      {sessions.map(s => (

                        <option key={s.id} value={s.session}>{s.session}</option>

                      ))}

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={filters.semesterOrYear}

                      onChange={e => handleFilter("semesterOrYear", e.target.value)}

                      disabled={isStudent || !filters.session}

                    >

                      <option value="">Select Semester / Year</option>

                      {academicUnits.map((s, i) => (

                        <option key={i} value={s}>{s}</option>

                      ))}

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={filters.section}

                      onChange={e => handleFilter("section", e.target.value)}

                      disabled={isStudent || !filters.semesterOrYear}

                    >

                      <option value="">All Sections</option>

                      {sections.map((s, i) => (

                        <option key={i} value={s}>{s}</option>

                      ))}

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <select

                      className="form-control"

                      value={lockFilter}

                      onChange={e => setLockFilter(e.target.value)}

                    >

                      <option value="all">Show All Students</option>

                      <option value="unlocked">Show Only Unlocked</option>

                      <option value="locked">Show Only Locked</option>

                    </select>

                  </div>



                  <div className="col-md-3 mb-2">

                    <input

                      type="text"

                      className="form-control"

                      placeholder="Search..."

                      value={search}

                      onChange={e => setSearch(e.target.value)}

                    />

                  </div>

                </div>



                <div className="row mt-3">

                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-blue">

                      <span>Students</span>

                      <strong>{summary.totalStudents}</strong>

                    </div>

                  </div>



                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-teal">

                      <span>Avg Attendance</span>

                      <strong>{summary.avgAttendance}%</strong>

                    </div>

                  </div>



                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-red">

                      <span>Assessed Fine</span>

                      <strong>{formatCurrency(summary.totalFine)}</strong>

                    </div>

                  </div>



                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-green">

                      <span>Pay Amount</span>

                      <strong>{formatCurrency(summary.totalPaidAmount)}</strong>

                    </div>

                  </div>



                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-orange">

                      <span>Balance Left</span>

                      <strong>{formatCurrency(summary.totalOutstanding)}</strong>

                    </div>

                  </div>



                  <div className="col-xl-2 col-md-4 col-sm-6 mb-2">

                    <div className="attendance-stat stat-slate">

                      <span>Locked / Unlocked</span>

                      <strong>{summary.locked} / {summary.unlocked}</strong>

                    </div>

                  </div>

                </div>



                <div className="mt-3 d-flex flex-wrap align-items-center justify-content-between">

                  <div>

                    <b>Fine Start Percentage:</b> {startPercentage}%

                  </div>



                  <div className="d-flex flex-wrap align-items-center">

                    {(canExport ||
                      canPrint ||
                      canDownload) && (
                        <button
                          className="btn btn-success me-2"
                          onClick={() =>
                            setShowExportModal(true)
                          }
                        >
                          Export
                        </button>
                      )}

                    {!isStudent &&
                      (canAdd || canEdit) && (
                        <button
                          className="btn btn-danger"
                          onClick={
                            handleBulkUpdateAllFines
                          }
                          disabled={
                            bulkLoading ||
                            !filteredRows.some(
                              row =>
                                canSaveFineRow(row)
                            )
                          }
                        >
                          {bulkLoading
                            ? "Updating Allowed..."
                            : `Update Auto Fine To Allowed Students (${filteredRows.filter(row => canSaveFineRow(row)).length})`}
                        </button>
                      )}

                  </div>

                </div>



                <div className="col-md-3 mb-2">

                  <input

                    type="text"

                    className="form-control"

                    placeholder="Search Student by Name / Roll No"

                    value={studentSearch}

                    onChange={e => setStudentSearch(e.target.value)}

                  />

                </div>

              </div>

            </div>

          </div>



          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>Attendance Fine Records</u>

                </div>

              </div>



              <div className="card-body">

                {loading && (

                  <div className="alert alert-warning">

                    Loading attendance records...

                  </div>

                )}



                <div className="table-responsive attendance-table-wrap">

                  <table className="table attendance-table align-middle">

                    <thead>

                      <tr>

                        <th>#</th>

                        <th>Status</th>

                        <th>Student</th>

                        <th>Attendance</th>

                        <th>Auto Fine</th>

                        <th>Pay Amount</th>

                        <th>Balance Left</th>

                        <th>Payment</th>

                        <th>Admin Status</th>

                        <th>Admin Notes</th>

                        <th>Last Updated</th>

                        <th>History</th>

                        <th>Action</th>

                      </tr>

                    </thead>



                    <tbody>

                      {filteredRows.length === 0 && (

                        <tr>

                          <td colSpan="13" className="text-center py-5 text-muted">

                            No attendance records found for the selected filters.

                          </td>

                        </tr>

                      )}



                      {filteredRows.map((row, i) => {

                        const paymentBadge =

                          row.paymentStatus === "paid"

                            ? "bg-success"

                            : row.paymentStatus === "partial"

                              ? "bg-warning text-dark"

                              : "bg-secondary";



                        return (

                          <tr key={row.student.id}>

                            <td className="text-muted">{i + 1}</td>



                            <td>

                              {row.isLocked ? (

                                <span className="badge bg-danger">

                                  🔒 Locked

                                </span>

                              ) : (

                                <span className="badge bg-success">

                                  🔓 Unlocked

                                </span>

                              )}

                            </td>



                            <td style={{ minWidth: "190px" }}>

                              <div className="student-cell-name">

                                {row.student.name || "Unnamed Student"}

                              </div>

                              <div className="student-cell-meta">

                                Roll: {row.student.rollNumber || "-"}

                              </div>

                              <div className="student-cell-meta">

                                Reg: {row.student.registrationCode || "-"}

                              </div>

                            </td>



                            <td style={{ minWidth: "150px" }}>

                              <div className="attendance-percent">

                                {row.percentage}%

                              </div>

                              <div className="student-cell-meta">

                                P {row.totalPresent} • A {row.absent} • T {row.totalClasses}

                              </div>

                            </td>



                            <td className="fw-semibold text-danger" style={{ minWidth: "135px" }}>

                              <div>{formatCurrency(row.currentAutoFine ?? row.balanceAmount)}</div>

                              <small className="text-muted fw-normal">

                                Assessed {formatCurrency(row.autoFine)}

                              </small>

                            </td>



                            <td style={{ minWidth: "150px" }}>

                              <div className="input-group input-group-sm">

                                <span className="input-group-text">₹</span>

                                <input

                                  type="number"

                                  min="0"

                                  max={Number(row.autoFine || 0)}

                                  className="form-control"

                                  value={row.payAmount}

                                  disabled={!canSaveFineRow(row)}

                                  onChange={e =>

                                    updateRowField(

                                      row.student.id,

                                      "payAmount",

                                      e.target.value

                                    )

                                  }

                                />

                              </div>

                              <small className="text-muted">

                                {!canSaveFineRow(row)
                                  ? row.isLocked
                                    ? canUnlockFineRow(row)
                                      ? "Unlock to edit"
                                      : "Read only"
                                    : "No Add/Edit permission"
                                  : `Max ${formatCurrency(row.autoFine)}`}

                              </small>

                            </td>



                            <td className="fw-semibold" style={{ minWidth: "120px" }}>

                              <div>{formatCurrency(row.balanceAmount)}</div>

                              <small className="text-muted">

                                {row.balanceAmount <= 0 ? "Cleared" : "Remaining"}

                              </small>

                            </td>



                            <td style={{ minWidth: "115px" }}>

                              <span className={`badge ${paymentBadge}`}>

                                {String(row.paymentStatus || "pending")

                                  .replace("_", " ")

                                  .toUpperCase()}

                              </span>

                            </td>



                            <td style={{ minWidth: "190px" }}>

                              <select

                                className="form-control form-select-sm"

                                value={row.adminStatus}

                                disabled={
                                  savingAdminId ===
                                  row.student.id ||
                                  !row.hasAttendanceFineRecord ||
                                  (!canEdit &&
                                    !canApprove &&
                                    !canReject) ||
                                  isStudent
                                }

                                onChange={e =>

                                  handleAdminStatusChange(

                                    row,

                                    e.target.value

                                  )

                                }

                              >

                                <option
                                  value="not_verified"
                                  disabled={!canEdit}
                                >
                                  Not Verified
                                </option>

                                <option
                                  value="verified"
                                  disabled={!canEdit}
                                >
                                  Verified
                                </option>

                                <option
                                  value="approved"
                                  disabled={!canApprove}
                                >
                                  Approved
                                </option>

                                <option
                                  value="rejected"
                                  disabled={!canReject}
                                >
                                  Rejected
                                </option>

                                <option
                                  value="closed"
                                  disabled={!canEdit}
                                >
                                  Closed
                                </option>

                              </select>



                              <small

                                className={

                                  savingAdminId === row.student.id

                                    ? "text-primary"

                                    : "text-muted"

                                }

                              >

                                {savingAdminId === row.student.id

                                  ? "Saving admin status..."

                                  : !row.hasAttendanceFineRecord

                                    ? "Save Pay Amount first"

                                    : isStudent
                                      ? "Read only"
                                      : "Permission-controlled auto-save"}

                              </small>

                            </td>



                            <td style={{ minWidth: "220px" }}>

                              <textarea

                                className="form-control form-control-sm"

                                rows="2"

                                value={row.notes}

                                disabled={!canSaveFineRow(row)}

                                placeholder="Fine assessment notes..."

                                onChange={e =>

                                  updateRowField(row.student.id, "notes", e.target.value)

                                }

                              />

                            </td>



                            <td style={{ minWidth: "160px" }} className="small">

                              {row.lastUpdatedAt

                                ? new Date(row.lastUpdatedAt).toLocaleString()

                                : "Not updated"}

                            </td>



                            <td>

                              <button

                                className="btn btn-outline-primary btn-sm"

                                onClick={() => setHistoryStudent(row)}

                              >

                                History

                              </button>

                            </td>



                            <td style={{ minWidth: "155px" }}>

                              {!row.isLocked &&
                                canSaveFineRow(row) ? (
                                <button
                                  className="btn btn-success btn-sm w-100"
                                  disabled={
                                    savingFineId ===
                                    row.student.id
                                  }
                                  onClick={() =>
                                    handleUpdateSingleFine(
                                      row
                                    )
                                  }
                                >
                                  {savingFineId ===
                                    row.student.id
                                    ? "Saving..."
                                    : "Save & Lock"}
                                </button>
                              ) : row.isLocked &&
                                canUnlockFineRow(row) ? (
                                <button
                                  className="btn btn-outline-warning btn-sm w-100"
                                  disabled={
                                    unlockingId ===
                                    row.student.id
                                  }
                                  onClick={() =>
                                    handleUnlockStudent(
                                      row
                                    )
                                  }
                                >
                                  {unlockingId ===
                                    row.student.id
                                    ? "Unlocking..."
                                    : "Unlock"}
                                </button>
                              ) : (
                                <span className="text-muted small">
                                  Read only
                                </span>
                              )}

                            </td>

                          </tr>

                        );

                      })}

                    </tbody>

                  </table>

                </div>



              </div>

            </div>

          </div>



        </div>

      </div>



      {showExportModal && (

        <div className="modal fade show d-block attendance-mobile-modal" style={{ background: "#00000080" }}>

          <div className="modal-dialog modal-lg">

            <div className="modal-content">



              <div className="modal-header">

                <h5 className="modal-title">Choose Fields to Export</h5>

                <button

                  type="button"

                  className="close"
                  aria-label="Close"
                  onClick={() =>
                    setShowExportModal(false)
                  }
                >
                  &times;
                </button>

              </div>



              <div className="modal-body">

                <div className="row">

                  {exportableColumns.map(col => (

                    <div className="col-12 col-md-4 mb-2" key={col.key}>

                      <label>

                        <input

                          type="checkbox"

                          checked={exportColumns.includes(col.key)}

                          onChange={e => {

                            if (e.target.checked) {

                              setExportColumns(prev => [...prev, col.key]);

                            } else {

                              setExportColumns(prev =>

                                prev.filter(item => item !== col.key)

                              );

                            }

                          }}

                        />{" "}

                        {col.label}

                      </label>

                    </div>

                  ))}

                </div>



                <hr />



                <button

                  type="button"

                  className="btn btn-outline-primary btn-sm me-2"

                  onClick={() => setExportColumns(exportableColumns.map(c => c.key))}

                >

                  Select All

                </button>



                <button

                  type="button"

                  className="btn btn-outline-secondary btn-sm"

                  onClick={() => setExportColumns([])}

                >

                  Clear All

                </button>

              </div>



              <div className="modal-footer">

                <button

                  className="btn btn-secondary"

                  onClick={() => setShowExportModal(false)}

                >

                  Cancel

                </button>



                {canExport && (
                  <button
                    className="btn btn-success"
                    disabled={
                      exportColumns.length === 0
                    }
                    onClick={() => {
                      exportToExcel();
                      setShowExportModal(false);
                    }}
                  >
                    Export Excel
                  </button>
                )}

                {(canPrint || canDownload) && (
                  <button
                    className="btn btn-danger"
                    disabled={
                      exportColumns.length === 0
                    }
                    onClick={() => {
                      exportToPDF();
                      setShowExportModal(false);
                    }}
                  >
                    Export PDF
                  </button>
                )}

              </div>



            </div>

          </div>

        </div>

      )}



      {historyStudent && (

        <div className="modal fade show d-block attendance-mobile-modal" style={{ background: "#00000080" }}>

          <div className="modal-dialog modal-lg">

            <div className="modal-content">



              <div className="modal-header">

                <h5 className="modal-title">

                  Update Chain - {historyStudent.student.name}

                </h5>

                <button

                  type="button"

                  className="close"
                  aria-label="Close"
                  onClick={() =>
                    setHistoryStudent(null)
                  }
                >
                  &times;
                </button>

              </div>



              <div className="modal-body">

                {!historyStudent.attendanceFineHistory?.length ? (

                  <div className="alert alert-info">

                    No update history found.

                  </div>

                ) : (

                  <table className="table table-bordered">

                    <thead>

                      <tr>

                        <th>#</th>

                        <th>Date</th>

                        <th>Fine</th>

                        <th>Pay Amount</th>

                        <th>Balance Left</th>

                        <th>Auto Fine</th>

                        <th>Attendance</th>

                        <th>Payment</th>

                        <th>Admin</th>

                        <th>Type / Mode</th>

                        <th>Notes</th>

                      </tr>

                    </thead>



                    <tbody>

                      {historyStudent.attendanceFineHistory.map((h, i) => (

                        <tr key={i}>

                          <td>{i + 1}</td>

                          <td>{h.updatedAt ? new Date(h.updatedAt).toLocaleString() : ""}</td>

                          <td>{formatCurrency(h.fineAmount ?? h.amount ?? h.newAmount ?? 0)}</td>

                          <td>{formatCurrency(h.payAmount ?? h.paidAmount ?? 0)}</td>

                          <td>{formatCurrency(h.balanceAmount || 0)}</td>

                          <td>{formatCurrency(h.autoCalculatedFine || 0)}</td>

                          <td>{h.percentage || h.attendancePercentage || 0}%</td>

                          <td>{h.paymentStatus || h.status || "-"}</td>

                          <td>

                            {h.type === "admin_status_update"

                              ? `${String(

                                h.previousAdminStatus || "not_verified"

                              ).replace(/_/g, " ")} → ${String(

                                h.newAdminStatus ||

                                h.adminStatus ||

                                "not_verified"

                              ).replace(/_/g, " ")}`

                              : (h.adminStatus || "not_verified")}

                          </td>

                          <td>{h.type || h.updateMode || "-"}</td>

                          <td>{h.notes}</td>

                        </tr>

                      ))}

                    </tbody>

                  </table>

                )}

              </div>



              <div className="modal-footer">

                <button

                  className="btn btn-secondary"

                  onClick={() => setHistoryStudent(null)}

                >

                  Close

                </button>

              </div>



            </div>

          </div>

        </div>

      )}



    </div>

  );

};
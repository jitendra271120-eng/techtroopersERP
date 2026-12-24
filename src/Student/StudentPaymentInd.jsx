import React, {
  useEffect,
  useMemo,
  useState
} from "react";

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

import { db } from "../firebase/firebase";

import {
  uid,
  role
} from "../Login/AuthUser";

import * as XLSX from "xlsx";


export const StudentPaymentInd = () => {

  /* =========================================================
     ROLE
  ========================================================= */

  const normalizeRole = value =>
    String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "");


  const isStudent =
    normalizeRole(role) ===
    "student";


  /*
   * Any authorized non-student role using this page
   * gets the administrative filter view.
   *
   * This keeps compatibility with:
   * admin
   * superAdmin
   * accounts_admin
   * academic_admin
   * etc.
   */
  const isAdminView =
    !isStudent;


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [
    colleges,
    setColleges
  ] = useState([]);


  const [
    departments,
    setDepartments
  ] = useState([]);


  const [
    branches,
    setBranches
  ] = useState([]);


  const [
    sessions,
    setSessions
  ] = useState([]);


  const [
    sections,
    setSections
  ] = useState([]);


  const [
    academicUnits,
    setAcademicUnits
  ] = useState([]);


  /* =========================================================
     STUDENTS / FEES
  ========================================================= */

  const [
    students,
    setStudents
  ] = useState([]);


  const [
    studentFees,
    setStudentFees
  ] = useState({});


  const [
    loggedStudent,
    setLoggedStudent
  ] = useState(null);


  /* =========================================================
     FILTERS
  ========================================================= */

  const [
    filters,
    setFilters
  ] = useState({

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

  const [
    searchText,
    setSearchText
  ] = useState("");


  /* =========================================================
     VIEW / PAYMENT
  ========================================================= */

  const [
    viewStudent,
    setViewStudent
  ] = useState(null);


  const [
    openSemester,
    setOpenSemester
  ] = useState("");


  const [
    paymentModal,
    setPaymentModal
  ] = useState(false);


  const [
    selectedStudent,
    setSelectedStudent
  ] = useState(null);


  const [
    selectedFeeIndex,
    setSelectedFeeIndex
  ] = useState(null);


  const [
    selectedFeeItem,
    setSelectedFeeItem
  ] = useState(null);


  /* =========================================================
     PAYMENT FORM
  ========================================================= */

  const [
    paymentForm,
    setPaymentForm
  ] = useState({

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

  const [
    showExportModal,
    setShowExportModal
  ] = useState(false);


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
      key: "totalFine",
      label: "Total Fine"
    },

    {
      key: "paymentStatus",
      label: "Payment Status"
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
     LOADING
  ========================================================= */

  const [
    loading,
    setLoading
  ] = useState(false);


  const [
    pageLoading,
    setPageLoading
  ] = useState(false);


  /* =========================================================
     HELPERS
  ========================================================= */

  const clean = value =>
    String(value ?? "").trim();


  const same = (
    first,
    second
  ) =>
    clean(first).toLowerCase() ===
    clean(second).toLowerCase();


  const money = value => {

    return Number(
      value || 0
    ).toLocaleString(
      "en-IN"
    );

  };


  const formatPaymentMode =
    value => {

      const mode =
        clean(value);


      if (!mode) {

        return "-";

      }


      return mode
        .replace(
          /_/g,
          " "
        )
        .replace(
          /\b\w/g,
          character =>
            character.toUpperCase()
        );

    };


  const formatDate =
    value => {

      if (!value) {

        return "-";

      }


      try {

        const date =
          value?.toDate
            ? value.toDate()
            : new Date(value);


        if (
          Number.isNaN(
            date.getTime()
          )
        ) {

          return clean(value);

        }


        return date.toLocaleString(
          "en-IN",
          {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
          }
        );


      } catch {

        return clean(value) || "-";

      }

    };


  /* =========================================================
     INITIAL LOAD
  ========================================================= */

  useEffect(() => {

    loadInitialData();

  }, []);


  const loadInitialData =
    async () => {

      try {

        setPageLoading(true);


        if (
          isStudent
        ) {

          /*
           * Student:
           * only own profile + own fee record.
           */

          const student =
            await fetchLoggedStudent();


          if (student) {

            setLoggedStudent(
              student
            );


            setStudents([
              student
            ]);


            await fetchOwnFeeRecord(
              student
            );


            /*
             * Student does not need admin dropdowns,
             * but colleges are useful if the profile
             * only stores IDs.
             */

            await fetchColleges();

          }


        } else {

          /*
           * Admin / accounts:
           * same behavior as original component.
           */

          await Promise.all([

            fetchColleges(),

            fetchAdminStudentsAndFees()

          ]);

        }


      } catch (error) {

        console.error(
          "Initial Payment Data Error:",
          error
        );


      } finally {

        setPageLoading(false);

      }

    };


  /* =========================================================
     FETCH LOGGED-IN STUDENT

     Try:
     1. users/{uid}
     2. users where uid == current uid
  ========================================================= */

  const fetchLoggedStudent =
    async () => {

      if (!uid) {

        return null;

      }


      /* =====================================================
         DIRECT USER DOCUMENT
      ===================================================== */

      try {

        const directSnap =
          await getDoc(

            doc(
              db,
              "users",
              uid
            )

          );


        if (
          directSnap.exists()
        ) {

          return {

            id:
              directSnap.id,

            ...directSnap.data()

          };

        }


      } catch (error) {

        console.warn(
          "Direct student profile:",
          error
        );

      }


      /* =====================================================
         UID FIELD FALLBACK
      ===================================================== */

      try {

        const snap =
          await getDocs(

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

            )

          );


        if (
          !snap.empty
        ) {

          return {

            id:
              snap.docs[0].id,

            ...snap.docs[0].data()

          };

        }


      } catch (error) {

        console.error(
          "Student UID lookup:",
          error
        );

      }


      return null;

    };


  /* =========================================================
     FETCH OWN FEE ONLY

     Important:
     Student does NOT download every student's fee record.
  ========================================================= */

  const fetchOwnFeeRecord =
    async student => {

      if (!student) {

        return;

      }


      const feeMap = {};


      const possibleIds = [

        student.id,

        student.uid,

        uid

      ]
        .filter(Boolean);


      /* =====================================================
         DIRECT DOCUMENT LOOKUP
      ===================================================== */

      for (
        const possibleId of
        possibleIds
      ) {

        try {

          const snap =
            await getDoc(

              doc(
                db,
                "studentFee",
                String(
                  possibleId
                )
              )

            );


          if (
            snap.exists()
          ) {

            const data = {

              id:
                snap.id,

              ...snap.data()

            };


            feeMap[snap.id] =
              data;


            if (
              data.studentId
            ) {

              feeMap[
                data.studentId
              ] = data;

            }


            if (
              data.uid
            ) {

              feeMap[
                data.uid
              ] = data;

            }


            /*
             * Also map current student's
             * user document ID.
             */

            feeMap[
              student.id
            ] = data;


            setStudentFees(
              feeMap
            );


            return;

          }


        } catch (error) {

          console.warn(
            "Own fee direct lookup:",
            error
          );

        }

      }


      /* =====================================================
         LEGACY FALLBACK:
         studentId
      ===================================================== */

      if (
        student.id
      ) {

        try {

          const snap =
            await getDocs(

              query(

                collection(
                  db,
                  "studentFee"
                ),

                where(
                  "studentId",
                  "==",
                  student.id
                )

              )

            );


          if (
            !snap.empty
          ) {

            const data = {

              id:
                snap.docs[0].id,

              ...snap.docs[0].data()

            };


            feeMap[
              student.id
            ] = data;


            feeMap[
              data.id
            ] = data;


            if (
              data.uid
            ) {

              feeMap[
                data.uid
              ] = data;

            }


            setStudentFees(
              feeMap
            );


            return;

          }


        } catch (error) {

          console.warn(
            "Legacy studentId fee:",
            error
          );

        }

      }


      /* =====================================================
         LEGACY FALLBACK:
         uid
      ===================================================== */

      if (uid) {

        try {

          const snap =
            await getDocs(

              query(

                collection(
                  db,
                  "studentFee"
                ),

                where(
                  "uid",
                  "==",
                  uid
                )

              )

            );


          if (
            !snap.empty
          ) {

            const data = {

              id:
                snap.docs[0].id,

              ...snap.docs[0].data()

            };


            feeMap[
              student.id
            ] = data;


            feeMap[
              data.id
            ] = data;


            feeMap[
              uid
            ] = data;


            setStudentFees(
              feeMap
            );


            return;

          }


        } catch (error) {

          console.warn(
            "Legacy UID fee:",
            error
          );

        }

      }


      setStudentFees({});

    };


  /* =========================================================
     ADMIN STUDENTS + ALL FEES
  ========================================================= */

  const fetchAdminStudentsAndFees =
    async () => {

      try {

        const studentSnap =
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


        const studentList =
          studentSnap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          );


        setStudents(
          studentList
        );


        /* ===================================================
           FEE RECORDS
        =================================================== */

        const feeSnap =
          await getDocs(

            collection(
              db,
              "studentFee"
            )

          );


        const feeMap = {};


        feeSnap.docs.forEach(
          d => {

            const data = {

              id:
                d.id,

              ...d.data()

            };


            /*
             * Current:
             * studentFee/{studentUID}
             */

            feeMap[
              d.id
            ] = data;


            /*
             * Older:
             * studentId
             */

            if (
              data.studentId
            ) {

              feeMap[
                data.studentId
              ] = data;

            }


            /*
             * Older:
             * uid
             */

            if (
              data.uid
            ) {

              feeMap[
                data.uid
              ] = data;

            }

          }
        );


        setStudentFees(
          feeMap
        );


      } catch (error) {

        console.error(
          "Admin Student/Fee Error:",
          error
        );

      }

    };


  /* =========================================================
     REFRESH AFTER PAYMENT
  ========================================================= */

  const refreshStudentFeeData =
    async () => {

      if (
        isStudent
      ) {

        const student =
          loggedStudent ||
          students[0];


        if (student) {

          await fetchOwnFeeRecord(
            student
          );

        }


      } else {

        await fetchAdminStudentsAndFees();

      }

    };


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges =
    async () => {

      try {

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

              id:
                d.id,

              ...d.data()

            })
          );


        data.sort(
          (
            a,
            b
          ) =>
            String(
              a.name ||
              ""
            ).localeCompare(
              String(
                b.name ||
                ""
              )
            )
        );


        setColleges(
          data
        );


        return data;


      } catch (error) {

        console.error(
          "College Error:",
          error
        );


        return [];

      }

    };


  /* =========================================================
     FETCH DEPARTMENTS
  ========================================================= */

  const fetchDepartments =
    async collegeId => {

      try {

        if (!collegeId) {

          setDepartments([]);

          return [];

        }


        /*
         * Try same active query as source.
         */

        try {

          const q =
            query(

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
            snap.docs.map(
              d => ({

                id:
                  d.id,

                ...d.data()

              })
            );


          data.sort(
            (
              a,
              b
            ) =>
              clean(
                a.name
              ).localeCompare(
                clean(
                  b.name
                )
              )
          );


          setDepartments(
            data
          );


          return data;


        } catch (activeQueryError) {

          /*
           * Fallback in case old departments
           * do not have status field.
           */

          const snap =
            await getDocs(

              query(

                collection(
                  db,
                  "departments"
                ),

                where(
                  "collegeId",
                  "==",
                  collegeId
                )

              )

            );


          const data =
            snap.docs

              .map(
                d => ({

                  id:
                    d.id,

                  ...d.data()

                })
              )

              .filter(
                item =>
                  !item.status ||
                  same(
                    item.status,
                    "active"
                  )
              );


          data.sort(
            (
              a,
              b
            ) =>
              clean(
                a.name
              ).localeCompare(
                clean(
                  b.name
                )
              )
          );


          setDepartments(
            data
          );


          return data;

        }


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

  const fetchBranches =
    async departmentId => {

      try {

        if (!departmentId) {

          setBranches([]);

          return [];

        }


        const snap =
          await getDocs(

            query(

              collection(
                db,
                "branches"
              ),

              where(
                "departmentId",
                "==",
                departmentId
              )

            )

          );


        const data =
          snap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          );


        data.sort(
          (
            a,
            b
          ) =>
            clean(
              a.name
            ).localeCompare(
              clean(
                b.name
              )
            )
        );


        setBranches(
          data
        );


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

  const fetchSessions =
    async branchId => {

      try {

        if (!branchId) {

          setSessions([]);

          return [];

        }


        const snap =
          await getDocs(

            query(

              collection(
                db,
                "sessions"
              ),

              where(
                "branchId",
                "==",
                branchId
              )

            )

          );


        const data =
          snap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          );


        setSessions(
          data
        );


        return data;


      } catch (error) {

        console.error(
          "Session Error:",
          error
        );


        setSessions([]);

        return [];

      }

    };


  /* =========================================================
     FILTER CHANGE
  ========================================================= */

  const handleFilterChange =
    async e => {

      const {
        name,
        value
      } = e.target;


      /* =====================================================
         COLLEGE
      ===================================================== */

      if (
        name ===
        "collegeId"
      ) {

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


      /* =====================================================
         DEPARTMENT
      ===================================================== */

      if (
        name ===
        "departmentId"
      ) {

        const department =
          departments.find(
            item =>
              item.id ===
              value
          );


        setFilters(
          prev => ({

            ...prev,

            departmentId:
              value,

            academicMode:
              department
                ?.schemeType ||
              "",

            branchId:
              "",

            session:
              "",

            semesterOrYear:
              "",

            section:
              ""

          })
        );


        setAcademicUnits(

          Array.isArray(
            department
              ?.schemeValues
          )

            ? department
                .schemeValues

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


      /* =====================================================
         BRANCH
      ===================================================== */

      if (
        name ===
        "branchId"
      ) {

        setFilters(
          prev => ({

            ...prev,

            branchId:
              value,

            session:
              "",

            semesterOrYear:
              "",

            section:
              ""

          })
        );


        setSessions([]);

        setSections([]);


        if (value) {

          await fetchSessions(
            value
          );

        }


        return;

      }


      /* =====================================================
         SESSION
      ===================================================== */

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


        setFilters(
          prev => ({

            ...prev,

            session:
              value,

            semesterOrYear:
              "",

            section:
              ""

          })
        );


        setSections(

          Array.isArray(
            sessionDocument
              ?.sections
          )

            ? sessionDocument
                .sections

            : []

        );


        return;

      }


      /* =====================================================
         SEMESTER / YEAR
      ===================================================== */

      if (
        name ===
        "semesterOrYear"
      ) {

        setFilters(
          prev => ({

            ...prev,

            semesterOrYear:
              value,

            section:
              ""

          })
        );


        return;

      }


      /* =====================================================
         SECTION
      ===================================================== */

      setFilters(
        prev => ({

          ...prev,

          [name]:
            value

        })
      );

    };


  /* =========================================================
     CLEAR FILTERS
  ========================================================= */

  const clearFilters =
    () => {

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

      setSearchText("");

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

      [
        colleges
      ]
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

      [
        departments
      ]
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

      [
        branches
      ]
    );


  /* =========================================================
     GET FEE RECORD

     Accept student object.
  ========================================================= */

  const getFeeRecord =
    student => {

      if (!student) {

        return null;

      }


      return (

        studentFees[
          student.id
        ] ||

        (
          student.uid
            ? studentFees[
                student.uid
              ]
            : null
        ) ||

        null

      );

    };


  /* =========================================================
     GET FEE REFERENCE
  ========================================================= */

  const getFeeRef =
    student => {

      const feeRecord =
        getFeeRecord(
          student
        );


      return doc(

        db,

        "studentFee",

        feeRecord?.id ||
        student.id

      );

    };


  /* =========================================================
     GET FEE HEADS
  ========================================================= */

  const getFeeHeads =
    student => {

      return (

        getFeeRecord(
          student
        )?.feeHeads ||

        []

      );

    };


  /* =========================================================
     CALCULATE SUMMARY
  ========================================================= */

  const calculateFeeSummary =
    feeHeads => {

      const rows =
        Array.isArray(
          feeHeads
        )
          ? feeHeads
          : [];


      const total =
        rows.reduce(
          (
            sum,
            item
          ) =>

            sum +
            Number(
              item.amount ||
              0
            ),

          0
        );


      const paid =
        rows

          .filter(
            item =>
              same(
                item.status,
                "paid"
              ) ||
              same(
                item.status,
                "waived"
              )
          )

          .reduce(
            (
              sum,
              item
            ) =>

              sum +
              Number(
                item.amount ||
                0
              ),

            0
          );


      const pending =
        rows

          .filter(
            item =>
              !same(
                item.status,
                "paid"
              ) &&
              !same(
                item.status,
                "waived"
              )
          )

          .reduce(
            (
              sum,
              item
            ) =>

              sum +
              Number(
                item.amount ||
                0
              ),

            0
          );


      const attendanceFine =
        rows

          .filter(
            item =>

              same(
                item.amountType,
                "attendance_fine"
              ) ||

              clean(
                item.title
              )
                .toLowerCase()
                .includes(
                  "attendance"
                )

          )

          .reduce(
            (
              sum,
              item
            ) =>

              sum +
              Number(
                item.amount ||
                0
              ),

            0
          );


      /*
       * Total fine:
       * Attendance fine + other fee heads
       * explicitly classified/named as fine.
       */

      const totalFine =
        rows

          .filter(
            item => {

              const type =
                clean(
                  item.amountType
                ).toLowerCase();


              const title =
                clean(
                  item.title
                ).toLowerCase();


              return (

                type.includes(
                  "fine"
                ) ||

                title.includes(
                  "fine"
                )

              );

            }
          )

          .reduce(
            (
              sum,
              item
            ) =>

              sum +
              Number(
                item.amount ||
                0
              ),

            0
          );


      const pendingFine =
        rows

          .filter(
            item => {

              const type =
                clean(
                  item.amountType
                ).toLowerCase();


              const title =
                clean(
                  item.title
                ).toLowerCase();


              const fine =

                type.includes(
                  "fine"
                ) ||

                title.includes(
                  "fine"
                );


              const unpaid =

                !same(
                  item.status,
                  "paid"
                ) &&

                !same(
                  item.status,
                  "waived"
                );


              return (
                fine &&
                unpaid
              );

            }
          )

          .reduce(
            (
              sum,
              item
            ) =>

              sum +
              Number(
                item.amount ||
                0
              ),

            0
          );


      return {

        total,

        paid,

        pending,

        attendanceFine,

        totalFine,

        pendingFine

      };

    };


  /* =========================================================
     FILTERED STUDENTS
  ========================================================= */

  const filteredStudents =
    useMemo(
      () => {

        /*
         * STUDENT:
         * own record only.
         */

        if (
          isStudent
        ) {

          return students;

        }


        /*
         * ADMIN:
         * nothing until College selected.
         */

        if (
          !filters.collegeId
        ) {

          return [];

        }


        const search =
          searchText
            .trim()
            .toLowerCase();


        return students

          .filter(
            student => {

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


              const searchableText = [

                student.registrationCode,

                student.registrationNumber,

                student.rollNumber,

                student.name,

                student.studentName,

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

                matchFilter &&

                matchSearch

              );

            }
          )

          .sort(
            (
              a,
              b
            ) =>
              clean(
                a.name ||
                a.studentName
              ).localeCompare(
                clean(
                  b.name ||
                  b.studentName
                )
              )
          );

      },
      [
        students,
        filters,
        searchText,
        isStudent
      ]
    );


  /* =========================================================
     ADMIN ACADEMIC FILTER COUNT
  ========================================================= */

  const academicFilteredCount =
    useMemo(
      () => {

        if (
          isStudent
        ) {

          return students.length;

        }


        if (
          !filters.collegeId
        ) {

          return 0;

        }


        return students.filter(
          student =>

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

        ).length;

      },
      [
        students,
        filters,
        isStudent
      ]
    );


  /* =========================================================
     STUDENT OWN SUMMARY
  ========================================================= */

  const loggedStudentSummary =
    useMemo(
      () => {

        if (
          !isStudent ||
          !students.length
        ) {

          return {

            total: 0,

            paid: 0,

            pending: 0,

            attendanceFine: 0,

            totalFine: 0,

            pendingFine: 0

          };

        }


        return calculateFeeSummary(

          getFeeHeads(
            students[0]
          )

        );

      },
      [
        students,
        studentFees,
        isStudent
      ]
    );


  /* =========================================================
     GROUP FEE HEADS SEMESTER WISE
  ========================================================= */

  const groupFeeHeadsSemesterWise =
    student => {

      const feeHeads =
        getFeeHeads(
          student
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
            "";


          const academicMode =
            item.academicMode ||
            student?.academicMode ||
            "";


          const semester =
            item.semesterOrYear ||
            student?.semesterOrYear ||
            "";


          const section =
            item.section ||
            student?.section ||
            "";


          const key =
            `${session || "Session"} | ${
              academicMode
            } ${
              semester
            }${
              section
                ? ` | Section ${section}`
                : ""
            }`;


          if (
            !group[key]
          ) {

            group[key] = [];

          }


          group[key].push({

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
     AUTO OPEN FIRST GROUP FOR STUDENT
  ========================================================= */

  const openStudentDetails =
    student => {

      setViewStudent(
        student
      );


      const groups =
        groupFeeHeadsSemesterWise(
          student
        );


      const firstGroup =
        Object.keys(
          groups
        )[0] || "";


      setOpenSemester(
        isStudent
          ? firstGroup
          : ""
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
     ADMIN ONLY:
     GENERATE FEE TRANSACTION NUMBER
  ========================================================= */

  const generateFeeTransactionNumber =
    async (
      student,
      feeIndex
    ) => {

      if (
        isStudent
      ) {

        return;

      }


      try {

        setLoading(true);


        const feeRef =
          getFeeRef(
            student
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
                  new Date()
                    .toISOString(),

                transactionGeneratedBy:
                  uid ||
                  "admin",

                paymentVerificationStatus:
                  "transaction_generated",

                updatedAtText:
                  new Date()
                    .toISOString()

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


        await refreshStudentFeeData();


        alert(
          `Transaction Number Generated: ${transactionNo}`
        );


      } catch (error) {

        console.error(
          "Generate Txn Error:",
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
     OPEN PAYMENT MODAL
  ========================================================= */

  const openPaymentModal =
    (
      student,
      feeIndex,
      item
    ) => {

      /*
       * Student can only initiate a payment
       * against own loaded student record.
       */

      if (
        isStudent &&
        loggedStudent &&
        student.id !==
          loggedStudent.id
      ) {

        alert(
          "You can only access your own payment record."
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
        item
      );


      setPaymentForm({

        paymentOption:
          "manual",

        amountPaid:
          item?.amount ||
          "",

        paymentMode:
          "cash",

        transactionNumber:
          "",

        transactionId:
          "",

        remarks:
          ""

      });


      setPaymentModal(
        true
      );

    };


  /* =========================================================
     SUBMIT PAYMENT
  ========================================================= */

  const submitPayment =
    async e => {

      e.preventDefault();


      if (
        !selectedStudent ||
        selectedFeeIndex ===
          null
      ) {

        alert(
          "Payment record not selected"
        );

        return;

      }


      /*
       * Stronger UI-level student isolation.
       */

      if (
        isStudent &&
        loggedStudent &&
        selectedStudent.id !==
          loggedStudent.id
      ) {

        alert(
          "Invalid student payment record."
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
        !paymentForm.transactionNumber
          .trim()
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
            selectedStudent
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


        const selectedFee =
          feeHeads[
            selectedFeeIndex
          ];


        if (
          !selectedFee
        ) {

          alert(
            "Fee record not found"
          );

          return;

        }


        const adminTxn =
          String(
            selectedFee
              .adminTransactionNumber ||
            ""
          ).trim();


        const userTxn =
          String(
            paymentForm
              .transactionNumber ||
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
          amountBeingPaid <=
          0
        ) {

          alert(
            "Please enter valid payment amount."
          );

          return;

        }


        /*
         * Preserve source behavior:
         * each fee head is paid completely.
         */

        if (
          amountBeingPaid !==
          Number(
            selectedFee.amount ||
            0
          )
        ) {

          alert(
            `For this payment record, Amount Paid must be ₹${money(
              selectedFee.amount
            )}.`
          );

          return;

        }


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


              return {

                ...item,

                status:
                  "paid",

                paymentMode:
                  paymentForm
                    .paymentMode,

                transactionId:
                  paymentForm
                    .transactionId ||
                  "",

                enteredTransactionNumber:
                  userTxn,

                matchedTransactionNumber:
                  adminTxn,

                paymentVerificationStatus:
                  "verified",

                remarks:
                  paymentForm
                    .remarks ||
                  item.remarks ||
                  "",

                paidAmount:
                  amountBeingPaid,

                paidAt:
                  new Date()
                    .toISOString(),

                updatedAtText:
                  new Date()
                    .toISOString()

              };

            }
          );


        const newSummary =
          calculateFeeSummary(
            updatedFeeHeads
          );


        await setDoc(

          feeRef,

          {

            ...feeData,

            feeHeads:
              updatedFeeHeads,

            totalFee:
              newSummary.total,

            paidAmount:
              newSummary.paid,

            dueFee:
              newSummary.pending,

            overallStatus:
              newSummary.pending <=
              0
                ? "all_clear"
                : "partial",

            status:
              newSummary.pending <=
              0
                ? "All Clear - No Pending Dues"
                : "partial",

            updatedAt:
              serverTimestamp()

          },

          {
            merge: true
          }

        );


        alert(
          "Payment verified and updated successfully ✅"
        );


        setPaymentModal(
          false
        );


        setSelectedStudent(
          null
        );


        setSelectedFeeIndex(
          null
        );


        setSelectedFeeItem(
          null
        );


        await refreshStudentFeeData();


      } catch (error) {

        console.error(
          "Payment Error:",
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

  const getExportValue =
    (
      student,
      key
    ) => {

      const feeHeads =
        getFeeHeads(
          student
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


        case "totalFine":

          return summary.totalFine;


        case "paymentStatus":

          return (
            summary.pending <=
            0
              ? "All Clear"
              : "Pending"
          );


        default:

          return (
            student[
              key
            ] ??
            ""
          );

      }

    };


  /* =========================================================
     EXPORT ROWS
  ========================================================= */

  const getExportRows =
    () => {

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

  const exportToExcel =
    () => {

      if (
        !isAdminView
      ) {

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
        XLSX.utils
          .json_to_sheet(
            rows
          );


      worksheet["!cols"] =
        Object.keys(
          rows[0]
        ).map(
          header => ({

            wch:
              Math.max(
                14,
                header.length +
                3
              )

          })
        );


      const workbook =
        XLSX.utils
          .book_new();


      XLSX.utils
        .book_append_sheet(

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


      if (branchName) {

        fileName +=
          `_${branchName}`;

      }


      if (semester) {

        fileName +=
          `_${semester}`;

      }


      XLSX.writeFile(

        workbook,

        `${fileName}.xlsx`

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
     EXPORT PDF / PRINT
  ========================================================= */

  const exportToPDF =
    () => {

      if (
        !isAdminView
      ) {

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
        ] ||
        "";


      const selectedDepartmentName =

        departmentMap[
          filters.departmentId
        ] ||
        "";


      const selectedBranchName =

        branchMap[
          filters.branchId
        ] ||
        "";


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

                ? ` | ${escapeHtml(
                    selectedDepartmentName
                  )}`

                : ""
            }

            ${
              selectedBranchName

                ? ` | ${escapeHtml(
                    selectedBranchName
                  )}`

                : ""
            }

            ${
              filters.session

                ? ` | Session: ${escapeHtml(
                    filters.session
                  )}`

                : ""
            }

            ${
              filters.semesterOrYear

                ? ` | ${escapeHtml(
                    filters.academicMode
                  )} ${escapeHtml(
                    filters.semesterOrYear
                  )}`

                : ""
            }

            ${
              filters.section

                ? ` | Section: ${escapeHtml(
                    filters.section
                  )}`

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
    selectedFeeItem?.amount ||
    0;


  const selectedAdminTxn =
    selectedFeeItem
      ?.adminTransactionNumber ||
    "";


  /* =========================================================
     PAGE LOADER
  ========================================================= */

  if (
    pageLoading
  ) {

    return (

      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          minHeight:
            "75vh"
        }}
      >

        <div className="text-center">

          <div className="spinner-border text-primary" />

          <div className="mt-3">
            Loading fee and payment details...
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


      <style>

        {`

          .student-payment-ind {
            font-size: 13px;
            color: #26364a;
          }

          .payment-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #fff;
            box-shadow: 0 3px 12px rgba(36,56,87,.05);
          }

          .payment-card-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }

          .payment-card-title {
            font-size: 15px;
            font-weight: 700;
            color: #18283e;
          }

          .payment-card-subtitle {
            font-size: 11px;
            color: #718096;
            margin-top: 3px;
          }

          .payment-label {
            display: block;
            font-size: 12px;
            color: #34455d;
            font-weight: 600;
            margin-bottom: 5px;
          }

          .payment-control {
            min-height: 39px;
            font-size: 13px;
            border-color: #ccd8e6;
          }

          .payment-summary {
            background: #fff;
            border: 1px solid #e1e8f0;
            border-radius: 7px;
            padding: 15px;
            height: 100%;
          }

          .payment-summary small {
            font-size: 11px;
            color: #718096;
            font-weight: 600;
          }

          .payment-summary h4 {
            margin: 5px 0 0;
            font-size: 21px;
            color: #24364e;
            font-weight: 700;
          }

          .summary-total {
            border-left: 4px solid #2563eb;
          }

          .summary-paid {
            border-left: 4px solid #16a34a;
          }

          .summary-due {
            border-left: 4px solid #dc2626;
          }

          .summary-fine {
            border-left: 4px solid #f59e0b;
          }

          .student-payment-profile {
            background: #f7faff;
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            padding: 14px;
          }

          .student-payment-profile small {
            display: block;
            color: #718096;
            font-size: 10px;
            text-transform: uppercase;
            font-weight: 600;
            margin-bottom: 3px;
          }

          .student-payment-profile strong {
            color: #24364e;
            font-size: 12px;
          }

          .payment-table thead th {
            background: #f5f8fc;
            color: #273a51;
            font-size: 12px;
            vertical-align: middle;
            white-space: nowrap;
          }

          .payment-table tbody td {
            font-size: 12px;
            vertical-align: middle;
          }

          .fee-group-header {
            cursor: pointer;
            background: #f7faff;
            font-size: 12px;
          }

          .fee-group-header:hover {
            background: #edf4fb;
          }

          .fee-type-badge {
            background: #edf2f7;
            border: 1px solid #dbe3ec;
            color: #455a6f;
            padding: 4px 7px;
            display: inline-block;
            font-size: 10px;
            font-weight: 600;
          }

          .student-payment-modal {
            background: rgba(0,0,0,.50);
          }

          @media print {

            .no-print {
              display: none !important;
            }

            .payment-card,
            .payment-summary {
              box-shadow: none !important;
            }

          }

        `}

      </style>


      <div className="student-payment-ind">


        {/* =====================================================
            PAGE HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Accounts
            </li>

            <li className="breadcrumb-item active">
              Fees & Payments
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-xl-12">


              {/* =================================================
                  STUDENT PROFILE
              ================================================= */}

              {isStudent &&
                loggedStudent && (

                <div className="student-payment-profile mb-3">

                  <div className="row">


                    <div className="col-xl-3 col-md-6 mb-2">

                      <small>
                        Student
                      </small>

                      <strong>

                        {loggedStudent.name ||
                         loggedStudent.studentName ||
                         "-"}

                      </strong>

                    </div>


                    <div className="col-xl-2 col-md-6 mb-2">

                      <small>
                        Roll Number
                      </small>

                      <strong>
                        {loggedStudent.rollNumber || "-"}
                      </strong>

                    </div>


                    <div className="col-xl-2 col-md-6 mb-2">

                      <small>
                        Registration
                      </small>

                      <strong>

                        {loggedStudent.registrationCode ||
                         loggedStudent.registrationNumber ||
                         "-"}

                      </strong>

                    </div>


                    <div className="col-xl-2 col-md-6 mb-2">

                      <small>
                        Course / Branch
                      </small>

                      <strong>

                        {loggedStudent.branchName ||
                         "-"}

                      </strong>

                    </div>


                    <div className="col-xl-2 col-md-6 mb-2">

                      <small>
                        Semester / Year
                      </small>

                      <strong>

                        {loggedStudent.academicMode}

                        {loggedStudent.academicMode &&
                         loggedStudent.semesterOrYear
                          ? " - "
                          : ""
                        }

                        {loggedStudent.semesterOrYear ||
                         "-"}

                      </strong>

                    </div>


                    <div className="col-xl-1 col-md-6 mb-2">

                      <small>
                        Section
                      </small>

                      <strong>
                        {loggedStudent.section || "-"}
                      </strong>

                    </div>

                  </div>

                </div>

              )}


              {/* =================================================
                  STUDENT SUMMARY
              ================================================= */}

              {isStudent && (

                <div className="row">


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="payment-summary summary-total">

                      <small>
                        Total Fee / Charges
                      </small>

                      <h4>
                        ₹{money(
                          loggedStudentSummary.total
                        )}
                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="payment-summary summary-paid">

                      <small>
                        Amount Paid
                      </small>

                      <h4 className="text-success">

                        ₹{money(
                          loggedStudentSummary.paid
                        )}

                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="payment-summary summary-due">

                      <small>
                        Pending / Dues
                      </small>

                      <h4 className="text-danger">

                        ₹{money(
                          loggedStudentSummary.pending
                        )}

                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="payment-summary summary-fine">

                      <small>
                        Pending Fine
                      </small>

                      <h4 className="text-warning">

                        ₹{money(
                          loggedStudentSummary.pendingFine
                        )}

                      </h4>

                    </div>

                  </div>

                </div>

              )}


              {/* =================================================
                  ADMIN FILTER PANEL
              ================================================= */}

              {isAdminView && (

                <div className="payment-card mb-3 no-print">


                  <div className="payment-card-header">

                    <div className="d-flex justify-content-between align-items-center flex-wrap">

                      <div>

                        <div className="payment-card-title">
                          Student Payment - Search & Filter
                        </div>

                        <div className="payment-card-subtitle">

                          View student fees, dues, fines and payment information.

                        </div>

                      </div>


                      <div className="d-flex align-items-center">

                        {filters.collegeId && (

                          <span className="badge bg-danger mr-2">

                            Students:{" "}

                            {academicFilteredCount}

                          </span>

                        )}


                        <button
                          type="button"
                          className="btn btn-success btn-sm mr-2"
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


                  <div className="card-body">

                    <div className="row">


                      {/* COLLEGE */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          College
                        </label>

                        <select
                          className="form-control payment-control"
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
                                {college.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* DEPARTMENT */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          Department
                        </label>

                        <select
                          className="form-control payment-control"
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
                                {department.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* BRANCH */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          Branch
                        </label>

                        <select
                          className="form-control payment-control"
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
                                {branch.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* SESSION */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          Session
                        </label>

                        <select
                          className="form-control payment-control"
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
                                {session.session}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* SEMESTER */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          Semester / Year
                        </label>

                        <select
                          className="form-control payment-control"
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

                                {unit}

                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* SECTION */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="payment-label">
                          Section
                        </label>

                        <select
                          className="form-control payment-control"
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
                                {section}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* SEARCH */}

                      <div className="col-xl-6 col-lg-6 col-md-12 mb-3">

                        <label className="payment-label">
                          Search Student
                        </label>

                        <input
                          type="text"
                          className="form-control payment-control"
                          placeholder="Name, Roll No, Registration, Email, Mobile..."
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

                </div>

              )}


              {/* =================================================
                  PAYMENT RECORDS
              ================================================= */}

              <div className="payment-card">


                <div className="payment-card-header">

                  <div className="d-flex justify-content-between align-items-center">

                    <div>

                      <div className="payment-card-title">
                        Student Payment Records
                      </div>

                      <div className="payment-card-subtitle">

                        Fee, dues, fines and payment status.

                      </div>

                    </div>


                    {(isStudent ||
                      filters.collegeId) && (

                      <span className="badge bg-primary">

                        Students:{" "}

                        {filteredStudents.length}

                      </span>

                    )}

                  </div>

                </div>


                <div className="card-body table-responsive">


                  {isAdminView &&
                   !filters.collegeId ? (

                    <div className="alert alert-info mb-0">

                      Please select a <b>College</b> above to display students.

                      You can further filter by Department, Branch,
                      Session, Semester / Year and Section.

                    </div>

                  ) : filteredStudents.length ? (

                    <table className="table table-bordered table-hover payment-table">

                      <thead>

                        <tr>

                          <th>#</th>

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
                            Total Fine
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
                          (
                            student,
                            index
                          ) => {

                            const feeHeads =
                              getFeeHeads(
                                student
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
                                  {index + 1}
                                </td>


                                <td>

                                  {student.registrationCode ||
                                   student.registrationNumber ||
                                   "-"}

                                </td>


                                <td>

                                  {student.rollNumber ||
                                   "-"}

                                </td>


                                <td>

                                  <strong>

                                    {student.name ||
                                     student.studentName ||
                                     "-"}

                                  </strong>

                                </td>


                                <td>

                                  {student.branchName ||
                                   branchMap[
                                     student.branchId
                                   ] ||
                                   "-"}

                                </td>


                                <td>

                                  {student.session ||
                                   "-"}

                                </td>


                                <td>

                                  {student.academicMode}

                                  {student.academicMode &&
                                   student.semesterOrYear
                                    ? " - "
                                    : ""
                                  }

                                  {student.semesterOrYear ||
                                   "-"}

                                </td>


                                <td>

                                  {student.section ||
                                   "-"}

                                </td>


                                <td className="font-weight-bold">

                                  ₹{money(
                                    summary.total
                                  )}

                                </td>


                                <td className="text-success font-weight-bold">

                                  ₹{money(
                                    summary.paid
                                  )}

                                </td>


                                <td className="text-danger font-weight-bold">

                                  ₹{money(
                                    summary.pending
                                  )}

                                </td>


                                <td>

                                  ₹{money(
                                    summary.attendanceFine
                                  )}

                                </td>


                                <td>

                                  ₹{money(
                                    summary.totalFine
                                  )}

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

                                  <button
                                    type="button"
                                    className={`btn btn-sm ${
                                      summary.pending <=
                                      0
                                        ? "btn-outline-success"
                                        : "btn-info"
                                    }`}
                                    onClick={() =>
                                      openStudentDetails(
                                        student
                                      )
                                    }
                                  >

                                    {summary.pending <=
                                    0
                                      ? "View Details"
                                      : isStudent
                                        ? "View & Pay"
                                        : "View & Pay"
                                    }

                                  </button>

                                </td>

                              </tr>

                            );

                          }
                        )}

                      </tbody>

                    </table>

                  ) : (

                    <div className="alert alert-warning mb-0">

                      {isStudent

                        ? "No fee or payment record found for your account."

                        : searchText

                          ? "No student matched your search."

                          : "No students found for the selected filters."
                      }

                    </div>

                  )}

                </div>

              </div>


              {/* =================================================
                  VIEW STUDENT PAYMENT DETAILS
              ================================================= */}

              {viewStudent && (

                <div className="modal fade show d-block student-payment-modal">

                  <div className="modal-dialog modal-xl">

                    <div className="modal-content">


                      {/* HEADER */}

                      <div className="modal-header">

                        <div>

                          <h5 className="modal-title mb-1">

                            {isStudent
                              ? "My Fee & Payment Details"
                              : `Student Payment Details - ${
                                  viewStudent.name ||
                                  viewStudent.studentName ||
                                  ""
                                }`
                            }

                          </h5>


                          <small className="text-muted">

                            Roll:{" "}

                            {viewStudent.rollNumber ||
                             "-"}

                            {" | "}

                            Registration:{" "}

                            {viewStudent.registrationCode ||
                             viewStudent.registrationNumber ||
                             "-"}

                          </small>

                        </div>


                        <button
                          type="button"
                          className="btn-close"
                          onClick={() => {

                            setViewStudent(
                              null
                            );

                            setOpenSemester(
                              ""
                            );

                          }}
                        />

                      </div>


                      {/* BODY */}

                      <div
                        className="modal-body"
                        style={{
                          maxHeight:
                            "75vh",
                          overflowY:
                            "auto"
                        }}
                      >


                        {/* SUMMARY */}

                        {(() => {

                          const summary =
                            calculateFeeSummary(

                              getFeeHeads(
                                viewStudent
                              )

                            );


                          return (

                            <div className="row mb-3">


                              <div className="col-xl-3 col-md-6 mb-2">

                                <div className="payment-summary summary-total">

                                  <small>
                                    Total Charges
                                  </small>

                                  <h4>
                                    ₹{money(
                                      summary.total
                                    )}
                                  </h4>

                                </div>

                              </div>


                              <div className="col-xl-3 col-md-6 mb-2">

                                <div className="payment-summary summary-paid">

                                  <small>
                                    Paid
                                  </small>

                                  <h4 className="text-success">

                                    ₹{money(
                                      summary.paid
                                    )}

                                  </h4>

                                </div>

                              </div>


                              <div className="col-xl-3 col-md-6 mb-2">

                                <div className="payment-summary summary-due">

                                  <small>
                                    Pending
                                  </small>

                                  <h4 className="text-danger">

                                    ₹{money(
                                      summary.pending
                                    )}

                                  </h4>

                                </div>

                              </div>


                              <div className="col-xl-3 col-md-6 mb-2">

                                <div className="payment-summary summary-fine">

                                  <small>
                                    Total Fine
                                  </small>

                                  <h4 className="text-warning">

                                    ₹{money(
                                      summary.totalFine
                                    )}

                                  </h4>

                                </div>

                              </div>

                            </div>

                          );

                        })()}


                        {/* STUDENT INFO */}

                        <div className="alert alert-info">

                          <strong>
                            Branch:
                          </strong>{" "}

                          {viewStudent.branchName ||
                           "-"}


                          {" | "}


                          <strong>
                            Session:
                          </strong>{" "}

                          {viewStudent.session ||
                           "-"}


                          {" | "}


                          <strong>
                            Semester / Year:
                          </strong>{" "}

                          {viewStudent.academicMode}

                          {" "}

                          {viewStudent.semesterOrYear ||
                           "-"}


                          {" | "}


                          <strong>
                            Section:
                          </strong>{" "}

                          {viewStudent.section ||
                           "-"}

                        </div>


                        {/* SEMESTER GROUPS */}

                        {Object.entries(

                          groupFeeHeadsSemesterWise(
                            viewStudent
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


                                {/* GROUP HEADER */}

                                <div
                                  className="card-header fee-group-header"
                                  onClick={() =>
                                    setOpenSemester(

                                      isOpen
                                        ? ""
                                        : semesterTitle

                                    )
                                  }
                                >

                                  <div className="d-flex justify-content-between align-items-center">

                                    <b>

                                      {isOpen
                                        ? "▼"
                                        : "▶"
                                      }

                                      {" "}

                                      {semesterTitle}

                                    </b>


                                    <span className="badge bg-secondary">

                                      {records.length}
                                      {" "}
                                      Item(s)

                                    </span>

                                  </div>

                                </div>


                                {/* GROUP BODY */}

                                {isOpen && (

                                  <div className="card-body table-responsive">

                                    <table className="table table-bordered table-hover payment-table">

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


                                          {/* =================================
                                              ADMIN ONLY TRANSACTION COLUMN

                                              COMPLETELY REMOVED FOR STUDENT.
                                          ================================= */}

                                          {!isStudent && (

                                            <th>
                                              Txn No.
                                            </th>

                                          )}


                                          <th>
                                            Remark
                                          </th>

                                          <th>
                                            Payment Details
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


                                              {/* TYPE */}

                                              <td>

                                                <span className="fee-type-badge">

                                                  {item.amountType ||
                                                   "-"}

                                                </span>

                                              </td>


                                              {/* TITLE */}

                                              <td>

                                                <strong>

                                                  {item.title ||
                                                   "-"}

                                                </strong>

                                              </td>


                                              {/* AMOUNT */}

                                              <td className="font-weight-bold">

                                                ₹{money(
                                                  item.amount
                                                )}

                                              </td>


                                              {/* STATUS */}

                                              <td>

                                                {same(
                                                  item.status,
                                                  "paid"
                                                ) ? (

                                                  <span className="badge bg-success">
                                                    Paid
                                                  </span>

                                                ) : same(
                                                  item.status,
                                                  "waived"
                                                ) ? (

                                                  <span className="badge bg-info">
                                                    Waived
                                                  </span>

                                                ) : (

                                                  <span className="badge bg-warning text-dark">

                                                    {item.status ||
                                                     "Pending"}

                                                  </span>

                                                )}

                                              </td>


                                              {/* DUE DATE */}

                                              <td>

                                                {item.dueDate ||
                                                 "-"}

                                              </td>


                                              {/* =================================
                                                  ADMIN ONLY TXN NUMBER + BUTTON
                                              ================================= */}

                                              {!isStudent && (

                                                <td
                                                  style={{
                                                    minWidth:
                                                      "150px"
                                                  }}
                                                >

                                                  {item.adminTransactionNumber ? (

                                                    <div>

                                                      <span className="badge bg-danger">

                                                        {item.adminTransactionNumber}

                                                      </span>


                                                      {item.transactionGeneratedAt && (

                                                        <div className="small text-muted mt-1">

                                                          {formatDate(
                                                            item.transactionGeneratedAt
                                                          )}

                                                        </div>

                                                      )}

                                                    </div>

                                                  ) : (

                                                    <span className="text-muted">
                                                      -
                                                    </span>

                                                  )}


                                                  {item.status !==
                                                    "paid" &&
                                                   item.status !==
                                                    "waived" && (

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

                                                        {item.adminTransactionNumber
                                                          ? "Regenerate Txn"
                                                          : "Generate Txn"
                                                        }

                                                      </button>

                                                    </div>

                                                  )}

                                                </td>

                                              )}


                                              {/* REMARK */}

                                              <td>

                                                {item.remarks ||
                                                 "-"}

                                              </td>


                                              {/* PAYMENT DETAILS */}

                                              <td
                                                style={{
                                                  minWidth:
                                                    "175px"
                                                }}
                                              >

                                                {same(
                                                  item.status,
                                                  "paid"
                                                ) ? (

                                                  <>

                                                    <div>

                                                      <strong>
                                                        Mode:
                                                      </strong>{" "}

                                                      {formatPaymentMode(
                                                        item.paymentMode
                                                      )}

                                                    </div>


                                                    {item.paidAmount !==
                                                      undefined && (

                                                      <div className="small text-muted">

                                                        Paid: ₹{money(
                                                          item.paidAmount
                                                        )}

                                                      </div>

                                                    )}


                                                    {item.transactionId && (

                                                      <div className="small text-muted">

                                                        Ref:{" "}

                                                        {item.transactionId}

                                                      </div>

                                                    )}


                                                    {item.paidAt && (

                                                      <div className="small text-muted">

                                                        {formatDate(
                                                          item.paidAt
                                                        )}

                                                      </div>

                                                    )}

                                                  </>

                                                ) : (

                                                  <span className="text-muted">
                                                    Not Paid
                                                  </span>

                                                )}

                                              </td>


                                              {/* ACTION */}

                                              <td>

                                                {same(
                                                  item.status,
                                                  "paid"
                                                ) ? (

                                                  <span className="badge bg-success">
                                                    Paid
                                                  </span>

                                                ) : same(
                                                  item.status,
                                                  "waived"
                                                ) ? (

                                                  <span className="badge bg-info">
                                                    Waived
                                                  </span>

                                                ) : (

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


                        {/* EMPTY */}

                        {Object.keys(

                          groupFeeHeadsSemesterWise(
                            viewStudent
                          )

                        ).length ===
                        0 && (

                          <div className="alert alert-warning">

                            No fee, dues, fine or payment records found.

                          </div>

                        )}

                      </div>


                      {/* FOOTER */}

                      <div className="modal-footer">

                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {

                            setViewStudent(
                              null
                            );

                            setOpenSemester(
                              ""
                            );

                          }}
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

              {paymentModal && (

                <div className="modal fade show d-block student-payment-modal">

                  <div className="modal-dialog">

                    <form
                      className="modal-content"
                      onSubmit={
                        submitPayment
                      }
                    >


                      <div className="modal-header">

                        <h5 className="modal-title">
                          Make Payment
                        </h5>


                        <button
                          type="button"
                          className="btn-close"
                          onClick={() =>
                            setPaymentModal(
                              false
                            )
                          }
                        />

                      </div>


                      <div className="modal-body">


                        {/* PAYMENT INFO */}

                        <div className="alert alert-info">

                          <b>
                            Fee / Charge:
                          </b>{" "}

                          {selectedFeeItem?.title ||
                           "-"}


                          <br />


                          <b>
                            Amount:
                          </b>{" "}

                          ₹{money(
                            selectedFeeAmount
                          )}


                          {/* ADMIN CAN SEE STORED TXN HERE.
                              STUDENT DOES NOT. */}

                          {!isStudent && (

                            <>

                              <br />

                              <b>
                                Accounts Transaction No:
                              </b>{" "}

                              {selectedAdminTxn ||
                               "Not generated yet"}

                            </>

                          )}

                        </div>


                        {/* OPTION */}

                        <div className="mb-3">

                          <label className="payment-label">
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


                        {/* ONLINE */}

                        {paymentForm.paymentOption ===
                          "online" && (

                          <div className="alert alert-warning">

                            Razorpay / online payment integration will be added later.

                          </div>

                        )}


                        {/* MANUAL */}

                        {paymentForm.paymentOption ===
                          "manual" && (

                          <>


                            {/* AMOUNT */}

                            <div className="mb-3">

                              <label className="payment-label">
                                Amount Paid
                              </label>


                              <input
                                type="number"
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


                            {/* MODE */}

                            <div className="mb-3">

                              <label className="payment-label">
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


                            {/* ACCOUNT TXN INPUT */}

                            <div className="mb-3">

                              <label className="payment-label">

                                Transaction Number Given by Accounts Department

                              </label>


                              <input
                                className="form-control"
                                placeholder="Enter transaction number"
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

                              {isStudent && (

                                <small className="text-muted">

                                  Enter the transaction number provided by the Accounts Department.

                                </small>

                              )}

                            </div>


                            {/* BANK / UPI REF */}

                            <div className="mb-3">

                              <label className="payment-label">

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


                            {/* REMARK */}

                            <div className="mb-3">

                              <label className="payment-label">
                                Remarks
                              </label>


                              <textarea
                                className="form-control"
                                rows="3"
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


                      <div className="modal-footer">

                        <button
                          type="button"
                          className="btn btn-secondary"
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
                  ADMIN EXPORT MODAL
              ================================================= */}

              {isAdminView &&
               showExportModal && (

                <div className="modal fade show d-block student-payment-modal">

                  <div className="modal-dialog modal-lg">

                    <div className="modal-content">


                      <div className="modal-header">

                        <div>

                          <h5 className="modal-title">
                            Export Student Payment Records
                          </h5>


                          <small className="text-muted">

                            Exporting{" "}

                            <strong>
                              {filteredStudents.length}
                            </strong>

                            {" "}student(s)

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


                      <div className="modal-body">


                        <div className="alert alert-info">

                          <strong>
                            Current Filter:
                          </strong>

                          <br />


                          College:{" "}

                          {collegeMap[
                            filters.collegeId
                          ] ||
                           "All"}


                          {" | "}


                          Department:{" "}

                          {departmentMap[
                            filters.departmentId
                          ] ||
                           "All"}


                          {" | "}


                          Branch:{" "}

                          {branchMap[
                            filters.branchId
                          ] ||
                           "All"}


                          {" | "}


                          Session:{" "}

                          {filters.session ||
                           "All"}


                          {" | "}


                          Semester / Year:{" "}

                          {filters.semesterOrYear ||
                           "All"}


                          {" | "}


                          Section:{" "}

                          {filters.section ||
                           "All"}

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
                                    id={
                                      `payment-export-${column.key}`
                                    }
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
                                    htmlFor={
                                      `payment-export-${column.key}`
                                    }
                                  >
                                    {column.label}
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
                              className="btn btn-outline-primary btn-sm mr-2"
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
                                setExportColumns([])
                              }
                            >
                              Clear All
                            </button>

                          </div>


                          <small className="text-muted">

                            {exportColumns.length}
                            {" "}
                            field(s) selected

                          </small>

                        </div>

                      </div>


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

    </div>

  );

};


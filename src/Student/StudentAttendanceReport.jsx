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
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


export const StudentAttendanceReport = () => {

  /* =========================================================
     PAGE PERMISSIONS

     IMPORTANT:
     activeRole is the role currently selected from
     the top ERP role switcher.
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport,
    canPrint
  } = usePagePermissions();


  const isSuperAdmin =
    normalizeRole(activeRole) ===
    "superadmin";


  const isStudent =
    normalizeRole(activeRole) ===
    "student";


  /*
   * Any non-student role that has page View permission
   * uses the staff/admin attendance view.
   *
   * College scope still applies:
   * only active superAdmin can access all colleges.
   */
  const isAdmin = !isStudent;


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


  /* =========================================================
     BASIC STATES
  ========================================================= */

  const [authReady, setAuthReady] = useState(false);

  const [loading, setLoading] = useState(false);

  const [summariesLoading, setSummariesLoading] =
    useState(false);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [academicUnits, setAcademicUnits] = useState([]);

  const [sections, setSections] = useState([]);


  /* =========================================================
     ADMIN FILTERS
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
     STUDENT LIST FILTERS
  ========================================================= */

  const [studentSearch, setStudentSearch] =
    useState("");

  const [attendanceFilter, setAttendanceFilter] =
    useState("ALL");

  const [sortBy, setSortBy] =
    useState("name_asc");

  const [studentsLoaded, setStudentsLoaded] =
    useState(false);


  /* =========================================================
     STUDENTS
  ========================================================= */

  const [students, setStudents] = useState([]);

  const [selectedStudent, setSelectedStudent] =
    useState(null);

  const [
    studentSummaryMap,
    setStudentSummaryMap
  ] = useState({});


  /* =========================================================
     ATTENDANCE REPORT
  ========================================================= */

  const [attendanceDoc, setAttendanceDoc] =
    useState(null);

  const [timetableSlots, setTimetableSlots] =
    useState({});


  /* =========================================================
     DETAILED REPORT FILTERS
  ========================================================= */

  const [selectedSession, setSelectedSession] =
    useState("");

  const [selectedStatus, setSelectedStatus] =
    useState("ALL");

  const [selectedSubject, setSelectedSubject] =
    useState("ALL");

  const [fromDate, setFromDate] =
    useState("");

  const [toDate, setToDate] =
    useState("");


  /* =========================================================
     ATTENDANCE LIMIT
  ========================================================= */

  const LOW_LIMIT = 75;

  const AVERAGE_LIMIT = 60;


  /* =========================================================
     NORMALIZE
  ========================================================= */

  const normalize = value =>
    String(value || "")
      .trim()
      .toLowerCase();


  /* =========================================================
     AUTH / CURRENT ERP USER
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
            setAuthReady(true);
            setCurrentUserLoading(false);

            return;

          }


          try {

            let userData = null;


            /*
             * First try users/{uid}
             */

            const directSnap =
              await getDoc(
                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )
              );


            if (directSnap.exists()) {

              userData = {
                id: directSnap.id,
                ...directSnap.data()
              };

            }


            /*
             * Fallback by email
             */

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


              const userSnap =
                await getDocs(
                  userQuery
                );


              if (!userSnap.empty) {

                userData = {
                  id:
                    userSnap.docs[0].id,
                  ...userSnap.docs[0].data()
                };

              }

            }


            setCurrentERPUser(
              userData
            );

          } catch (error) {

            console.error(
              "ERP User Load Error:",
              error
            );


            setCurrentERPUser(null);

            setScopeError(
              "Unable to determine the logged-in ERP user's college."
            );

          } finally {

            setAuthReady(true);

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
     APPLY ACTIVE ROLE + COLLEGE SCOPE
  ========================================================= */

  useEffect(() => {

    const applyScope = async () => {

      if (
        permissionLoading ||
        currentUserLoading ||
        !authReady ||
        !canView
      ) {

        return;

      }


      await fetchColleges();


      /*
       * Student:
       * only own attendance.
       */

      if (isStudent) {

        if (!currentERPUser) {

          setScopeError(
            "Student ERP profile not found."
          );

          return;

        }


        await loadLoggedInStudent(
          currentERPUser
        );

        return;

      }


      /*
       * Super Admin:
       * start with no college selected.
       */

      if (isSuperAdmin) {

        setScopeError("");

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
        setAcademicUnits([]);
        setSections([]);

        resetStudentData();

        return;

      }


      /*
       * Every other active role:
       * force the logged-in user's college.
       */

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
        setAcademicUnits([]);
        setSections([]);

        resetStudentData();

        return;

      }


      setScopeError("");


      await handleCollegeChange(
        currentUserCollegeId
      );

    };


    applyScope();

  }, [
    permissionLoading,
    currentUserLoading,
    authReady,
    canView,
    activeRole,
    isStudent,
    isSuperAdmin,
    currentUserCollegeId,
    currentERPUser
  ]);


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      /*
       * Active Super Admin can see all colleges.
       */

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


      /*
       * Every other active role sees only
       * the college assigned to the ERP user.
       */

      if (!currentUserCollegeId) {

        setColleges([]);

        return [];

      }


      const directSnap =
        await getDoc(
          doc(
            db,
            "colleges",
            currentUserCollegeId
          )
        );


      if (directSnap.exists()) {

        const data = [
          {
            id: directSnap.id,
            ...directSnap.data()
          }
        ];


        setColleges(data);

        return data;

      }


      /*
       * Safe fallbacks without loading all colleges.
       */

      let fallbackSnap =
        await getDocs(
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
          )
        );


      if (fallbackSnap.empty) {

        fallbackSnap =
          await getDocs(
            query(
              collection(
                db,
                "colleges"
              ),
              where(
                "collegeId",
                "==",
                currentUserCollegeId
              )
            )
          );

      }


      const data =
        fallbackSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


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
     RESET STUDENT DATA
  ========================================================= */

  const resetStudentData = () => {

    setStudents([]);

    setStudentsLoaded(false);

    setSelectedStudent(null);

    setAttendanceDoc(null);

    setTimetableSlots({});

    setStudentSummaryMap({});

  };


  /* =========================================================
     COLLEGE CHANGE
  ========================================================= */

  const handleCollegeChange =
    async requestedCollegeId => {

      const collegeId =
        isSuperAdmin
          ? requestedCollegeId
          : currentUserCollegeId;


      setFilters({

        collegeId,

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

      setAcademicUnits([]);

      setSections([]);

      resetStudentData();


      if (!collegeId) {

        return;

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


        const snap =
          await getDocs(q);


        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));


        setDepartments(list);

      } catch (error) {

        console.error(
          "Department Error:",
          error
        );

      }

    };


  /* =========================================================
     DEPARTMENT CHANGE
  ========================================================= */

  const handleDepartmentChange =
    async departmentId => {

      const department =
        departments.find(
          item =>
            item.id ===
            departmentId
        );


      setFilters(prev => ({

        ...prev,

        departmentId,

        branchId: "",

        session: "",

        academicMode:
          department?.schemeType ||
          "",

        semesterOrYear: "",

        section: ""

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


      resetStudentData();


      if (!departmentId) {

        return;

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


        const snap =
          await getDocs(q);


        setBranches(

          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }))

        );

      } catch (error) {

        console.error(
          "Branch Error:",
          error
        );

      }

    };


  /* =========================================================
     BRANCH CHANGE
  ========================================================= */

  const handleBranchChange =
    async branchId => {

      setFilters(prev => ({

        ...prev,

        branchId,

        session: "",

        semesterOrYear: "",

        section: ""

      }));


      setSessions([]);

      setSections([]);

      resetStudentData();


      if (!branchId) {

        return;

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


        const snap =
          await getDocs(q);


        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));


        setSessions(list);

      } catch (error) {

        console.error(
          "Session Error:",
          error
        );

      }

    };


  /* =========================================================
     SESSION CHANGE
  ========================================================= */

  const handleSessionChange =
    sessionValue => {

      const sessionDoc =
        sessions.find(
          item =>
            item.session ===
            sessionValue
        );


      setFilters(prev => ({

        ...prev,

        session:
          sessionValue,

        semesterOrYear: "",

        section: ""

      }));


      setSections(

        Array.isArray(
          sessionDoc?.sections
        )
          ? sessionDoc.sections
          : []

      );

  };


  /* =========================================================
     SEMESTER CHANGE
  ========================================================= */

  const handleSemesterChange =
    value => {

      setFilters(prev => ({

        ...prev,

        semesterOrYear:
          value,

        section: ""

      }));

  };


  /* =========================================================
     SECTION CHANGE
  ========================================================= */

  const handleSectionChange =
    value => {

      setFilters(prev => ({

        ...prev,

        section:
          value

      }));

  };


  /* =========================================================
     CLEAR FILTERS
  ========================================================= */

  const clearAllFilters = async () => {

    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setAcademicUnits([]);

    setSections([]);


    setStudentSearch("");

    setAttendanceFilter(
      "ALL"
    );

    setSortBy(
      "name_asc"
    );


    resetStudentData();


    /*
     * Super Admin can clear back to All Colleges.
     */

    if (isSuperAdmin) {

      setFilters({
        collegeId: "",
        departmentId: "",
        branchId: "",
        session: "",
        academicMode: "",
        semesterOrYear: "",
        section: ""
      });

      return;

    }


    /*
     * Non-superAdmin must remain locked
     * to their own college.
     */

    if (currentUserCollegeId) {

      await handleCollegeChange(
        currentUserCollegeId
      );

      return;

    }


    setFilters({
      collegeId: "",
      departmentId: "",
      branchId: "",
      session: "",
      academicMode: "",
      semesterOrYear: "",
      section: ""
    });

  };


  /* =========================================================
     FETCH STUDENTS
  ========================================================= */

  const fetchStudents = async () => {

    if (isStudent) {

      return;

    }


    if (
      !isSuperAdmin &&
      filters.collegeId !==
        currentUserCollegeId
    ) {

      alert(
        "You can load students only from your assigned college."
      );

      return;

    }


    if (
      !filters.collegeId ||
      !filters.departmentId ||
      !filters.branchId
    ) {

      alert(
        "Please select College, Department and Branch."
      );

      return;

    }


    try {

      setLoading(true);

      setStudentsLoaded(false);

      setSelectedStudent(null);

      setAttendanceDoc(null);

      setStudentSummaryMap({});


      const q = query(

        collection(
          db,
          "users"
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
        )

      );


      const snap =
        await getDocs(q);


      const list =
        snap.docs

          .map(d => ({
            id: d.id,
            ...d.data()
          }))

          .filter(user => {

            const roleValues = [];

            if (
              Array.isArray(
                user.roles
              )
            ) {

              roleValues.push(
                ...user.roles.map(
                  item =>
                    normalize(item)
                )
              );

            } else {

              roleValues.push(
                normalize(
                  user.roles
                )
              );

            }


            roleValues.push(

              normalize(
                user.role
              ),

              normalize(
                user.roleName
              ),

              normalize(
                user.userType
              ),

              normalize(
                user.type
              )

            );


            return (

              roleValues.includes(
                "student"
              ) ||

              roleValues.includes(
                "students"
              ) ||

              Boolean(
                user.studentId
              ) ||

              Boolean(
                user.rollNumber
              ) ||

              Boolean(
                user.registrationCode
              )

            );

          });


      setStudents(list);

      setStudentsLoaded(true);


      if (
        list.length === 0
      ) {

        alert(
          "No students found for the selected College / Department / Branch."
        );

      }

    } catch (error) {

      console.error(
        "Student Fetch Error:",
        error
      );


      alert(
        "Unable to fetch students."
      );

    } finally {

      setLoading(false);

    }

  };


  /* =========================================================
     LOAD LOGGED IN STUDENT
  ========================================================= */

  const loadLoggedInStudent =
    async studentProfile => {

      try {

        setLoading(true);


        const student =
          studentProfile ||
          currentERPUser;


        if (!student) {

          alert(
            "Student profile not found."
          );

          return;

        }


        setSelectedStudent(
          student
        );


        setFilters({

          collegeId:
            student.collegeId ||
            "",

          departmentId:
            student.departmentId ||
            "",

          branchId:
            student.branchId ||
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
            ""

        });


        await loadStudentReport(
          student
        );

      } catch (error) {

        console.error(
          "Student Report Error:",
          error
        );


        alert(
          "Error loading student report."
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     FIND ATTENDANCE DOCUMENT
  ========================================================= */

  const findAttendanceDocument =
    async student => {

      const possibleIds = [

        student.rollNumber,

        student.registrationNumber,

        student.registrationCode,

        student.uid,

        student.studentId,

        student.id

      ].filter(Boolean);


      /*
       * Check direct document IDs
       */

      for (
        const id of possibleIds
      ) {

        try {

          const ref =
            doc(
              db,
              "attendance",
              String(id)
            );


          const snap =
            await getDoc(ref);


          if (
            snap.exists()
          ) {

            return {
              id: snap.id,
              ...snap.data()
            };

          }

        } catch (error) {

          console.error(
            "Attendance ID Check:",
            error
          );

        }

      }


      /*
       * Query using UID
       */

      if (
        student.uid
      ) {

        try {

          const qAtt = query(

            collection(
              db,
              "attendance"
            ),

            where(
              "studentId",
              "==",
              student.uid
            )

          );


          const snap =
            await getDocs(
              qAtt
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
            "Attendance Query:",
            error
          );

        }

      }


      return null;

  };


  /* =========================================================
     LOAD STUDENT REPORT
  ========================================================= */

  const loadStudentReport =
    async student => {

      /*
       * College / self access guard.
       */

      if (
        !isSuperAdmin &&
        !isStudent &&
        student?.collegeId !==
          currentUserCollegeId
      ) {

        alert(
          "You cannot view attendance for a student from another college."
        );

        return;

      }


      if (
        isStudent &&
        currentERPUser &&
        student?.id !==
          currentERPUser.id
      ) {

        alert(
          "Students can view only their own attendance."
        );

        return;

      }


      try {

        setLoading(true);


        setSelectedStudent(
          student
        );


        /*
         * Reset detailed filters
         */

        setSelectedSubject(
          "ALL"
        );

        setSelectedStatus(
          "ALL"
        );

        setFromDate("");

        setToDate("");


        const att =
          await findAttendanceDocument(
            student
          );


        if (!att) {

          setAttendanceDoc(
            null
          );

          setTimetableSlots(
            {}
          );

          setSelectedSession(
            student.session ||
            ""
          );

          return;

        }


        setAttendanceDoc(
          att
        );


        const availableSessions =
          Object.keys(
            att.sessions ||
            {}
          );


        let defaultSession =
          "";


        if (
          student.session &&
          availableSessions.includes(
            student.session
          )
        ) {

          defaultSession =
            student.session;

        } else if (
          availableSessions.length >
          0
        ) {

          defaultSession =
            availableSessions[0];

        } else {

          defaultSession =
            student.session ||
            "";

        }


        setSelectedSession(
          defaultSession
        );


        if (
          defaultSession
        ) {

          await loadTimetableSlots(

            student,

            att,

            defaultSession

          );

        }

      } catch (error) {

        console.error(
          "Attendance Load Error:",
          error
        );


        alert(
          "Unable to load attendance."
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     LOAD TIMETABLE SLOTS
  ========================================================= */

  const loadTimetableSlots =
    async (
      student,
      attData,
      sessionKey
    ) => {

      try {

        const subjects =
          attData
            ?.sessions
            ?.[sessionKey]
            ?.subjects ||
          {};


        const subjectCodes =
          Object.keys(
            subjects
          );


        if (
          subjectCodes.length ===
          0
        ) {

          setTimetableSlots(
            {}
          );

          return;

        }


        const qTT = query(

          collection(
            db,
            "timetables"
          ),

          where(
            "collegeId",
            "==",
            student.collegeId ||
            filters.collegeId
          ),

          where(
            "departmentId",
            "==",
            student.departmentId ||
            filters.departmentId
          ),

          where(
            "branchId",
            "==",
            student.branchId ||
            filters.branchId
          )

        );


        const snap =
          await getDocs(qTT);


        const slotMap = {};


        snap.forEach(d => {

          const data =
            d.data();


          /*
           * Session check when available.
           */

          if (
            data.session &&
            sessionKey &&
            data.session !==
              sessionKey
          ) {

            return;

          }


          const timetable =
            data.timetable ||
            {};


          Object.entries(
            timetable
          ).forEach(
            ([
              slotKey,
              value
            ]) => {

              if (!value) {

                return;

              }


              /*
               * Example:
               * Artificial Intelligence (BBC501)
               */

              const match =
                String(
                  value
                ).match(
                  /\((.*?)\)/
                );


              const code =
                match
                  ? match[1].trim()
                  : "";


              if (
                !subjectCodes.includes(
                  code
                )
              ) {

                return;

              }


              if (
                !slotMap[
                  code
                ]
              ) {

                slotMap[
                  code
                ] = [];

              }


              const exists =
                slotMap[
                  code
                ].some(
                  item =>

                    item.slotKey ===
                      slotKey &&

                    item.section ===
                      data.section

                );


              if (!exists) {

                slotMap[
                  code
                ].push({

                  slotKey,

                  section:
                    data.section ||
                    "-",

                  schemeType:
                    data.schemeType ||
                    "",

                  schemeValue:
                    data.schemeValue ||
                    ""

                });

              }

            }
          );

        });


        setTimetableSlots(
          slotMap
        );

      } catch (error) {

        console.error(
          "Timetable Error:",
          error
        );


        setTimetableSlots(
          {}
        );

      }

    };


  /* =========================================================
     SESSION OPTIONS
  ========================================================= */

  const sessionOptions =
    useMemo(() => {

      if (
        !attendanceDoc?.sessions
      ) {

        return [];

      }


      return Object.keys(
        attendanceDoc.sessions
      );

    }, [
      attendanceDoc
    ]);


  /* =========================================================
     SUBJECT REPORTS
  ========================================================= */

  const subjectReports =
    useMemo(() => {

      if (
        !attendanceDoc ||
        !selectedSession
      ) {

        return [];

      }


      const subjects =
        attendanceDoc
          ?.sessions
          ?.[selectedSession]
          ?.subjects ||
        {};


      return Object.entries(
        subjects
      ).map(
        ([
          subjectCode,
          subject
        ]) => {

          let records =
            Array.isArray(
              subject.attendance
            )
              ? [
                  ...subject.attendance
                ]
              : [];


          /* Date From */

          if (
            fromDate
          ) {

            records =
              records.filter(
                record =>
                  String(
                    record.date ||
                    ""
                  ) >=
                  fromDate
              );

          }


          /* Date To */

          if (
            toDate
          ) {

            records =
              records.filter(
                record =>
                  String(
                    record.date ||
                    ""
                  ) <=
                  toDate
              );

          }


          /* Status */

          if (
            selectedStatus !==
            "ALL"
          ) {

            records =
              records.filter(
                record =>
                  normalize(
                    record.status
                  ) ===
                  normalize(
                    selectedStatus
                  )
              );

          }


          const present =
            records.filter(
              record =>
                normalize(
                  record.status
                ) ===
                "present"
            ).length;


          const absent =
            records.filter(
              record =>
                normalize(
                  record.status
                ) ===
                "absent"
            ).length;


          const total =
            records.length;


          const percent =
            total
              ? (
                  (
                    present /
                    total
                  ) *
                  100
                ).toFixed(2)
              : "0.00";


          let attendanceStatus =
            "Short";


          if (
            Number(
              percent
            ) >=
            LOW_LIMIT
          ) {

            attendanceStatus =
              "Good";

          } else if (
            Number(
              percent
            ) >=
            AVERAGE_LIMIT
          ) {

            attendanceStatus =
              "Average";

          }


          return {

            subjectCode,

            subjectName:
              subject.subjectName ||
              subjectCode,

            facultyName:
              subject.facultyName ||
              "-",

            section:
              subject.section ||
              records[0]?.section ||
              "-",

            total,

            present,

            absent,

            percent,

            status:
              attendanceStatus,

            records,

            slots:
              timetableSlots[
                subjectCode
              ] ||
              []

          };

        }
      );

    }, [

      attendanceDoc,

      selectedSession,

      selectedStatus,

      fromDate,

      toDate,

      timetableSlots

    ]);


  /* =========================================================
     SUBJECT FILTER
  ========================================================= */

  const filteredSubjects =
    useMemo(() => {

      if (
        selectedSubject ===
        "ALL"
      ) {

        return subjectReports;

      }


      return subjectReports.filter(
        subject =>
          subject.subjectCode ===
          selectedSubject
      );

    }, [

      subjectReports,

      selectedSubject

    ]);


  /* =========================================================
     DETAILED SUMMARY
  ========================================================= */

  const summary =
    useMemo(() => {

      const total =
        filteredSubjects.reduce(
          (sum, subject) =>
            sum +
            subject.total,
          0
        );


      const present =
        filteredSubjects.reduce(
          (sum, subject) =>
            sum +
            subject.present,
          0
        );


      const absent =
        filteredSubjects.reduce(
          (sum, subject) =>
            sum +
            subject.absent,
          0
        );


      const percent =
        total
          ? (
              (
                present /
                total
              ) *
              100
            ).toFixed(2)
          : "0.00";


      return {

        total,

        present,

        absent,

        percent,

        goodSubjects:
          filteredSubjects.filter(
            subject =>
              Number(
                subject.percent
              ) >=
              LOW_LIMIT
          ).length,

        averageSubjects:
          filteredSubjects.filter(
            subject =>

              Number(
                subject.percent
              ) >=
                AVERAGE_LIMIT &&

              Number(
                subject.percent
              ) <
                LOW_LIMIT

          ).length,

        shortSubjects:
          filteredSubjects.filter(
            subject =>
              Number(
                subject.percent
              ) <
              AVERAGE_LIMIT
          ).length

      };

    }, [
      filteredSubjects
    ]);


  /* =========================================================
     STUDENT SUMMARY
  ========================================================= */

  const getStudentSummary =
    async student => {

      const att =
        await findAttendanceDocument(
          student
        );


      if (!att) {

        return {

          total: 0,

          present: 0,

          absent: 0,

          percent:
            "0.00"

        };

      }


      const allSessions =
        att.sessions ||
        {};


      let sessionEntries =
        Object.entries(
          allSessions
        );


      /*
       * When admin selects a Session,
       * calculate list summary for only that session.
       */

      if (
        filters.session
      ) {

        sessionEntries =
          sessionEntries.filter(
            ([sessionKey]) =>
              sessionKey ===
              filters.session
          );

      }


      let total = 0;

      let present = 0;

      let absent = 0;


      sessionEntries.forEach(
        ([, session]) => {

          Object.values(
            session.subjects ||
            {}
          ).forEach(
            subject => {

              const records =
                Array.isArray(
                  subject.attendance
                )
                  ? subject.attendance
                  : [];


              total +=
                records.length;


              present +=
                records.filter(
                  record =>
                    normalize(
                      record.status
                    ) ===
                    "present"
                ).length;


              absent +=
                records.filter(
                  record =>
                    normalize(
                      record.status
                    ) ===
                    "absent"
                ).length;

            }
          );

        }
      );


      return {

        total,

        present,

        absent,

        percent:
          total
            ? (
                (
                  present /
                  total
                ) *
                100
              ).toFixed(2)
            : "0.00"

      };

    };


  /* =========================================================
     LOAD ALL STUDENT SUMMARIES
  ========================================================= */

  useEffect(() => {

    const loadSummaries =
      async () => {

        if (
          !students.length
        ) {

          setStudentSummaryMap(
            {}
          );

          return;

        }


        setSummariesLoading(
          true
        );


        try {

          const entries =
            await Promise.all(

              students.map(
                async student => {

                  const studentSummary =
                    await getStudentSummary(
                      student
                    );


                  return [

                    student.id,

                    studentSummary

                  ];

                }
              )

            );


          setStudentSummaryMap(

            Object.fromEntries(
              entries
            )

          );

        } catch (error) {

          console.error(
            "Summary Error:",
            error
          );

        } finally {

          setSummariesLoading(
            false
          );

        }

      };


    if (
      studentsLoaded
    ) {

      loadSummaries();

    }

  }, [

    students,

    studentsLoaded,

    filters.session

  ]);


  /* =========================================================
     FILTER STUDENTS
  ========================================================= */

  const filteredStudents =
    useMemo(() => {

      const text =
        normalize(
          studentSearch
        );


      let list =
        students.filter(
          student => {

            /* =============================================
               SESSION
            ============================================= */

            const sessionMatch =

              !filters.session ||

              normalize(
                student.session
              ) ===
              normalize(
                filters.session
              );


            /* =============================================
               SEMESTER / YEAR
            ============================================= */

            const semesterMatch =

              !filters.semesterOrYear ||

              normalize(
                student.semesterOrYear ||
                student.schemeValue ||
                student.semester ||
                student.year
              ) ===
              normalize(
                filters.semesterOrYear
              );


            /* =============================================
               SECTION
            ============================================= */

            const sectionMatch =

              !filters.section ||

              normalize(
                student.section
              ) ===
              normalize(
                filters.section
              );


            /* =============================================
               SEARCH
            ============================================= */

            const searchMatch =

              !text ||

              [

                student.name,

                student.studentName,

                student.rollNumber,

                student.registrationCode,

                student.registrationNumber,

                student.email,

                student.mobile,

                student.phone,

                student.session,

                student.semesterOrYear,

                student.section

              ]

                .join(" ")

                .toLowerCase()

                .includes(
                  text
                );


            /* =============================================
               ATTENDANCE CATEGORY
            ============================================= */

            const studentSummary =
              studentSummaryMap[
                student.id
              ];


            let attendanceMatch =
              true;


            if (
              attendanceFilter !==
              "ALL"
            ) {

              /*
               * Wait for calculated summary.
               */

              if (
                !studentSummary
              ) {

                attendanceMatch =
                  false;

              } else {

                const percentage =
                  Number(
                    studentSummary.percent ||
                    0
                  );


                if (
                  attendanceFilter ===
                  "GOOD"
                ) {

                  attendanceMatch =
                    percentage >=
                    LOW_LIMIT;

                }


                if (
                  attendanceFilter ===
                  "AVERAGE"
                ) {

                  attendanceMatch =

                    percentage >=
                      AVERAGE_LIMIT &&

                    percentage <
                      LOW_LIMIT;

                }


                if (
                  attendanceFilter ===
                  "SHORT"
                ) {

                  attendanceMatch =
                    percentage <
                    AVERAGE_LIMIT;

                }

              }

            }


            return (

              sessionMatch &&

              semesterMatch &&

              sectionMatch &&

              searchMatch &&

              attendanceMatch

            );

          }
        );


      /* =====================================================
         SORTING
      ===================================================== */

      list = [
        ...list
      ];


      if (
        sortBy ===
        "name_asc"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.name ||
              a.studentName ||
              ""
            ).localeCompare(
              String(
                b.name ||
                b.studentName ||
                ""
              )
            )
        );

      }


      if (
        sortBy ===
        "name_desc"
      ) {

        list.sort(
          (a, b) =>
            String(
              b.name ||
              b.studentName ||
              ""
            ).localeCompare(
              String(
                a.name ||
                a.studentName ||
                ""
              )
            )
        );

      }


      if (
        sortBy ===
        "roll_asc"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.rollNumber ||
              ""
            ).localeCompare(
              String(
                b.rollNumber ||
                ""
              ),
              undefined,
              {
                numeric: true
              }
            )
        );

      }


      if (
        sortBy ===
        "attendance_high"
      ) {

        list.sort(
          (a, b) =>

            Number(
              studentSummaryMap[
                b.id
              ]?.percent ||
              0
            ) -

            Number(
              studentSummaryMap[
                a.id
              ]?.percent ||
              0
            )

        );

      }


      if (
        sortBy ===
        "attendance_low"
      ) {

        list.sort(
          (a, b) =>

            Number(
              studentSummaryMap[
                a.id
              ]?.percent ||
              0
            ) -

            Number(
              studentSummaryMap[
                b.id
              ]?.percent ||
              0
            )

        );

      }


      return list;

    }, [

      students,

      studentSearch,

      filters.session,

      filters.semesterOrYear,

      filters.section,

      attendanceFilter,

      sortBy,

      studentSummaryMap

    ]);


  /* =========================================================
     FILTERED STUDENT STATISTICS
  ========================================================= */

  const filteredStudentStatistics =
    useMemo(() => {

      let good = 0;

      let average = 0;

      let short = 0;


      filteredStudents.forEach(
        student => {

          const percent =
            Number(
              studentSummaryMap[
                student.id
              ]?.percent ||
              0
            );


          if (
            percent >=
            LOW_LIMIT
          ) {

            good++;

          } else if (
            percent >=
            AVERAGE_LIMIT
          ) {

            average++;

          } else {

            short++;

          }

        }
      );


      return {

        total:
          filteredStudents.length,

        good,

        average,

        short

      };

    }, [

      filteredStudents,

      studentSummaryMap

    ]);


  /* =========================================================
     EXPORT STUDENT LIST
  ========================================================= */

  const exportStudentListCSV =
    () => {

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
          "No student data available for export."
        );

        return;

      }


      const rows = [

        [

          "Student Name",

          "Roll Number",

          "Registration Number",

          "Email",

          "Mobile",

          "College",

          "Department",

          "Branch",

          "Session",

          "Semester / Year",

          "Section",

          "Total Classes",

          "Present",

          "Absent",

          "Attendance %",

          "Status"

        ]

      ];


      filteredStudents.forEach(
        student => {

          const sm =
            studentSummaryMap[
              student.id
            ] || {

              total: 0,

              present: 0,

              absent: 0,

              percent:
                "0.00"

            };


          const percent =
            Number(
              sm.percent ||
              0
            );


          const status =

            percent >=
            LOW_LIMIT

              ? "Good"

              : percent >=
                AVERAGE_LIMIT

                ? "Average"

                : "Short";


          rows.push([

            student.name ||
            student.studentName ||
            "",

            student.rollNumber ||
            "",

            student.registrationCode ||
            student.registrationNumber ||
            "",

            student.email ||
            "",

            student.mobile ||
            student.phone ||
            "",

            student.collegeName ||
            "",

            student.departmentName ||
            "",

            student.branchName ||
            "",

            student.session ||
            "",

            `${
              student.academicMode ||
              filters.academicMode ||
              ""
            } ${
              student.semesterOrYear ||
              ""
            }`.trim(),

            student.section ||
            "",

            sm.total,

            sm.present,

            sm.absent,

            `${sm.percent}%`,

            status

          ]);

        }
      );


      const csv =
        rows

          .map(
            row =>
              row
                .map(
                  value =>
                    `"${String(
                      value ??
                      ""
                    ).replace(
                      /"/g,
                      '""'
                    )}"`
                )
                .join(",")
          )

          .join("\n");


      const blob =
        new Blob(
          [
            "\uFEFF" +
            csv
          ],
          {
            type:
              "text/csv;charset=utf-8;"
          }
        );


      const url =
        window.URL.createObjectURL(
          blob
        );


      const link =
        document.createElement(
          "a"
        );


      link.href =
        url;


      link.download =
        "Student_Attendance_Summary.csv";


      link.click();


      window.URL.revokeObjectURL(
        url
      );

    };


  /* =========================================================
     EXPORT DETAILED REPORT
  ========================================================= */

  const exportCSV = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;

    }


    if (
      !selectedStudent ||
      !filteredSubjects.length
    ) {

      alert(
        "No attendance data to export."
      );

      return;

    }


    const rows = [

      [

        "Student Name",

        "Roll Number",

        "Registration Number",

        "Session",

        "Subject",

        "Subject Code",

        "Faculty",

        "Date",

        "Slot",

        "Section",

        "Status",

        "Marked By",

        "Marked At"

      ]

    ];


    filteredSubjects.forEach(
      subject => {

        subject.records.forEach(
          record => {

            rows.push([

              selectedStudent.name ||
              selectedStudent.studentName ||
              "",

              selectedStudent.rollNumber ||
              "",

              selectedStudent.registrationCode ||
              selectedStudent.registrationNumber ||
              "",

              selectedSession,

              subject.subjectName,

              subject.subjectCode,

              subject.facultyName,

              record.date ||
              "",

              record.slot ||
              "",

              record.section ||
              subject.section ||
              "",

              record.status ||
              "",

              record.markedByName ||
              "",

              record.markedAt ||
              ""

            ]);

          }
        );

      }
    );


    const csv =
      rows

        .map(
          row =>
            row
              .map(
                value =>
                  `"${String(
                    value ??
                    ""
                  ).replace(
                    /"/g,
                    '""'
                  )}"`
              )
              .join(",")
        )

        .join("\n");


    const blob =
      new Blob(
        [
          "\uFEFF" +
          csv
        ],
        {
          type:
            "text/csv;charset=utf-8;"
        }
      );


    const url =
      window.URL.createObjectURL(
        blob
      );


    const link =
      document.createElement(
        "a"
      );


    link.href =
      url;


    link.download =
      `attendance_${
        selectedStudent.rollNumber ||
        selectedStudent.uid ||
        "student"
      }.csv`;


    link.click();


    window.URL.revokeObjectURL(
      url
    );

  };


  /* =========================================================
     PRINT REPORT
  ========================================================= */

  const printReport = () => {

    if (!canPrint) {

      alert(
        "You do not have Print permission."
      );

      return;

    }


    window.print();

  };


  /* =========================================================
     PIE CHART
  ========================================================= */

  const piePresent =
    Number(
      summary.percent ||
      0
    );


  const pieAbsent =
    Math.max(
      100 -
      piePresent,
      0
    );


  /* =========================================================
     PERMISSION / AUTH LOADING
  ========================================================= */

  if (
    permissionLoading ||
    currentUserLoading ||
    !authReady
  ) {

    return (

      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          height:
            "80vh"
        }}
      >

        <h5>
          Loading permissions and user data...
        </h5>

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
              Student
            </li>

            <li className="breadcrumb-item active">
              Student Attendance Report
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
          PAGE CSS
      ===================================================== */}

      <style>

        {`

          .attendance-page {
            font-size: 13px;
          }

          .attendance-filter-card {
            border: 1px solid #e5e7eb;
            background: #ffffff;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 3px 12px rgba(0,0,0,0.05);
          }

          .attendance-filter-header {
            background: #f8fafc;
            padding: 14px 18px;
            border-bottom: 1px solid #e5e7eb;
          }

          .attendance-filter-header h5 {
            margin: 0;
            font-size: 15px;
            font-weight: 700;
          }

          .filter-label {
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 6px;
            color: #374151;
          }

          .filter-control {
            height: 39px;
            font-size: 13px;
          }

          .filter-disabled {
            background: #f3f4f6;
          }

          .erp-card {
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            box-shadow: 0 3px 12px rgba(0,0,0,0.04);
            background: #fff;
          }

          .summary-box {
            border-radius: 8px;
            padding: 16px;
            border: 1px solid #e5e7eb;
            background: #fff;
            height: 100%;
          }

          .summary-box small {
            color: #6b7280;
            font-weight: 600;
          }

          .summary-box h4 {
            margin: 5px 0 0 0;
            font-weight: 700;
          }

          .summary-total {
            border-left: 4px solid #2563eb;
          }

          .summary-good {
            border-left: 4px solid #16a34a;
          }

          .summary-average {
            border-left: 4px solid #f59e0b;
          }

          .summary-short {
            border-left: 4px solid #dc2626;
          }

          .status-good {
            background: #dcfce7 !important;
            color: #166534 !important;
            padding: 6px 10px;
          }

          .status-average {
            background: #fef3c7 !important;
            color: #92400e !important;
            padding: 6px 10px;
          }

          .status-short {
            background: #fee2e2 !important;
            color: #991b1b !important;
            padding: 6px 10px;
          }

          .student-table thead th {
            white-space: nowrap;
            vertical-align: middle;
            background: #f8fafc;
            font-size: 12px;
          }

          .student-table tbody td {
            vertical-align: middle;
            font-size: 12px;
          }

          .student-name {
            font-weight: 700;
            color: #111827;
          }

          .student-sub-text {
            font-size: 11px;
            color: #6b7280;
          }

          .filter-divider {
            border-top: 1px solid #e5e7eb;
            margin: 14px 0;
          }

          .slot-wrap {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            justify-content: center;
          }

          .slot-chip {
            background: #f4f0ff;
            color: #4b2aad;
            border: 1px solid #d8c9ff;
            border-radius: 15px;
            padding: 4px 8px;
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
          }

          .slot-chip span {
            color: #111827;
            margin-left: 3px;
            font-weight: 500;
          }

          .pie-box {
            width: 190px;
            height: 190px;
            border-radius: 50%;
            margin: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
          }

          .pie-inner {
            width: 105px;
            height: 105px;
            background: white;
            border-radius: 50%;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            box-shadow: inset 0 0 0 1px #e5e7eb;
          }

          .active-filter-badge {
            font-size: 11px;
            padding: 6px 9px;
          }


          .attendance-page .table-responsive {
            width: 100%;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }

          .attendance-page .table-responsive table {
            min-width: 760px;
          }

          .attendance-page .student-table {
            min-width: 1120px !important;
          }

          .attendance-page .card-header .d-flex,
          .attendance-filter-header .d-flex {
            gap: 8px;
          }

          .attendance-action-wrap {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            align-items: center;
          }

          @media (max-width: 767.98px) {

            .attendance-page {
              font-size: 12px;
            }

            .attendance-filter-header {
              padding: 12px;
            }

            .attendance-filter-header .d-flex {
              align-items: stretch !important;
            }

            .attendance-filter-header .d-flex > div {
              width: 100%;
            }

            .attendance-filter-header button {
              margin-top: 4px;
              margin-bottom: 4px;
            }

            .attendance-page .card-header .d-flex {
              align-items: flex-start !important;
            }

            .attendance-page .card-header .no-print {
              width: 100%;
              display: flex;
              flex-wrap: wrap;
              gap: 8px;
              margin-top: 8px;
            }

            .attendance-page .card-header .no-print .btn {
              flex: 1 1 130px;
              margin-right: 0 !important;
            }

            .summary-box {
              padding: 12px;
            }

            .pie-box {
              width: 165px;
              height: 165px;
            }

            .pie-inner {
              width: 92px;
              height: 92px;
            }

            .active-filter-badge {
              display: inline-block;
              margin-bottom: 5px;
              white-space: normal;
            }

          }

          @media print {

            .no-print {
              display: none !important;
            }

            .card,
            .erp-card {
              box-shadow: none !important;
            }

            body {
              background: white !important;
            }

          }

        `}

      </style>


      <div className="attendance-page">


        {/* =====================================================
            PAGE HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Student
            </li>

            <li className="breadcrumb-item active">
              Student Attendance Report
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              COLLEGE SCOPE / ERROR
          ===================================================== */}

          {!isSuperAdmin &&
            currentUserCollegeId && (

            <div className="row gutters no-print">

              <div className="col-12">

                <div className="alert alert-info">

                  Showing attendance data only for{" "}

                  <strong>

                    {
                      colleges.find(
                        item =>
                          item.id ===
                          currentUserCollegeId
                      )?.name ||
                      currentERPUser?.collegeName ||
                      "your assigned college"
                    }

                  </strong>

                  .

                </div>

              </div>

            </div>

          )}


          {scopeError && (

            <div className="row gutters no-print">

              <div className="col-12">

                <div className="alert alert-danger">

                  {scopeError}

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              ADMIN FILTER PANEL
          ===================================================== */}

          {isAdmin && (

            <div className="row gutters no-print">

              <div className="col-xl-12">

                <div className="attendance-filter-card mb-3">


                  {/* Header */}

                  <div className="attendance-filter-header">

                    <div className="d-flex justify-content-between align-items-center flex-wrap">

                      <div>

                        <h5>
                          Search & Filter Students
                        </h5>

                        <small className="text-muted">

                          Select academic hierarchy to view attendance records.

                        </small>

                      </div>


                      <div>

                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm me-2"
                          onClick={
                            clearAllFilters
                          }
                        >
                          Clear All
                        </button>


                        {canExport && (

                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            disabled={
                              filteredStudents.length ===
                              0
                            }
                            onClick={
                              exportStudentListCSV
                            }
                          >
                            Export Students
                          </button>

                        )}

                      </div>

                    </div>

                  </div>


                  <div className="card-body">


                    {/* =================================================
                        ACADEMIC FILTER ROW 1
                    ================================================= */}

                    <div className="row">


                      {/* College */}

                      <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          College
                        </label>


                        {isSuperAdmin ? (

                          <select
                            className="form-control filter-control"
                            value={
                              filters.collegeId
                            }
                            onChange={e =>
                              handleCollegeChange(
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
                            className="form-control filter-control"
                            value={
                              colleges.find(
                                item =>
                                  item.id ===
                                  currentUserCollegeId
                              )?.name ||
                              currentERPUser?.collegeName ||
                              ""
                            }
                            readOnly
                          />

                        )}

                      </div>


                      {/* Department */}

                      <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Department
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            filters.departmentId
                          }
                          disabled={
                            !filters.collegeId
                          }
                          onChange={e =>
                            handleDepartmentChange(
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


                      {/* Branch */}

                      <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Branch
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            filters.branchId
                          }
                          disabled={
                            !filters.departmentId
                          }
                          onChange={e =>
                            handleBranchChange(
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


                      {/* Session */}

                      <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Session
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            filters.session
                          }
                          disabled={
                            !filters.branchId
                          }
                          onChange={e =>
                            handleSessionChange(
                              e.target.value
                            )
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


                    {/* =================================================
                        ACADEMIC FILTER ROW 2
                    ================================================= */}

                    <div className="row">


                      {/* Semester / Year */}

                      <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">

                          {filters.academicMode
                            ? `${filters.academicMode} / Semester / Year`
                            : "Semester / Year"
                          }

                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            filters.semesterOrYear
                          }
                          disabled={
                            !filters.departmentId
                          }
                          onChange={e =>
                            handleSemesterChange(
                              e.target.value
                            )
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


                      {/* Section */}

                      <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Section
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            filters.section
                          }
                          disabled={
                            !filters.session
                          }
                          onChange={e =>
                            handleSectionChange(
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


                      {/* Attendance */}

                      <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Attendance Status
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            attendanceFilter
                          }
                          onChange={e =>
                            setAttendanceFilter(
                              e.target.value
                            )
                          }
                        >

                          <option value="ALL">
                            All Status
                          </option>

                          <option value="GOOD">
                            Good (75%+)
                          </option>

                          <option value="AVERAGE">
                            Average (60%-74.99%)
                          </option>

                          <option value="SHORT">
                            Short (&lt; 60%)
                          </option>

                        </select>

                      </div>


                      {/* Sort */}

                      <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                        <label className="filter-label">
                          Sort Students
                        </label>


                        <select
                          className="form-control filter-control"
                          value={
                            sortBy
                          }
                          onChange={e =>
                            setSortBy(
                              e.target.value
                            )
                          }
                        >

                          <option value="name_asc">
                            Name A-Z
                          </option>

                          <option value="name_desc">
                            Name Z-A
                          </option>

                          <option value="roll_asc">
                            Roll Number
                          </option>

                          <option value="attendance_high">
                            Attendance High-Low
                          </option>

                          <option value="attendance_low">
                            Attendance Low-High
                          </option>

                        </select>

                      </div>


                      {/* Search Button */}

                      <div className="col-xl-3 col-lg-3 col-md-12 col-sm-12 mb-3">

                        <label className="filter-label">
                          &nbsp;
                        </label>


                        <button
                          type="button"
                          className="btn btn-primary w-100"
                          style={{
                            height:
                              "39px"
                          }}
                          disabled={
                            !filters.collegeId ||
                            !filters.departmentId ||
                            !filters.branchId ||
                            loading
                          }
                          onClick={
                            fetchStudents
                          }
                        >

                          {loading
                            ? "Loading Students..."
                            : "Load Students"
                          }

                        </button>

                      </div>

                    </div>


                    {/* =================================================
                        SEARCH
                    ================================================= */}

                    <div className="filter-divider" />


                    <div className="row align-items-end">

                      <div className="col-xl-9 col-lg-9 col-md-8 col-sm-12 mb-2">

                        <label className="filter-label">
                          Search Student
                        </label>


                        <div className="input-group">

                          <span className="input-group-text">
                            🔍
                          </span>


                          <input
                            type="text"
                            className="form-control"
                            placeholder="Search by student name, roll number, registration number, email or mobile..."
                            value={
                              studentSearch
                            }
                            onChange={e =>
                              setStudentSearch(
                                e.target.value
                              )
                            }
                          />

                        </div>

                      </div>


                      <div className="col-xl-3 col-lg-3 col-md-4 col-sm-12 mb-2">

                        <div
                          className="border px-3 py-2"
                          style={{
                            background:
                              "#f8fafc",
                            minHeight:
                              "39px"
                          }}
                        >

                          <small className="text-muted">
                            Records
                          </small>

                          <strong className="float-end">

                            {
                              filteredStudents.length
                            }

                            {" / "}

                            {
                              students.length
                            }

                          </strong>

                        </div>

                      </div>

                    </div>


                    {/* =================================================
                        ACTIVE FILTERS
                    ================================================= */}

                    {(filters.collegeId ||
                      filters.departmentId ||
                      filters.branchId ||
                      filters.session ||
                      filters.semesterOrYear ||
                      filters.section ||
                      studentSearch) && (

                      <div className="mt-3">

                        <small className="text-muted me-2">
                          Active Filters:
                        </small>


                        {filters.collegeId && (

                          <span className="badge bg-danger me-1 active-filter-badge">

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

                          <span className="badge bg-info me-1 active-filter-badge">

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

                          <span className="badge bg-secondary me-1 active-filter-badge">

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

                          <span className="badge bg-warning me-1 active-filter-badge">

                            Session:{" "}

                            {
                              filters.session
                            }

                          </span>

                        )}


                        {filters.semesterOrYear && (

                          <span className="badge bg-info me-1 active-filter-badge">

                            {
                              filters.academicMode
                            }{" "}

                            {
                              filters.semesterOrYear
                            }

                          </span>

                        )}


                        {filters.section && (

                          <span className="badge bg-success me-1 active-filter-badge">

                            Section:{" "}

                            {
                              filters.section
                            }

                          </span>

                        )}

                      </div>

                    )}

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              STUDENT SUMMARY CARDS
          ===================================================== */}

          {isAdmin &&
            studentsLoaded && (

            <div className="row gutters no-print">


              <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                <div className="summary-box summary-total">

                  <small>
                    Filtered Students
                  </small>

                  <h4>
                    {
                      filteredStudentStatistics.total
                    }
                  </h4>

                </div>

              </div>


              <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                <div className="summary-box summary-good">

                  <small>
                    Good Attendance
                  </small>

                  <h4 className="text-success">
                    {
                      filteredStudentStatistics.good
                    }
                  </h4>

                </div>

              </div>


              <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                <div className="summary-box summary-average">

                  <small>
                    Average Attendance
                  </small>

                  <h4 className="text-warning">
                    {
                      filteredStudentStatistics.average
                    }
                  </h4>

                </div>

              </div>


              <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                <div className="summary-box summary-short">

                  <small>
                    Short Attendance
                  </small>

                  <h4 className="text-danger">
                    {
                      filteredStudentStatistics.short
                    }
                  </h4>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              STUDENT LIST
          ===================================================== */}

          {isAdmin &&
            studentsLoaded && (

            <div className="row gutters no-print">

              <div className="col-xl-12">

                <div className="card erp-card mb-3">


                  <div className="card-header">

                    <div className="d-flex justify-content-between align-items-center">

                      <div className="card-title mb-0">

                        <u>
                          Students List
                        </u>

                      </div>


                      <div>

                        {summariesLoading && (

                          <span className="badge bg-info me-2">
                            Calculating attendance...
                          </span>

                        )}


                        <span className="badge bg-warning">

                          {
                            filteredStudents.length
                          } Students

                        </span>

                      </div>

                    </div>

                  </div>


                  <div className="card-body">

                    <div className="table-responsive">

                      <table className="table table-bordered table-hover student-table">

                        <thead>

                          <tr>

                            <th>#</th>

                            <th>Student</th>

                            <th>Roll No.</th>

                            <th>Registration</th>

                            <th>Academic Details</th>

                            <th>Section</th>

                            <th>Total</th>

                            <th>Present</th>

                            <th>Absent</th>

                            <th>Attendance</th>

                            <th>Status</th>

                            <th>Action</th>

                          </tr>

                        </thead>


                        <tbody>


                          {loading ? (

                            <tr>

                              <td
                                colSpan="12"
                                className="text-center"
                              >

                                Loading students...

                              </td>

                            </tr>

                          ) : filteredStudents.length ===
                            0 ? (

                            <tr>

                              <td
                                colSpan="12"
                                className="text-center"
                              >

                                No students found for selected filters.

                              </td>

                            </tr>

                          ) : (

                            filteredStudents.map(
                              (
                                student,
                                index
                              ) => {

                                const sm =
                                  studentSummaryMap[
                                    student.id
                                  ] || {

                                    total: 0,

                                    present: 0,

                                    absent: 0,

                                    percent:
                                      "0.00"

                                  };


                                const percentage =
                                  Number(
                                    sm.percent ||
                                    0
                                  );


                                let status =
                                  "Short";


                                let badgeClass =
                                  "status-short";


                                if (
                                  percentage >=
                                  LOW_LIMIT
                                ) {

                                  status =
                                    "Good";

                                  badgeClass =
                                    "status-good";

                                } else if (
                                  percentage >=
                                  AVERAGE_LIMIT
                                ) {

                                  status =
                                    "Average";

                                  badgeClass =
                                    "status-average";

                                }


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

                                      <div className="student-name">

                                        {
                                          student.name ||
                                          student.studentName ||
                                          "-"
                                        }

                                      </div>


                                      <div className="student-sub-text">

                                        {
                                          student.email ||
                                          "-"
                                        }

                                      </div>

                                    </td>


                                    <td>

                                      {
                                        student.rollNumber ||
                                        "-"
                                      }

                                    </td>


                                    <td>

                                      {
                                        student.registrationCode ||
                                        student.registrationNumber ||
                                        "-"
                                      }

                                    </td>


                                    <td>

                                      <div>

                                        <b>
                                          {
                                            student.session ||
                                            "-"
                                          }
                                        </b>

                                      </div>


                                      <small className="text-muted">

                                        {
                                          student.academicMode ||
                                          filters.academicMode ||
                                          ""
                                        }

                                        {" "}

                                        {
                                          student.semesterOrYear ||
                                          "-"
                                        }

                                      </small>

                                    </td>


                                    <td>

                                      {
                                        student.section ||
                                        "-"
                                      }

                                    </td>


                                    <td>
                                      {
                                        sm.total
                                      }
                                    </td>


                                    <td className="text-success fw-bold">

                                      {
                                        sm.present
                                      }

                                    </td>


                                    <td className="text-danger fw-bold">

                                      {
                                        sm.absent
                                      }

                                    </td>


                                    <td>

                                      <strong>

                                        {
                                          sm.percent
                                        }%

                                      </strong>

                                    </td>


                                    <td>

                                      <span
                                        className={`badge ${badgeClass}`}
                                      >
                                        {
                                          status
                                        }
                                      </span>

                                    </td>


                                    <td>

                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() =>
                                          loadStudentReport(
                                            student
                                          )
                                        }
                                      >
                                        View Report
                                      </button>

                                    </td>

                                  </tr>

                                );

                              }
                            )

                          )}

                        </tbody>

                      </table>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              DETAILED REPORT
          ===================================================== */}

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card erp-card">


                {/* Header */}

                <div className="card-header">

                  <div className="d-flex justify-content-between align-items-center flex-wrap">

                    <div className="card-title mb-0">

                      <u>
                        Student Detailed Attendance Report
                      </u>

                    </div>


                    {selectedStudent && (

                      <div className="no-print">

                        {canPrint && (

                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm me-2 mb-1"
                            onClick={
                              printReport
                            }
                          >
                            Print
                          </button>

                        )}


                        {canExport && (

                          <button
                            type="button"
                            className="btn btn-outline-success btn-sm mb-1"
                            onClick={
                              exportCSV
                            }
                          >
                            Export CSV
                          </button>

                        )}

                      </div>

                    )}

                  </div>

                </div>


                <div className="card-body">


                  {!selectedStudent ? (

                    <div className="alert alert-info mb-0">

                      {isAdmin
                        ? "Select a student from the table to view detailed attendance."
                        : "Loading your attendance report..."
                      }

                    </div>

                  ) : (

                    <>


                      {/* =================================================
                          STUDENT + ATTENDANCE SUMMARY
                      ================================================= */}

                      <div className="row mb-3">


                        <div className="col-xl-4 col-lg-4 col-md-12 mb-2">

                          <div className="summary-box">

                            <h5 className="mb-2">

                              {
                                selectedStudent.name ||
                                selectedStudent.studentName ||
                                "-"
                              }

                            </h5>


                            <p className="mb-1">

                              Roll No:{" "}

                              <strong>
                                {
                                  selectedStudent.rollNumber ||
                                  "-"
                                }
                              </strong>

                            </p>


                            <p className="mb-1">

                              Registration:{" "}

                              <strong>

                                {
                                  selectedStudent.registrationCode ||
                                  selectedStudent.registrationNumber ||
                                  "-"
                                }

                              </strong>

                            </p>


                            <p className="mb-1">

                              Session:{" "}

                              <strong>
                                {
                                  selectedSession ||
                                  "-"
                                }
                              </strong>

                            </p>


                            <p className="mb-0">

                              Section:{" "}

                              <strong>
                                {
                                  selectedStudent.section ||
                                  "-"
                                }
                              </strong>

                            </p>

                          </div>

                        </div>


                        <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                          <div className="summary-box text-center">

                            <small>
                              Total Classes
                            </small>

                            <h4>
                              {
                                summary.total
                              }
                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                          <div className="summary-box text-center">

                            <small>
                              Present
                            </small>

                            <h4 className="text-success">

                              {
                                summary.present
                              }

                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                          <div className="summary-box text-center">

                            <small>
                              Absent
                            </small>

                            <h4 className="text-danger">

                              {
                                summary.absent
                              }

                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                          <div className="summary-box text-center">

                            <small>
                              Attendance %
                            </small>

                            <h4
                              className={
                                Number(
                                  summary.percent
                                ) >=
                                LOW_LIMIT
                                  ? "text-success"
                                  : "text-danger"
                              }
                            >

                              {
                                summary.percent
                              }%

                            </h4>

                          </div>

                        </div>

                      </div>


                      {!attendanceDoc ? (

                        <div className="alert alert-warning">

                          No attendance record found for this student.

                        </div>

                      ) : (

                        <>


                          {/* =================================================
                              DETAILED FILTERS
                          ================================================= */}

                          <div className="row mb-3 no-print">


                            {/* Session */}

                            <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                              <label className="filter-label">
                                Attendance Session
                              </label>


                              <select
                                className="form-control"
                                value={
                                  selectedSession
                                }
                                onChange={async e => {

                                  const newSession =
                                    e.target.value;


                                  setSelectedSession(
                                    newSession
                                  );


                                  setSelectedSubject(
                                    "ALL"
                                  );


                                  await loadTimetableSlots(

                                    selectedStudent,

                                    attendanceDoc,

                                    newSession

                                  );

                                }}
                              >

                                {sessionOptions.map(
                                  session => (

                                    <option
                                      key={
                                        session
                                      }
                                      value={
                                        session
                                      }
                                    >
                                      {
                                        session
                                      }
                                    </option>

                                  )
                                )}

                              </select>

                            </div>


                            {/* Subject */}

                            <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                              <label className="filter-label">
                                Subject
                              </label>


                              <select
                                className="form-control"
                                value={
                                  selectedSubject
                                }
                                onChange={e =>
                                  setSelectedSubject(
                                    e.target.value
                                  )
                                }
                              >

                                <option value="ALL">
                                  All Subjects
                                </option>


                                {subjectReports.map(
                                  subject => (

                                    <option
                                      key={
                                        subject.subjectCode
                                      }
                                      value={
                                        subject.subjectCode
                                      }
                                    >

                                      {
                                        subject.subjectName
                                      }

                                      {" ("}

                                      {
                                        subject.subjectCode
                                      }

                                      {")"}

                                    </option>

                                  )
                                )}

                              </select>

                            </div>


                            {/* Status */}

                            <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                              <label className="filter-label">
                                Attendance Status
                              </label>


                              <select
                                className="form-control"
                                value={
                                  selectedStatus
                                }
                                onChange={e =>
                                  setSelectedStatus(
                                    e.target.value
                                  )
                                }
                              >

                                <option value="ALL">
                                  All
                                </option>

                                <option value="present">
                                  Present
                                </option>

                                <option value="absent">
                                  Absent
                                </option>

                              </select>

                            </div>


                            {/* From */}

                            <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                              <label className="filter-label">
                                From Date
                              </label>


                              <input
                                type="date"
                                className="form-control"
                                value={
                                  fromDate
                                }
                                onChange={e =>
                                  setFromDate(
                                    e.target.value
                                  )
                                }
                              />

                            </div>


                            {/* To */}

                            <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                              <label className="filter-label">
                                To Date
                              </label>


                              <input
                                type="date"
                                className="form-control"
                                value={
                                  toDate
                                }
                                onChange={e =>
                                  setToDate(
                                    e.target.value
                                  )
                                }
                              />

                            </div>

                          </div>


                          {/* =================================================
                              ANALYSIS
                          ================================================= */}

                          <div className="row mb-4">


                            {/* Chart */}

                            <div className="col-xl-5 col-lg-5 col-md-12 mb-3">

                              <div className="card erp-card h-100">

                                <div className="card-header">

                                  <div className="card-title">
                                    Attendance Analysis
                                  </div>

                                </div>


                                <div className="card-body text-center">

                                  <div
                                    className="pie-box"
                                    style={{

                                      background:
                                        `conic-gradient(
                                          #22c55e 0 ${piePresent}%,
                                          #ef4444 ${piePresent}% 100%
                                        )`

                                    }}
                                  >

                                    <div className="pie-inner">

                                      <strong>
                                        {
                                          summary.percent
                                        }%
                                      </strong>

                                      <small>
                                        Present
                                      </small>

                                    </div>

                                  </div>


                                  <div className="mt-3">

                                    <span className="badge bg-success me-2">

                                      Present{" "}

                                      {
                                        piePresent.toFixed(
                                          2
                                        )
                                      }%

                                    </span>


                                    <span className="badge bg-danger">

                                      Absent{" "}

                                      {
                                        pieAbsent.toFixed(
                                          2
                                        )
                                      }%

                                    </span>

                                  </div>

                                </div>

                              </div>

                            </div>


                            {/* Subject Status */}

                            <div className="col-xl-7 col-lg-7 col-md-12 mb-3">

                              <div className="card erp-card h-100">

                                <div className="card-header">

                                  <div className="card-title">
                                    Subject Status
                                  </div>

                                </div>


                                <div className="card-body">

                                  <div className="row">


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-success mb-0">

                                        Good Subjects:

                                        {" "}

                                        <strong>
                                          {
                                            summary.goodSubjects
                                          }
                                        </strong>

                                      </div>

                                    </div>


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-warning mb-0">

                                        Average:

                                        {" "}

                                        <strong>
                                          {
                                            summary.averageSubjects
                                          }
                                        </strong>

                                      </div>

                                    </div>


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-danger mb-0">

                                        Short Subjects:

                                        {" "}

                                        <strong>
                                          {
                                            summary.shortSubjects
                                          }
                                        </strong>

                                      </div>

                                    </div>

                                  </div>


                                  <hr />


                                  <p className="mb-2">

                                    Minimum Required Attendance:

                                    {" "}

                                    <strong>
                                      {
                                        LOW_LIMIT
                                      }%
                                    </strong>

                                  </p>


                                  <p className="mb-0">

                                    Current Status:

                                    {" "}

                                    <strong
                                      className={
                                        Number(
                                          summary.percent
                                        ) >=
                                        LOW_LIMIT
                                          ? "text-success"
                                          : "text-danger"
                                      }
                                    >

                                      {Number(
                                        summary.percent
                                      ) >=
                                      LOW_LIMIT
                                        ? "Eligible / Safe"
                                        : "Attendance Short"
                                      }

                                    </strong>

                                  </p>

                                </div>

                              </div>

                            </div>

                          </div>


                          {/* =================================================
                              SUBJECT WISE TABLE
                          ================================================= */}

                          <h6>
                            <u>
                              Subject-wise Attendance Report
                            </u>
                          </h6>


                          <div className="table-responsive mb-4">

                            <table className="table table-bordered text-center">

                              <thead>

                                <tr>

                                  <th>#</th>

                                  <th>Subject</th>

                                  <th>Code</th>

                                  <th>Faculty</th>

                                  <th>Section</th>

                                  <th>Timetable Slots</th>

                                  <th>Total</th>

                                  <th>Present</th>

                                  <th>Absent</th>

                                  <th>%</th>

                                  <th>Status</th>

                                </tr>

                              </thead>


                              <tbody>


                                {filteredSubjects.length ===
                                  0 ? (

                                  <tr>

                                    <td
                                      colSpan="11"
                                    >
                                      No attendance data found.
                                    </td>

                                  </tr>

                                ) : (

                                  filteredSubjects.map(
                                    (
                                      subject,
                                      index
                                    ) => (

                                      <tr
                                        key={
                                          subject.subjectCode
                                        }
                                      >

                                        <td>
                                          {index + 1}
                                        </td>


                                        <td className="text-start">

                                          {
                                            subject.subjectName
                                          }

                                        </td>


                                        <td>

                                          {
                                            subject.subjectCode
                                          }

                                        </td>


                                        <td>

                                          {
                                            subject.facultyName
                                          }

                                        </td>


                                        <td>

                                          {
                                            subject.section
                                          }

                                        </td>


                                        <td
                                          style={{
                                            minWidth:
                                              "260px"
                                          }}
                                        >

                                          <div className="slot-wrap">

                                            {subject.slots.length ===
                                              0 ? (

                                              "-"

                                            ) : (

                                              subject.slots.map(
                                                (
                                                  slot,
                                                  slotIndex
                                                ) => (

                                                  <div
                                                    className="slot-chip"
                                                    key={
                                                      slotIndex
                                                    }
                                                  >

                                                    {
                                                      slot.slotKey
                                                    }

                                                    <span>

                                                      Sec:{" "}

                                                      {
                                                        slot.section
                                                      }

                                                    </span>

                                                  </div>

                                                )
                                              )

                                            )}

                                          </div>

                                        </td>


                                        <td>
                                          {
                                            subject.total
                                          }
                                        </td>


                                        <td className="text-success">

                                          {
                                            subject.present
                                          }

                                        </td>


                                        <td className="text-danger">

                                          {
                                            subject.absent
                                          }

                                        </td>


                                        <td>

                                          {
                                            subject.percent
                                          }%

                                        </td>


                                        <td>

                                          <span
                                            className={`badge ${
                                              subject.status ===
                                              "Good"
                                                ? "status-good"
                                                : subject.status ===
                                                  "Average"
                                                  ? "status-average"
                                                  : "status-short"
                                            }`}
                                          >

                                            {
                                              subject.status
                                            }

                                          </span>

                                        </td>

                                      </tr>

                                    )
                                  )

                                )}

                              </tbody>

                            </table>

                          </div>


                          {/* =================================================
                              DAILY DETAILS
                          ================================================= */}

                          <h6>
                            <u>
                              Daily Attendance Details
                            </u>
                          </h6>


                          {filteredSubjects.map(
                            subject => (

                              <div
                                className="mb-4"
                                key={
                                  subject.subjectCode
                                }
                              >

                                <div className="d-flex justify-content-between align-items-center mb-2">

                                  <strong>

                                    {
                                      subject.subjectName
                                    }

                                    {" ("}

                                    {
                                      subject.subjectCode
                                    }

                                    {")"}

                                  </strong>


                                  <span
                                    className={`badge ${
                                      subject.status ===
                                      "Good"
                                        ? "status-good"
                                        : subject.status ===
                                          "Average"
                                          ? "status-average"
                                          : "status-short"
                                    }`}
                                  >

                                    {
                                      subject.percent
                                    }%

                                  </span>

                                </div>


                                <div className="table-responsive">

                                  <table className="table table-bordered table-sm text-center">

                                    <thead>

                                      <tr>

                                        <th>#</th>

                                        <th>Date</th>

                                        <th>Slot</th>

                                        <th>Section</th>

                                        <th>Status</th>

                                        <th>Marked By</th>

                                        <th>Marked At</th>

                                      </tr>

                                    </thead>


                                    <tbody>


                                      {subject.records.length ===
                                        0 ? (

                                        <tr>

                                          <td
                                            colSpan="7"
                                          >
                                            No attendance records found.
                                          </td>

                                        </tr>

                                      ) : (

                                        [...subject.records]

                                          .sort(
                                            (
                                              a,
                                              b
                                            ) =>
                                              String(
                                                b.date ||
                                                ""
                                              ).localeCompare(
                                                String(
                                                  a.date ||
                                                  ""
                                                )
                                              )
                                          )

                                          .map(
                                            (
                                              record,
                                              index
                                            ) => (

                                              <tr
                                                key={
                                                  `${record.date}_${record.slot}_${index}`
                                                }
                                              >

                                                <td>
                                                  {index + 1}
                                                </td>


                                                <td>
                                                  {
                                                    record.date ||
                                                    "-"
                                                  }
                                                </td>


                                                <td>
                                                  {
                                                    record.slot ||
                                                    "-"
                                                  }
                                                </td>


                                                <td>

                                                  {
                                                    record.section ||
                                                    subject.section ||
                                                    "-"
                                                  }

                                                </td>


                                                <td>

                                                  <span
                                                    className={`badge ${
                                                      normalize(
                                                        record.status
                                                      ) ===
                                                      "present"
                                                        ? "bg-success"
                                                        : "bg-danger"
                                                    }`}
                                                  >

                                                    {normalize(
                                                      record.status
                                                    ) ===
                                                    "present"
                                                      ? "Present"
                                                      : "Absent"
                                                    }

                                                  </span>

                                                </td>


                                                <td>

                                                  {
                                                    record.markedByName ||
                                                    "-"
                                                  }

                                                </td>


                                                <td>

                                                  {record.markedAt
                                                    ? new Date(
                                                        record.markedAt
                                                      ).toLocaleString()
                                                    : "-"
                                                  }

                                                </td>

                                              </tr>

                                            )
                                          )

                                      )}

                                    </tbody>

                                  </table>

                                </div>

                              </div>

                            )
                          )}

                        </>

                      )}

                    </>

                  )}

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

    </div>

  );

};


export default StudentAttendanceReport;
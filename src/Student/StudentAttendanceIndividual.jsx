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

import { db } from "../firebase/firebase";

import {
  uid,
  roles,
  initAuthUser
} from "../Login/AuthUser";


export const StudentAttendanceIndividual = () => {

  /* =========================================================
     TAB
  ========================================================= */

  const [activeTab, setActiveTab] =
    useState("attendance");


  /* =========================================================
     AUTH
  ========================================================= */

  const [authReady, setAuthReady] =
    useState(false);

  const [isAdmin, setIsAdmin] =
    useState(false);


  /* =========================================================
     LOADING
  ========================================================= */

  const [loading, setLoading] =
    useState(false);

  const [
    summariesLoading,
    setSummariesLoading
  ] = useState(false);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] =
    useState([]);

  const [departments, setDepartments] =
    useState([]);

  const [branches, setBranches] =
    useState([]);

  const [sessions, setSessions] =
    useState([]);

  const [academicUnits, setAcademicUnits] =
    useState([]);

  const [sections, setSections] =
    useState([]);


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
     STUDENT LIST
  ========================================================= */

  const [students, setStudents] =
    useState([]);

  const [
    studentsLoaded,
    setStudentsLoaded
  ] = useState(false);

  const [
    selectedStudent,
    setSelectedStudent
  ] = useState(null);

  const [
    studentSummaryMap,
    setStudentSummaryMap
  ] = useState({});


  /* =========================================================
     ADMIN STUDENT FILTERS
  ========================================================= */

  const [
    studentSearch,
    setStudentSearch
  ] = useState("");

  const [
    attendanceFilter,
    setAttendanceFilter
  ] = useState("ALL");

  const [
    sortBy,
    setSortBy
  ] = useState("name_asc");


  /* =========================================================
     ATTENDANCE
  ========================================================= */

  const [
    attendanceDoc,
    setAttendanceDoc
  ] = useState(null);

  const [
    timetableSlots,
    setTimetableSlots
  ] = useState({});


  /* =========================================================
     DETAILED FILTER
  ========================================================= */

  const [
    selectedSession,
    setSelectedSession
  ] = useState("");

  const [
    selectedSubject,
    setSelectedSubject
  ] = useState("ALL");

  const [
    selectedStatus,
    setSelectedStatus
  ] = useState("ALL");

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
     ROLE CHECK
  ========================================================= */

  const hasRole = role => {

    if (Array.isArray(roles)) {

      return roles
        .map(item => normalize(item))
        .includes(
          normalize(role)
        );

    }

    return (
      normalize(roles) ===
      normalize(role)
    );

  };


  const checkAdminAccess = () => {

    return (

      hasRole("admin") ||

      hasRole("superAdmin") ||

      hasRole("academic_admin")

    );

  };


  /* =========================================================
     AUTH INITIALIZATION
  ========================================================= */

  useEffect(() => {

    const loadAuth = async () => {

      try {

        await initAuthUser();

        const admin =
          checkAdminAccess();

        setIsAdmin(admin);

        await fetchColleges();


        /*
         * Student:
         * automatically open own attendance.
         */

        if (!admin) {

          await loadLoggedInStudent();

        }


      } catch (error) {

        console.error(
          "Auth Error:",
          error
        );

      } finally {

        setAuthReady(true);

      }

    };


    loadAuth();

  }, []);


  /* =========================================================
     FETCH COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      const snap =
        await getDocs(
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


    } catch (error) {

      console.error(
        "College Error:",
        error
      );

    }

  };


  /* =========================================================
     RESET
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
     COLLEGE
  ========================================================= */

  const handleCollegeChange =
    async collegeId => {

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


        setDepartments(

          snap.docs.map(d => ({

            id: d.id,

            ...d.data()

          }))

        );


      } catch (error) {

        console.error(
          "Department Error:",
          error
        );

      }

    };


  /* =========================================================
     DEPARTMENT
  ========================================================= */

  const handleDepartmentChange =
    async departmentId => {

      const department =
        departments.find(
          item =>
            item.id === departmentId
        );


      setFilters(prev => ({

        ...prev,

        departmentId,

        branchId: "",

        session: "",

        academicMode:
          department?.schemeType || "",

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
     BRANCH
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


        setSessions(

          snap.docs.map(d => ({

            id: d.id,

            ...d.data()

          }))

        );


      } catch (error) {

        console.error(
          "Session Error:",
          error
        );

      }

    };


  /* =========================================================
     SESSION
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

        session: sessionValue,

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
     SEMESTER
  ========================================================= */

  const handleSemesterChange =
    value => {

      setFilters(prev => ({

        ...prev,

        semesterOrYear: value,

        section: ""

      }));

    };


  /* =========================================================
     SECTION
  ========================================================= */

  const handleSectionChange =
    value => {

      setFilters(prev => ({

        ...prev,

        section: value

      }));

    };


  /* =========================================================
     CLEAR ADMIN FILTERS
  ========================================================= */

  const clearAllFilters = () => {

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

    setStudentSearch("");

    setAttendanceFilter("ALL");

    setSortBy("name_asc");

    resetStudentData();

  };


  /* =========================================================
     FETCH ADMIN STUDENTS
  ========================================================= */

  const fetchStudents = async () => {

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

            const userRoles = [];


            if (
              Array.isArray(
                user.roles
              )
            ) {

              userRoles.push(

                ...user.roles.map(
                  role =>
                    normalize(role)
                )

              );

            } else {

              userRoles.push(
                normalize(
                  user.roles
                )
              );

            }


            userRoles.push(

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

              userRoles.includes(
                "student"
              ) ||

              userRoles.includes(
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


      if (!list.length) {

        alert(
          "No students found."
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
     LOAD LOGGED-IN STUDENT
  ========================================================= */

  const loadLoggedInStudent =
    async () => {

      try {

        setLoading(true);


        let student = null;


        /*
         * DIRECT UID DOCUMENT
         */

        if (uid) {

          try {

            const directRef =
              doc(
                db,
                "users",
                uid
              );


            const directSnap =
              await getDoc(
                directRef
              );


            if (
              directSnap.exists()
            ) {

              student = {

                id:
                  directSnap.id,

                ...directSnap.data()

              };

            }

          } catch (error) {

            console.warn(
              "Direct profile check:",
              error
            );

          }

        }


        /*
         * FALLBACK:
         * users where uid == logged UID
         */

        if (
          !student &&
          uid
        ) {

          const qUser = query(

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


          const snap =
            await getDocs(qUser);


          if (!snap.empty) {

            student = {

              id:
                snap.docs[0].id,

              ...snap.docs[0].data()

            };

          }

        }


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
            student.collegeId || "",

          departmentId:
            student.departmentId || "",

          branchId:
            student.branchId || "",

          session:
            student.session || "",

          academicMode:
            student.academicMode || "",

          semesterOrYear:
            student.semesterOrYear ||
            student.schemeValue ||
            student.semester ||
            "",

          section:
            student.section || ""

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
          "Unable to load student attendance."
        );


      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     FIND STUDENT ATTENDANCE DOCUMENT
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
       * First try direct attendance document IDs.
       */

      for (
        const attendanceId of possibleIds
      ) {

        try {

          const attendanceRef =
            doc(
              db,
              "attendance",
              String(attendanceId)
            );


          const attendanceSnap =
            await getDoc(
              attendanceRef
            );


          if (
            attendanceSnap.exists()
          ) {

            return {

              id:
                attendanceSnap.id,

              ...attendanceSnap.data()

            };

          }


        } catch (error) {

          console.warn(
            "Attendance ID Check:",
            error
          );

        }

      }


      /*
       * Second:
       * attendance where studentId == uid
       */

      if (student.uid) {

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
            await getDocs(qAtt);


          if (!snap.empty) {

            return {

              id:
                snap.docs[0].id,

              ...snap.docs[0].data()

            };

          }


        } catch (error) {

          console.warn(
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

      try {

        setLoading(true);

        setSelectedStudent(
          student
        );


        setSelectedSubject(
          "ALL"
        );

        setSelectedStatus(
          "ALL"
        );

        setFromDate("");

        setToDate("");


        const attendance =
          await findAttendanceDocument(
            student
          );


        if (!attendance) {

          setAttendanceDoc(null);

          setTimetableSlots({});

          setSelectedSession(
            student.session || ""
          );

          return;

        }


        setAttendanceDoc(
          attendance
        );


        const attendanceSessions =
          Object.keys(
            attendance.sessions ||
            {}
          );


        let defaultSession = "";


        if (
          student.session &&
          attendanceSessions.includes(
            student.session
          )
        ) {

          defaultSession =
            student.session;

        } else if (
          attendanceSessions.length
        ) {

          defaultSession =
            attendanceSessions[0];

        } else {

          defaultSession =
            student.session || "";

        }


        setSelectedSession(
          defaultSession
        );


        if (defaultSession) {

          await loadTimetableSlots(

            student,

            attendance,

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
     TIMETABLE SLOTS
  ========================================================= */

  const loadTimetableSlots =
    async (
      student,
      attendanceData,
      sessionKey
    ) => {

      try {

        const subjects =
          attendanceData
            ?.sessions
            ?.[sessionKey]
            ?.subjects || {};


        const subjectCodes =
          Object.keys(
            subjects
          );


        if (!subjectCodes.length) {

          setTimetableSlots({});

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
           * SESSION
           */

          if (
            data.session &&
            sessionKey &&
            data.session !==
            sessionKey
          ) {

            return;

          }


          /*
           * SEMESTER / YEAR
           */

          const studentSemester =
            student.semesterOrYear ||
            student.schemeValue ||
            student.semester ||
            "";


          if (
            data.schemeValue &&
            studentSemester &&
            normalize(
              data.schemeValue
            ) !==
            normalize(
              studentSemester
            )
          ) {

            return;

          }


          /*
           * SECTION
           */

          if (
            data.section &&
            student.section &&
            normalize(
              data.section
            ) !==
              normalize(
                student.section
              ) &&
            normalize(
              data.section
            ) !== "all"
          ) {

            return;

          }


          const timetable =
            data.timetable || {};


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
                String(value).match(
                  /\((.*?)\)/
                );


              const subjectCode =
                match
                  ? match[1].trim()
                  : "";


              if (
                !subjectCodes.includes(
                  subjectCode
                )
              ) {

                return;

              }


              if (
                !slotMap[
                  subjectCode
                ]
              ) {

                slotMap[
                  subjectCode
                ] = [];

              }


              const exists =
                slotMap[
                  subjectCode
                ].some(item =>

                  item.slotKey ===
                    slotKey &&

                  item.section ===
                    data.section

                );


              if (!exists) {

                slotMap[
                  subjectCode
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

        setTimetableSlots({});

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
     SUBJECT REPORT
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
          ?.subjects || {};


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


          /*
           * DATE FROM
           */

          if (fromDate) {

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


          /*
           * DATE TO
           */

          if (toDate) {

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


          /*
           * STATUS
           */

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
                ) === "present"
            ).length;


          const absent =
            records.filter(
              record =>
                normalize(
                  record.status
                ) === "absent"
            ).length;


          const total =
            records.length;


          const percent =
            total
              ? (
                  (
                    present /
                    total
                  ) * 100
                ).toFixed(2)
              : "0.00";


          let status =
            "Short";


          if (
            Number(percent) >=
            LOW_LIMIT
          ) {

            status = "Good";

          } else if (
            Number(percent) >=
            AVERAGE_LIMIT
          ) {

            status = "Average";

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

            status,

            records,

            slots:
              timetableSlots[
                subjectCode
              ] || []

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
            sum + subject.total,
          0
        );


      const present =
        filteredSubjects.reduce(
          (sum, subject) =>
            sum + subject.present,
          0
        );


      const absent =
        filteredSubjects.reduce(
          (sum, subject) =>
            sum + subject.absent,
          0
        );


      const percent =
        total
          ? (
              (
                present /
                total
              ) * 100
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
     GET ADMIN STUDENT SUMMARY
  ========================================================= */

  const getStudentSummary =
    async student => {

      const attendance =
        await findAttendanceDocument(
          student
        );


      if (!attendance) {

        return {

          total: 0,

          present: 0,

          absent: 0,

          percent: "0.00"

        };

      }


      const attendanceSessions =
        attendance.sessions || {};


      let sessionEntries =
        Object.entries(
          attendanceSessions
        );


      if (filters.session) {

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
            session.subjects || {}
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
                ) * 100
              ).toFixed(2)
            : "0.00"

      };

    };


  /* =========================================================
     LOAD ADMIN STUDENT SUMMARIES
  ========================================================= */

  useEffect(() => {

    const loadSummaries =
      async () => {

        if (!students.length) {

          setStudentSummaryMap({});

          return;

        }


        setSummariesLoading(true);


        try {

          const entries =
            await Promise.all(

              students.map(
                async student => {

                  const result =
                    await getStudentSummary(
                      student
                    );


                  return [

                    student.id,

                    result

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

          setSummariesLoading(false);

        }

      };


    if (
      isAdmin &&
      studentsLoaded
    ) {

      loadSummaries();

    }


  }, [

    students,

    studentsLoaded,

    filters.session,

    isAdmin

  ]);


  /* =========================================================
     FILTER ADMIN STUDENTS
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

            const sessionMatch =

              !filters.session ||

              normalize(
                student.session
              ) ===
              normalize(
                filters.session
              );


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


            const sectionMatch =

              !filters.section ||

              normalize(
                student.section
              ) ===
              normalize(
                filters.section
              );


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

                student.phone

              ]

                .join(" ")

                .toLowerCase()

                .includes(text);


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

              if (!studentSummary) {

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


      list = [...list];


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
              ]?.percent || 0
            ) -

            Number(
              studentSummaryMap[
                a.id
              ]?.percent || 0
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
              ]?.percent || 0
            ) -

            Number(
              studentSummaryMap[
                b.id
              ]?.percent || 0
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
     FILTERED ADMIN STATISTICS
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
              ]?.percent || 0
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
     CSV DOWNLOAD HELPER
  ========================================================= */

  const downloadCSV = (
    rows,
    filename
  ) => {

    const csv = rows

      .map(
        row =>
          row
            .map(
              value =>
                `"${String(
                  value ?? ""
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


    link.href = url;

    link.download =
      filename;

    link.click();


    window.URL.revokeObjectURL(
      url
    );

  };


  /* =========================================================
     EXPORT ALL ADMIN STUDENTS
  ========================================================= */

  const exportStudentListCSV = () => {

    if (!filteredStudents.length) {

      alert(
        "No student data available."
      );

      return;

    }


    const rows = [

      [

        "Student Name",

        "Roll Number",

        "Registration",

        "Email",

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

        const result =
          studentSummaryMap[
            student.id
          ] || {

            total: 0,

            present: 0,

            absent: 0,

            percent: "0.00"

          };


        const percentage =
          Number(
            result.percent || 0
          );


        const status =

          percentage >=
          LOW_LIMIT

            ? "Good"

            : percentage >=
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

          student.session ||
          "",

          `${
            student.academicMode ||
            filters.academicMode ||
            ""
          } ${
            student.semesterOrYear ||
            student.schemeValue ||
            ""
          }`.trim(),

          student.section ||
          "",

          result.total,

          result.present,

          result.absent,

          `${result.percent}%`,

          status

        ]);

      }
    );


    downloadCSV(
      rows,
      "Student_Attendance_Summary.csv"
    );

  };


  /* =========================================================
     EXPORT DETAILED STUDENT ATTENDANCE
  ========================================================= */

  const exportDetailedAttendance = () => {

    if (
      !selectedStudent ||
      !filteredSubjects.length
    ) {

      alert(
        "No attendance data available."
      );

      return;

    }


    const rows = [

      [

        "Student",

        "Roll Number",

        "Registration",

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

              record.date || "",

              record.slot || "",

              record.section ||
              subject.section ||
              "",

              record.status || "",

              record.markedByName || "",

              record.markedAt || ""

            ]);

          }
        );

      }
    );


    downloadCSV(

      rows,

      `Attendance_${
        selectedStudent.rollNumber ||
        selectedStudent.uid ||
        "Student"
      }.csv`

    );

  };


  /* =========================================================
     CHART VALUES
  ========================================================= */

  const piePresent =
    Number(
      summary.percent || 0
    );


  const pieAbsent =
    Math.max(
      100 - piePresent,
      0
    );


  /* =========================================================
     LOADING AUTH
  ========================================================= */

  if (!authReady) {

    return (

      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          height: "80vh"
        }}
      >

        <div className="text-center">

          <div
            className="spinner-border text-primary mb-3"
            role="status"
          />

          <h6>
            Loading academics...
          </h6>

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

          .student-academics-page {
            font-size: 13px;
          }

          .academics-tabs {
            border: 1px solid #e5e7eb;
            background: #ffffff;
            padding: 8px 10px 0;
            margin-bottom: 15px;
            border-radius: 8px;
          }

          .academics-tabs .nav-link {
            color: #4b5563;
            font-size: 13px;
            font-weight: 600;
            border: none;
            padding: 10px 17px;
            border-bottom: 3px solid transparent;
          }

          .academics-tabs .nav-link:hover {
            color: #2563eb;
          }

          .academics-tabs .nav-link.active {
            color: #2563eb;
            background: transparent;
            border-bottom: 3px solid #2563eb;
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

          .student-profile-strip {
            background: #f8fafc;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            padding: 14px;
          }

          @media print {

            .no-print {
              display: none !important;
            }

            .card,
            .erp-card,
            .summary-box {
              box-shadow: none !important;
            }

            body {
              background: white !important;
            }

          }

        `}
      </style>


      <div className="student-academics-page">


        {/* =====================================================
            HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Student
            </li>

            <li className="breadcrumb-item active">
              Academics
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              ACADEMICS TABS
          ===================================================== */}

          <div className="academics-tabs no-print">

            <ul className="nav nav-tabs border-0 flex-nowrap overflow-auto">



              <li className="nav-item">

                <button
                  type="button"
                  className={`nav-link ${
                    activeTab ===
                    "attendance"
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setActiveTab(
                      "attendance"
                    )
                  }
                >
                  Attendance
                </button>

              </li>


            </ul>

          </div>


          {/* =====================================================
              PLACEHOLDER TABS
          ===================================================== */}

          {activeTab !== "attendance" && (

            <div className="card erp-card">

              <div className="card-body text-center py-5">

                <h5 className="mb-2">

                  {activeTab ===
                  "timetable"
                    ? "Timetable"
                    : activeTab ===
                      "assignments"
                      ? "Assignments"
                      : activeTab ===
                        "examinations"
                        ? "Examinations"
                        : "Results"}

                </h5>

                <p className="text-muted mb-0">

                  Waiting for the correct ERP
                  source page so this section
                  can use the exact existing
                  collection and field structure.

                </p>

              </div>

            </div>

          )}


          {/* =====================================================
              ATTENDANCE TAB
          ===================================================== */}

          {activeTab === "attendance" && (

            <>


              {/* =================================================
                  ADMIN FILTERS
              ================================================= */}

              {isAdmin && (

                <div className="attendance-filter-card mb-3 no-print">

                  <div className="attendance-filter-header">

                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

                      <div>

                        <h5>
                          Search & Filter Students
                        </h5>

                        <small className="text-muted">
                          Select academic hierarchy to view student attendance.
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


                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={
                            !filteredStudents.length
                          }
                          onClick={
                            exportStudentListCSV
                          }
                        >
                          Export Students
                        </button>

                      </div>

                    </div>

                  </div>


                  <div className="card-body">


                    <div className="row">


                      {/* COLLEGE */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                        <label className="filter-label">
                          College
                        </label>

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
                                {college.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* DEPARTMENT */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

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
                                {department.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* BRANCH */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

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
                                {branch.name}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* SESSION */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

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
                                {item.session}
                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    <div className="row">


                      {/* SEMESTER */}

                      <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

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
                                key={index}
                                value={unit}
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

                      <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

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
                                key={index}
                                value={section}
                              >
                                {section}
                              </option>

                            )
                          )}

                        </select>

                      </div>


                      {/* ATTENDANCE STATUS */}

                      <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                        <label className="filter-label">
                          Attendance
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
                            All
                          </option>

                          <option value="GOOD">
                            Good (75%+)
                          </option>

                          <option value="AVERAGE">
                            Average (60-74.99%)
                          </option>

                          <option value="SHORT">
                            Short (&lt;60%)
                          </option>

                        </select>

                      </div>


                      {/* SORT */}

                      <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                        <label className="filter-label">
                          Sort
                        </label>

                        <select
                          className="form-control filter-control"
                          value={sortBy}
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


                      {/* LOAD */}

                      <div className="col-xl-3 col-lg-3 col-md-12 mb-3">

                        <label className="filter-label">
                          &nbsp;
                        </label>

                        <button
                          type="button"
                          className="btn btn-primary w-100"
                          style={{
                            height: "39px"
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
                            ? "Loading..."
                            : "Load Students"
                          }

                        </button>

                      </div>

                    </div>


                    <div className="row">

                      <div className="col-md-12">

                        <label className="filter-label">
                          Search Student
                        </label>

                        <input
                          type="text"
                          className="form-control"
                          placeholder="Search by name, roll number, registration, email or mobile..."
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

                  </div>

                </div>

              )}


              {/* =================================================
                  ADMIN SUMMARY
              ================================================= */}

              {isAdmin &&
                studentsLoaded && (

                <div className="row">


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="summary-box summary-total">

                      <small>
                        Students
                      </small>

                      <h4>
                        {filteredStudentStatistics.total}
                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="summary-box summary-good">

                      <small>
                        Good Attendance
                      </small>

                      <h4 className="text-success">
                        {filteredStudentStatistics.good}
                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="summary-box summary-average">

                      <small>
                        Average Attendance
                      </small>

                      <h4 className="text-warning">
                        {filteredStudentStatistics.average}
                      </h4>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="summary-box summary-short">

                      <small>
                        Short Attendance
                      </small>

                      <h4 className="text-danger">
                        {filteredStudentStatistics.short}
                      </h4>

                    </div>

                  </div>

                </div>

              )}


              {/* =================================================
                  ADMIN STUDENT LIST
              ================================================= */}

              {isAdmin &&
                studentsLoaded && (

                <div className="card erp-card mb-3 no-print">

                  <div className="card-header">

                    <div className="d-flex justify-content-between">

                      <strong>
                        Students Attendance
                      </strong>

                      <div>

                        {summariesLoading && (

                          <span className="badge bg-info me-2">
                            Calculating...
                          </span>

                        )}

                        <span className="badge bg-primary">

                          {filteredStudents.length}
                          {" "}Students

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

                            <th>Roll</th>

                            <th>Registration</th>

                            <th>Session</th>

                            <th>Semester</th>

                            <th>Section</th>

                            <th>Total</th>

                            <th>Present</th>

                            <th>Absent</th>

                            <th>%</th>

                            <th>Status</th>

                            <th>Action</th>

                          </tr>

                        </thead>


                        <tbody>

                          {!filteredStudents.length ? (

                            <tr>

                              <td
                                colSpan="13"
                                className="text-center"
                              >
                                No students found.
                              </td>

                            </tr>

                          ) : (

                            filteredStudents.map(
                              (
                                student,
                                index
                              ) => {

                                const result =
                                  studentSummaryMap[
                                    student.id
                                  ] || {

                                    total: 0,

                                    present: 0,

                                    absent: 0,

                                    percent: "0.00"

                                  };


                                const percentage =
                                  Number(
                                    result.percent ||
                                    0
                                  );


                                const status =
                                  percentage >=
                                  LOW_LIMIT

                                    ? "Good"

                                    : percentage >=
                                      AVERAGE_LIMIT

                                      ? "Average"

                                      : "Short";


                                const statusClass =
                                  status === "Good"
                                    ? "status-good"
                                    : status ===
                                      "Average"
                                      ? "status-average"
                                      : "status-short";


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

                                        {student.name ||
                                         student.studentName ||
                                         "-"}

                                      </div>

                                      <div className="student-sub-text">
                                        {student.email || "-"}
                                      </div>

                                    </td>


                                    <td>
                                      {student.rollNumber || "-"}
                                    </td>


                                    <td>

                                      {student.registrationCode ||
                                       student.registrationNumber ||
                                       "-"}

                                    </td>


                                    <td>
                                      {student.session || "-"}
                                    </td>


                                    <td>

                                      {student.academicMode ||
                                       filters.academicMode ||
                                       ""}

                                      {" "}

                                      {student.semesterOrYear ||
                                       student.schemeValue ||
                                       "-"}

                                    </td>


                                    <td>
                                      {student.section || "-"}
                                    </td>


                                    <td>
                                      {result.total}
                                    </td>


                                    <td className="text-success fw-bold">
                                      {result.present}
                                    </td>


                                    <td className="text-danger fw-bold">
                                      {result.absent}
                                    </td>


                                    <td>
                                      <strong>
                                        {result.percent}%
                                      </strong>
                                    </td>


                                    <td>

                                      <span
                                        className={`badge ${statusClass}`}
                                      >
                                        {status}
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
                                        View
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

              )}


              {/* =================================================
                  DETAILED REPORT
              ================================================= */}

              <div className="card erp-card">

                <div className="card-header">

                  <div className="d-flex justify-content-between align-items-center flex-wrap">

                    <strong>
                      Detailed Attendance Report
                    </strong>


                    {selectedStudent && (

                      <div className="no-print">

                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm me-2"
                          onClick={() =>
                            window.print()
                          }
                        >
                          Print
                        </button>


                        <button
                          type="button"
                          className="btn btn-outline-success btn-sm"
                          onClick={
                            exportDetailedAttendance
                          }
                        >
                          Export CSV
                        </button>

                      </div>

                    )}

                  </div>

                </div>


                <div className="card-body">


                  {!selectedStudent ? (

                    <div className="alert alert-info mb-0">

                      {isAdmin
                        ? "Select a student to view attendance."
                        : "Loading your attendance..."
                      }

                    </div>

                  ) : (

                    <>


                      {/* =========================================
                          STUDENT INFORMATION
                      ========================================= */}

                      <div className="student-profile-strip mb-3">

                        <div className="row">

                          <div className="col-md-3 mb-2">

                            <small className="text-muted">
                              Student
                            </small>

                            <div className="fw-bold">

                              {selectedStudent.name ||
                               selectedStudent.studentName ||
                               "-"}

                            </div>

                          </div>


                          <div className="col-md-2 mb-2">

                            <small className="text-muted">
                              Roll No.
                            </small>

                            <div className="fw-bold">
                              {selectedStudent.rollNumber || "-"}
                            </div>

                          </div>


                          <div className="col-md-2 mb-2">

                            <small className="text-muted">
                              Session
                            </small>

                            <div className="fw-bold">
                              {selectedSession || "-"}
                            </div>

                          </div>


                          <div className="col-md-2 mb-2">

                            <small className="text-muted">
                              Semester
                            </small>

                            <div className="fw-bold">

                              {selectedStudent.semesterOrYear ||
                               selectedStudent.schemeValue ||
                               selectedStudent.semester ||
                               "-"}

                            </div>

                          </div>


                          <div className="col-md-2 mb-2">

                            <small className="text-muted">
                              Section
                            </small>

                            <div className="fw-bold">
                              {selectedStudent.section || "-"}
                            </div>

                          </div>

                        </div>

                      </div>


                      {/* =========================================
                          SUMMARY CARDS
                      ========================================= */}

                      <div className="row mb-3">


                        <div className="col-xl-3 col-md-6 mb-2">

                          <div className="summary-box summary-total">

                            <small>
                              Total Classes
                            </small>

                            <h4>
                              {summary.total}
                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-3 col-md-6 mb-2">

                          <div className="summary-box summary-good">

                            <small>
                              Present
                            </small>

                            <h4 className="text-success">
                              {summary.present}
                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-3 col-md-6 mb-2">

                          <div className="summary-box summary-short">

                            <small>
                              Absent
                            </small>

                            <h4 className="text-danger">
                              {summary.absent}
                            </h4>

                          </div>

                        </div>


                        <div className="col-xl-3 col-md-6 mb-2">

                          <div className="summary-box">

                            <small>
                              Attendance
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
                              {summary.percent}%
                            </h4>

                          </div>

                        </div>

                      </div>


                      {!attendanceDoc ? (

                        <div className="alert alert-warning">

                          No attendance record found.

                        </div>

                      ) : (

                        <>


                          {/* =====================================
                              DETAILED FILTER
                          ===================================== */}

                          <div className="row mb-3 no-print">


                            <div className="col-xl-3 col-md-6 mb-2">

                              <label className="filter-label">
                                Session
                              </label>

                              <select
                                className="form-control"
                                value={
                                  selectedSession
                                }
                                onChange={async e => {

                                  const value =
                                    e.target.value;

                                  setSelectedSession(
                                    value
                                  );

                                  setSelectedSubject(
                                    "ALL"
                                  );


                                  await loadTimetableSlots(

                                    selectedStudent,

                                    attendanceDoc,

                                    value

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
                                      {session}
                                    </option>

                                  )
                                )}

                              </select>

                            </div>


                            <div className="col-xl-3 col-md-6 mb-2">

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

                                      {subject.subjectName}
                                      {" ("}
                                      {subject.subjectCode}
                                      {")"}

                                    </option>

                                  )
                                )}

                              </select>

                            </div>


                            <div className="col-xl-2 col-md-6 mb-2">

                              <label className="filter-label">
                                Status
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


                            <div className="col-xl-2 col-md-6 mb-2">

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


                            <div className="col-xl-2 col-md-6 mb-2">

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


                          {/* =====================================
                              ANALYSIS
                          ===================================== */}

                          <div className="row mb-4">


                            <div className="col-xl-4 col-lg-5 mb-3">

                              <div className="card erp-card h-100">

                                <div className="card-header">
                                  Attendance Analysis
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
                                        {summary.percent}%
                                      </strong>

                                      <small>
                                        Present
                                      </small>

                                    </div>

                                  </div>


                                  <div className="mt-3">

                                    <span className="badge bg-success me-2">
                                      Present {piePresent.toFixed(2)}%
                                    </span>

                                    <span className="badge bg-danger">
                                      Absent {pieAbsent.toFixed(2)}%
                                    </span>

                                  </div>

                                </div>

                              </div>

                            </div>


                            <div className="col-xl-8 col-lg-7 mb-3">

                              <div className="card erp-card h-100">

                                <div className="card-header">
                                  Attendance Status
                                </div>

                                <div className="card-body">

                                  <div className="row">


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-success mb-0">

                                        Good Subjects:

                                        {" "}

                                        <strong>
                                          {summary.goodSubjects}
                                        </strong>

                                      </div>

                                    </div>


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-warning mb-0">

                                        Average Subjects:

                                        {" "}

                                        <strong>
                                          {summary.averageSubjects}
                                        </strong>

                                      </div>

                                    </div>


                                    <div className="col-md-4 mb-2">

                                      <div className="alert alert-danger mb-0">

                                        Short Subjects:

                                        {" "}

                                        <strong>
                                          {summary.shortSubjects}
                                        </strong>

                                      </div>

                                    </div>

                                  </div>


                                  <hr />


                                  <p>

                                    Minimum Required:

                                    {" "}

                                    <strong>
                                      {LOW_LIMIT}%
                                    </strong>

                                  </p>


                                  <p className="mb-0">

                                    Overall Status:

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
                                        ? "Attendance Good"
                                        : "Attendance Short"
                                      }

                                    </strong>

                                  </p>

                                </div>

                              </div>

                            </div>

                          </div>


                          {/* =====================================
                              SUBJECT WISE
                          ===================================== */}

                          <h6 className="mb-3">
                            <u>
                              Subject-wise Attendance
                            </u>
                          </h6>


                          <div className="table-responsive mb-4">

                            <table className="table table-bordered text-center student-table">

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

                                {!filteredSubjects.length ? (

                                  <tr>

                                    <td
                                      colSpan="11"
                                      className="text-center"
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
                                          {subject.subjectName}
                                        </td>


                                        <td>
                                          {subject.subjectCode}
                                        </td>


                                        <td>
                                          {subject.facultyName}
                                        </td>


                                        <td>
                                          {subject.section}
                                        </td>


                                        <td
                                          style={{
                                            minWidth: "250px"
                                          }}
                                        >

                                          <div className="slot-wrap">

                                            {!subject.slots.length
                                              ? "-"
                                              : subject.slots.map(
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

                                                      {slot.slotKey}

                                                      <span>
                                                        Sec: {slot.section}
                                                      </span>

                                                    </div>

                                                  )
                                                )
                                            }

                                          </div>

                                        </td>


                                        <td>
                                          {subject.total}
                                        </td>


                                        <td className="text-success fw-bold">
                                          {subject.present}
                                        </td>


                                        <td className="text-danger fw-bold">
                                          {subject.absent}
                                        </td>


                                        <td>
                                          {subject.percent}%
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
                                            {subject.status}
                                          </span>

                                        </td>

                                      </tr>

                                    )
                                  )

                                )}

                              </tbody>

                            </table>

                          </div>


                          {/* =====================================
                              DAILY DETAILS
                          ===================================== */}

                          <h6 className="mb-3">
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

                                    {subject.subjectName}

                                    {" ("}

                                    {subject.subjectCode}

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
                                    {subject.percent}%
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

                                      {!subject.records.length ? (

                                        <tr>

                                          <td colSpan="7">
                                            No records found.
                                          </td>

                                        </tr>

                                      ) : (

                                        [...subject.records]

                                          .sort(
                                            (a, b) =>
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
                                                  {record.date || "-"}
                                                </td>


                                                <td>
                                                  {record.slot || "-"}
                                                </td>


                                                <td>

                                                  {record.section ||
                                                   subject.section ||
                                                   "-"}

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
                                                  {record.markedByName || "-"}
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

            </>

          )}

        </div>

      </div>

    </div>

  );

};


export default StudentAttendanceIndividual;
import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from "firebase/firestore";

import {
  onAuthStateChanged
} from "firebase/auth";

import {
  auth,
  db
} from "../firebase/firebase";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";


export const StudentResultInd = () => {

  /* =========================================================
     AUTH
  ========================================================= */

  const [
    currentUser,
    setCurrentUser
  ] = useState(null);

  const [
    userProfile,
    setUserProfile
  ] = useState(null);

  const [
    isAdmin,
    setIsAdmin
  ] = useState(false);

  const [
    authLoading,
    setAuthLoading
  ] = useState(true);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [
    colleges,
    setColleges
  ] = useState([]);

  const [
    allDepartments,
    setAllDepartments
  ] = useState([]);

  const [
    allBranches,
    setAllBranches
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
    schemeType,
    setSchemeType
  ] = useState("semester");

  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);


  /* =========================================================
     ADMIN FILTER
  ========================================================= */

  const [
    form,
    setForm
  ] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    session: "",

    schemeValue: "",

    section: ""

  });


  /* =========================================================
     ADMIN STUDENTS
  ========================================================= */

  const [
    students,
    setStudents
  ] = useState([]);

  const [
    loadingStudents,
    setLoadingStudents
  ] = useState(false);

  const [
    searchTerm,
    setSearchTerm
  ] = useState("");

  const [
    resultFilter,
    setResultFilter
  ] = useState("all");

  const [
    sortBy,
    setSortBy
  ] = useState("roll");


  /* =========================================================
     RESULT
  ========================================================= */

  const [
    resultData,
    setResultData
  ] = useState(null);

  const [
    selectedStudent,
    setSelectedStudent
  ] = useState(null);

  const [
    selectedSemester,
    setSelectedSemester
  ] = useState("");

  const [
    resultLoading,
    setResultLoading
  ] = useState(false);

  const [
    showResult,
    setShowResult
  ] = useState(false);


  /* =========================================================
     MESSAGE
  ========================================================= */

  const [
    message,
    setMessage
  ] = useState({
    type: "",
    text: ""
  });

  const [
    downloadingId,
    setDownloadingId
  ] = useState("");


  /* =========================================================
     BASIC HELPERS
  ========================================================= */

  const clean = value =>
    String(
      value ?? ""
    ).trim();


  const lower = value =>
    clean(value)
      .toLowerCase();


  const same = (
    a,
    b
  ) =>
    lower(a) ===
    lower(b);


  const uniqueStrings =
    values => {

      const map =
        new Map();


      (values || []).forEach(
        value => {

          const text =
            clean(value);


          if (!text) {

            return;

          }


          const key =
            lower(text);


          if (
            !map.has(key)
          ) {

            map.set(
              key,
              text
            );

          }

        }
      );


      return [
        ...map.values()
      ];

    };


  const safeFileName =
    value =>

      clean(
        value ||
        "student"
      )

        .replace(
          /[\\/:*?"<>|]/g,
          "_"
        )

        .replace(
          /\s+/g,
          "_"
        );


  /* =========================================================
     ROLE
  ========================================================= */

  const normalizeRole =
    role => {

      if (
        typeof role ===
        "object"
      ) {

        return lower(

          role?.value ||

          role?.name ||

          role?.label ||

          ""

        ).replace(
          /[\s_-]/g,
          ""
        );

      }


      return lower(
        role
      ).replace(
        /[\s_-]/g,
        ""
      );

    };


  const getProfileRoles =
    profile => {

      const values = [];


      if (
        Array.isArray(
          profile?.roles
        )
      ) {

        values.push(
          ...profile.roles
        );

      } else if (
        profile?.roles
      ) {

        values.push(
          profile.roles
        );

      }


      if (
        profile?.role
      ) {

        values.push(
          profile.role
        );

      }


      if (
        profile?.roleName
      ) {

        values.push(
          profile.roleName
        );

      }


      if (
        profile?.userType
      ) {

        values.push(
          profile.userType
        );

      }


      return values.map(
        normalizeRole
      );

    };


  const checkAdminAccess =
    profile => {

      const roles =
        getProfileRoles(
          profile
        );


      return [

        "admin",

        "superadmin",

        "superadministrator",

        "academicadmin"

      ].some(
        role =>
          roles.includes(
            role
          )
      );

    };


  /* =========================================================
     PROFILE HELPERS
  ========================================================= */

  const getStudentRegistration =
    profile => {

      return (

        clean(
          profile?.registrationCode
        ) ||

        clean(
          profile?.registrationNumber
        ) ||

        clean(
          profile?.registrationNo
        ) ||

        ""

      );

    };


  const getStudentSemester =
    profile => {

      return (

        clean(
          profile?.semesterOrYear
        ) ||

        clean(
          profile?.schemeValue
        ) ||

        clean(
          profile?.semester
        ) ||

        clean(
          profile?.currentSemester
        ) ||

        clean(
          profile?.year
        ) ||

        ""

      );

    };


  const getSessionValue =
    data => {

      return clean(

        data?.session ||

        data?.sessionName ||

        data?.academicSession ||

        data?.academicYear

      );

    };


  const getSchemeValue =
    data => {

      return clean(

        data?.schemeValue ||

        data?.semesterId ||

        data?.semester ||

        data?.semesterName ||

        data?.yearId ||

        data?.year ||

        data?.scheme

      );

    };


  /* =========================================================
     SECTIONS
  ========================================================= */

  const getSectionLabel =
    section => {

      if (

        typeof section ===
          "string" ||

        typeof section ===
          "number"

      ) {

        return clean(
          section
        );

      }


      if (
        section &&
        typeof section ===
          "object"
      ) {

        return clean(

          section.name ||

          section.sectionName ||

          section.section ||

          section.label ||

          section.value ||

          section.code

        );

      }


      return "";

    };


  const extractSections =
    data => {

      const result = [];


      if (
        Array.isArray(
          data?.sections
        )
      ) {

        data.sections.forEach(
          item =>

            result.push(
              getSectionLabel(
                item
              )
            )

        );

      }


      if (
        Array.isArray(
          data?.sectionNames
        )
      ) {

        data.sectionNames.forEach(
          item =>

            result.push(
              getSectionLabel(
                item
              )
            )

        );

      }


      if (
        data?.section
      ) {

        result.push(
          getSectionLabel(
            data.section
          )
        );

      }


      if (
        data?.sectionName
      ) {

        result.push(
          getSectionLabel(
            data.sectionName
          )
        );

      }


      return uniqueStrings(
        result
      );

    };


  /* =========================================================
     MESSAGE
  ========================================================= */

  const showMessage = (
    type,
    text
  ) => {

    setMessage({
      type,
      text
    });


    window.clearTimeout(
      window.__studentResultIndMessage
    );


    window.__studentResultIndMessage =
      window.setTimeout(
        () => {

          setMessage({
            type: "",
            text: ""
          });

        },
        6000
      );

  };


  /* =========================================================
     RESULT HELPERS

     Same logic as AdminResultStudent.
  ========================================================= */

  const isExamRecord =
    value => {

      return (

        value &&

        typeof value ===
          "object" &&

        !Array.isArray(
          value
        ) &&

        (
          Object.prototype
            .hasOwnProperty.call(
              value,
              "totalMarks"
            ) ||

          Object.prototype
            .hasOwnProperty.call(
              value,
              "obtainedMarks"
            )
        )

      );

    };


  const getSubjectSummary =
    subject => {

      let obtained = 0;

      let total = 0;

      let presentCount = 0;

      let absentCount = 0;

      const exams = [];


      Object.entries(
        subject || {}
      ).forEach(
        ([
          examName,
          exam
        ]) => {

          if (
            !isExamRecord(
              exam
            )
          ) {

            return;

          }


          const examTotal =
            Number(
              exam.totalMarks ||
              0
            );


          const examObtained =
            Number(
              exam.obtainedMarks ??
              0
            );


          const attendance =
            clean(

              exam.attendance ||

              subject.attendance ||

              "present"

            );


          obtained +=
            examObtained;


          total +=
            examTotal;


          if (
            same(
              attendance,
              "absent"
            )
          ) {

            absentCount += 1;

          } else {

            presentCount += 1;

          }


          exams.push({

            examName,

            totalMarks:
              examTotal,

            obtainedMarks:
              examObtained,

            attendance,

            submittedOn:
              clean(
                exam.submittedOn ||
                subject.submittedOn
              ),

            examCategory:
              clean(
                exam.examCategory ||
                subject.examCategory
              ),

            examDate:
              clean(
                exam.examDate
              ),

            examTime:
              clean(
                exam.examTime
              ),

            roomNo:
              clean(
                exam.roomNo
              )

          });

        }
      );


      const percentage =

        total > 0

          ? (
              obtained /
              total
            ) * 100

          : 0;


      return {

        subjectCode:
          clean(
            subject?.subjectCode
          ),

        subjectName:
          clean(
            subject?.subjectName
          ),

        attendance:
          clean(
            subject?.attendance
          ),

        obtained,

        total,

        percentage,

        presentCount,

        absentCount,

        exams

      };

    };


  const getSemesterSummary =
    semesterData => {

      const subjects =
        Object.values(
          semesterData?.subjects ||
          {}
        ).map(
          getSubjectSummary
        );


      const obtained =
        subjects.reduce(
          (
            sum,
            subject
          ) =>

            sum +
            Number(
              subject.obtained ||
              0
            ),

          0
        );


      const total =
        subjects.reduce(
          (
            sum,
            subject
          ) =>

            sum +
            Number(
              subject.total ||
              0
            ),

          0
        );


      return {

        subjects,

        obtained,

        total,

        percentage:

          total > 0

            ? (
                obtained /
                total
              ) * 100

            : 0,

        sgpa:
          Number(
            semesterData?.sgpa ||
            0
          )

      };

    };


  const calculateCGPA =
    semesters => {

      const values =
        Object.values(
          semesters ||
          {}
        )

          .map(
            semester =>
              Number(
                semester?.sgpa ||
                0
              )
          )

          .filter(
            value =>
              Number.isFinite(
                value
              ) &&
              value > 0
          );


      if (
        !values.length
      ) {

        return "0.00";

      }


      return (

        values.reduce(
          (
            sum,
            value
          ) =>
            sum + value,
          0
        ) /
        values.length

      ).toFixed(2);

    };


  const getSemesterKeys =
    data => {

      return Object.keys(
        data?.semesters ||
        {}
      ).sort(
        (
          a,
          b
        ) =>
          a.localeCompare(
            b,
            undefined,
            {
              numeric: true
            }
          )
      );

    };


  /* =========================================================
     AUTH INITIALIZATION
  ========================================================= */

  useEffect(
    () => {

      const unsubscribe =
        onAuthStateChanged(
          auth,
          async firebaseUser => {

            setAuthLoading(
              true
            );


            try {

              if (
                !firebaseUser
              ) {

                setCurrentUser(
                  null
                );

                setUserProfile(
                  null
                );

                return;

              }


              setCurrentUser(
                firebaseUser
              );


              await loadInitialData();


              const profile =
                await findUserProfile(
                  firebaseUser
                );


              if (!profile) {

                showMessage(
                  "warning",
                  "ERP user profile not found."
                );

                return;

              }


              setUserProfile(
                profile
              );


              const adminAccess =
                checkAdminAccess(
                  profile
                );


              setIsAdmin(
                adminAccess
              );


              /*
               * Student:
               * automatically load ONLY own result.
               */

              if (
                !adminAccess
              ) {

                await loadLoggedInStudentResult(
                  profile
                );

              }


            } catch (error) {

              console.error(
                "Student Result Initialization:",
                error
              );


              showMessage(
                "danger",
                error.message ||
                "Unable to initialize result page."
              );


            } finally {

              setAuthLoading(
                false
              );

            }

          }
        );


      return () =>
        unsubscribe();

    },
    []
  );


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const loadInitialData =
    async () => {

      try {

        const [

          collegeSnap,

          departmentSnap,

          branchSnap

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
          )


        ]);


        setColleges(

          collegeSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          )

        );


        setAllDepartments(

          departmentSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          )

        );


        setAllBranches(

          branchSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          )

        );


      } catch (error) {

        console.error(
          "Master data:",
          error
        );


        showMessage(
          "danger",
          "Could not load academic master data."
        );

      }

    };


  /* =========================================================
     FIND LOGGED-IN USER
  ========================================================= */

  const findUserProfile =
    async firebaseUser => {

      /* =====================================================
         users/{uid}
      ===================================================== */

      try {

        const directSnap =
          await getDoc(

            doc(
              db,
              "users",
              firebaseUser.uid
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
          "Direct UID profile:",
          error
        );

      }


      /* =====================================================
         uid FIELD
      ===================================================== */

      try {

        const uidSnap =
          await getDocs(

            query(

              collection(
                db,
                "users"
              ),

              where(
                "uid",
                "==",
                firebaseUser.uid
              )

            )

          );


        if (
          !uidSnap.empty
        ) {

          return {

            id:
              uidSnap.docs[0].id,

            ...uidSnap.docs[0].data()

          };

        }


      } catch (error) {

        console.warn(
          "UID Query:",
          error
        );

      }


      /* =====================================================
         EMAIL
      ===================================================== */

      if (
        firebaseUser.email
      ) {

        try {

          const emailSnap =
            await getDocs(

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

              )

            );


          if (
            !emailSnap.empty
          ) {

            return {

              id:
                emailSnap.docs[0].id,

              ...emailSnap.docs[0].data()

            };

          }


        } catch (error) {

          console.warn(
            "Email Query:",
            error
          );

        }

      }


      return null;

    };


  /* =========================================================
     ADMIN FILTER CHANGE
  ========================================================= */

  const clearAdminResults =
    () => {

      setStudents([]);

      setSearchTerm("");

      setResultFilter(
        "all"
      );

      setSortBy(
        "roll"
      );

    };


  const handleChange =
    async event => {

      const {
        name,
        value
      } = event.target;


      /* =====================================================
         COLLEGE
      ===================================================== */

      if (
        name ===
        "collegeId"
      ) {

        setForm({

          collegeId:
            value,

          departmentId:
            "",

          branchId:
            "",

          session:
            "",

          schemeValue:
            "",

          section:
            ""

        });


        setDepartments(

          allDepartments.filter(
            item =>
              item.collegeId ===
              value
          )

        );


        setBranches([]);

        setSessions([]);

        setSections([]);

        setSchemeValues([]);

        setSchemeType(
          "semester"
        );


        clearAdminResults();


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
          allDepartments.find(
            item =>
              item.id ===
              value
          );


        setForm(
          prev => ({

            ...prev,

            departmentId:
              value,

            branchId:
              "",

            session:
              "",

            schemeValue:
              "",

            section:
              ""

          })
        );


        setBranches(

          allBranches.filter(
            item =>
              item.departmentId ===
              value
          )

        );


        setSchemeType(

          clean(
            department?.schemeType
          ) ||
          "semester"

        );


        setSchemeValues(

          Array.isArray(
            department?.schemeValues
          )

            ? department.schemeValues

            : []

        );


        setSessions([]);

        setSections([]);


        clearAdminResults();


        return;

      }


      /* =====================================================
         BRANCH
      ===================================================== */

      if (
        name ===
        "branchId"
      ) {

        const branch =
          allBranches.find(
            item =>
              item.id ===
              value
          );


        const department =
          allDepartments.find(
            item =>
              item.id ===
              form.departmentId
          );


        setForm(
          prev => ({

            ...prev,

            branchId:
              value,

            session:
              "",

            schemeValue:
              "",

            section:
              ""

          })
        );


        const branchSchemes =
          Array.isArray(
            branch?.schemeValues
          )

            ? branch.schemeValues

            : [];


        const departmentSchemes =
          Array.isArray(
            department?.schemeValues
          )

            ? department.schemeValues

            : [];


        setSchemeType(

          clean(
            branch?.schemeType ||
            department?.schemeType
          ) ||
          "semester"

        );


        setSchemeValues(

          branchSchemes.length

            ? branchSchemes

            : departmentSchemes

        );


        setSessions([]);

        setSections([]);


        clearAdminResults();


        if (value) {

          await loadSessions(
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

        setForm(
          prev => ({

            ...prev,

            session:
              value,

            schemeValue:
              "",

            section:
              ""

          })
        );


        setSections([]);


        clearAdminResults();


        return;

      }


      /* =====================================================
         SEMESTER / YEAR
      ===================================================== */

      if (
        name ===
        "schemeValue"
      ) {

        const context = {

          ...form,

          schemeValue:
            value,

          section:
            ""

        };


        setForm(
          context
        );


        setSections([]);


        clearAdminResults();


        if (value) {

          await loadSections(
            context
          );

        }


        return;

      }


      /* =====================================================
         SECTION
      ===================================================== */

      if (
        name ===
        "section"
      ) {

        setForm(
          prev => ({

            ...prev,

            section:
              value

          })
        );


        clearAdminResults();

      }

    };


  /* =========================================================
     LOAD SESSION
  ========================================================= */

  const loadSessions =
    async branchId => {

      try {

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


        const values =
          uniqueStrings(

            snap.docs

              .map(
                document =>
                  getSessionValue(
                    document.data()
                  )
              )

              .filter(
                Boolean
              )

          );


        setSessions(
          values
        );


      } catch (error) {

        console.error(
          "Sessions:",
          error
        );


        setSessions([]);

      }

    };


  /* =========================================================
     LOAD SECTION
  ========================================================= */

  const loadSections =
    async context => {

      try {

        const result = [];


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
                context.branchId
              )

            )

          );


        snap.docs.forEach(
          document => {

            const data =
              document.data();


            const sessionMatches =
              same(

                getSessionValue(
                  data
                ),

                context.session

              );


            const recordScheme =
              getSchemeValue(
                data
              );


            const schemeMatches =

              !recordScheme ||

              same(
                recordScheme,
                context.schemeValue
              );


            if (
              sessionMatches &&
              schemeMatches
            ) {

              result.push(
                ...extractSections(
                  data
                )
              );

            }

          }
        );


        /* ===================================================
           FALLBACK sections COLLECTION
        =================================================== */

        if (
          !result.length
        ) {

          try {

            const sectionSnap =
              await getDocs(

                query(

                  collection(
                    db,
                    "sections"
                  ),

                  where(
                    "branchId",
                    "==",
                    context.branchId
                  )

                )

              );


            sectionSnap.docs.forEach(
              document => {

                const data =
                  document.data();


                const recordSession =
                  getSessionValue(
                    data
                  );


                const recordScheme =
                  getSchemeValue(
                    data
                  );


                const sessionMatches =

                  !recordSession ||

                  same(
                    recordSession,
                    context.session
                  );


                const schemeMatches =

                  !recordScheme ||

                  same(
                    recordScheme,
                    context.schemeValue
                  );


                if (
                  sessionMatches &&
                  schemeMatches
                ) {

                  result.push(
                    ...extractSections(
                      data
                    )
                  );

                }

              }
            );


          } catch (error) {

            console.warn(
              "Section fallback:",
              error
            );

          }

        }


        setSections(

          uniqueStrings(
            result
          ).sort(
            (
              a,
              b
            ) =>
              a.localeCompare(
                b,
                undefined,
                {
                  numeric: true
                }
              )
          )

        );


      } catch (error) {

        console.error(
          "Load Sections:",
          error
        );


        setSections([]);

      }

    };


  /* =========================================================
     FETCH RESULT DOCUMENT
  ========================================================= */

  const fetchResultByRegistration =
    async registrationNumber => {

      if (
        !registrationNumber
      ) {

        return null;

      }


      try {

        const resultSnap =
          await getDoc(

            doc(
              db,
              "exam_attendance",
              registrationNumber
            )

          );


        if (
          resultSnap.exists()
        ) {

          return {

            id:
              resultSnap.id,

            ...resultSnap.data()

          };

        }


      } catch (error) {

        console.error(
          "Result fetch:",
          error
        );

      }


      return null;

    };


  /* =========================================================
     STUDENT OWN RESULT
  ========================================================= */

  const loadLoggedInStudentResult =
    async profile => {

      try {

        setResultLoading(
          true
        );


        const registrationNumber =
          getStudentRegistration(
            profile
          );


        if (
          !registrationNumber
        ) {

          showMessage(
            "warning",
            "Registration Number is not available in your profile."
          );

          return;

        }


        const data =
          await fetchResultByRegistration(
            registrationNumber
          );


        if (!data) {

          setResultData(
            null
          );


          setSelectedStudent({

            studentId:
              profile.id,

            studentName:
              profile.name ||
              profile.studentName ||
              "-",

            registrationNumber,

            rollNumber:
              profile.rollNumber ||
              "-",

            email:
              profile.email ||
              "-",

            semester:
              getStudentSemester(
                profile
              )

          });


          showMessage(
            "info",
            "Your result has not been published yet."
          );


          return;

        }


        const student = {

          studentId:
            profile.id,

          studentName:
            profile.name ||
            profile.studentName ||
            data.studentName ||
            "-",

          registrationNumber,

          rollNumber:
            profile.rollNumber ||
            data.rollNumber ||
            "-",

          email:
            profile.email ||
            "-",

          semester:
            getStudentSemester(
              profile
            ),

          hasResult:
            true,

          resultData:
            data

        };


        setSelectedStudent(
          student
        );


        setResultData(
          data
        );


        const semesterKeys =
          getSemesterKeys(
            data
          );


        const currentSemester =
          getStudentSemester(
            profile
          );


        setSelectedSemester(

          semesterKeys.includes(
            currentSemester
          )

            ? currentSemester

            : semesterKeys[0] ||
              ""

        );


      } catch (error) {

        console.error(
          "Own result:",
          error
        );


        showMessage(
          "danger",
          "Could not load your result."
        );


      } finally {

        setResultLoading(
          false
        );

      }

    };


  /* =========================================================
     ADMIN LOAD STUDENTS

     Uses same users fields as your existing result page.
  ========================================================= */

  const loadStudents =
    async () => {

      if (

        !form.collegeId ||

        !form.departmentId ||

        !form.branchId ||

        !form.session ||

        !form.schemeValue ||

        !form.section

      ) {

        showMessage(
          "warning",
          "Please select all academic filters."
        );

        return;

      }


      try {

        setLoadingStudents(
          true
        );


        setStudents([]);


        /*
         * Query main hierarchy first.
         *
         * Session / semester / section / status
         * are filtered below.
         *
         * This reduces composite-index problems.
         */

        const studentSnap =
          await getDocs(

            query(

              collection(
                db,
                "users"
              ),

              where(
                "collegeId",
                "==",
                form.collegeId
              ),

              where(
                "departmentId",
                "==",
                form.departmentId
              ),

              where(
                "branchId",
                "==",
                form.branchId
              )

            )

          );


        const baseStudents =
          studentSnap.docs

            .map(
              document => ({

                studentId:
                  document.id,

                ...document.data()

              })
            )

            .filter(
              student => {

                const roles =
                  getProfileRoles(
                    student
                  );


                const studentRole =

                  roles.includes(
                    "student"
                  ) ||

                  same(
                    student.role,
                    "student"
                  ) ||

                  same(
                    student.userType,
                    "student"
                  );


                const sessionMatch =
                  same(
                    student.session,
                    form.session
                  );


                const semesterMatch =
                  same(
                    getStudentSemester(
                      student
                    ),
                    form.schemeValue
                  );


                const sectionMatch =
                  same(
                    student.section,
                    form.section
                  );


                const activeMatch =

                  !student.status ||

                  same(
                    student.status,
                    "active"
                  );


                return (

                  studentRole &&

                  sessionMatch &&

                  semesterMatch &&

                  sectionMatch &&

                  activeMatch

                );

              }
            )

            .map(
              student => ({

                studentId:
                  student.studentId,

                studentName:

                  student.name ||

                  student.studentName ||

                  "-",

                rollNumber:

                  student.rollNumber ||

                  "-",

                registrationNumber:

                  student.registrationCode ||

                  student.registrationNumber ||

                  "-",

                email:

                  student.email ||

                  "-",

                semester:

                  getStudentSemester(
                    student
                  ) ||

                  "-",

                rawProfile:
                  student

              })
            );


        const enriched =
          await Promise.all(

            baseStudents.map(
              async student => {

                if (

                  !student.registrationNumber ||

                  student.registrationNumber ===
                    "-"

                ) {

                  return {

                    ...student,

                    hasResult:
                      false,

                    resultData:
                      null,

                    currentSgpa:
                      0,

                    cgpa:
                      0,

                    currentPercentage:
                      0,

                    currentObtained:
                      0,

                    currentTotal:
                      0

                  };

                }


                try {

                  const data =
                    await fetchResultByRegistration(
                      student.registrationNumber
                    );


                  if (!data) {

                    return {

                      ...student,

                      hasResult:
                        false,

                      resultData:
                        null,

                      currentSgpa:
                        0,

                      cgpa:
                        0,

                      currentPercentage:
                        0,

                      currentObtained:
                        0,

                      currentTotal:
                        0

                    };

                  }


                  const currentSemester =
                    data?.semesters?.[
                      form.schemeValue
                    ];


                  const summary =
                    getSemesterSummary(
                      currentSemester ||
                      {}
                    );


                  return {

                    ...student,

                    hasResult:
                      Boolean(
                        currentSemester
                      ),

                    resultData:
                      data,

                    currentSgpa:
                      Number(
                        currentSemester?.sgpa ||
                        0
                      ),

                    cgpa:
                      Number(
                        calculateCGPA(
                          data?.semesters ||
                          {}
                        )
                      ),

                    currentPercentage:
                      summary.percentage,

                    currentObtained:
                      summary.obtained,

                    currentTotal:
                      summary.total

                  };


                } catch (error) {

                  console.warn(
                    "Student result:",
                    student.registrationNumber,
                    error
                  );


                  return {

                    ...student,

                    hasResult:
                      false,

                    resultData:
                      null,

                    currentSgpa:
                      0,

                    cgpa:
                      0,

                    currentPercentage:
                      0,

                    currentObtained:
                      0,

                    currentTotal:
                      0

                  };

                }

              }
            )

          );


        setStudents(
          enriched
        );


        if (
          !enriched.length
        ) {

          showMessage(
            "info",
            "No active students found for the selected academic criteria."
          );

        }


      } catch (error) {

        console.error(
          "Load students:",
          error
        );


        showMessage(
          "danger",
          error.message ||
          "Could not load student results."
        );


      } finally {

        setLoadingStudents(
          false
        );

      }

    };


  /* =========================================================
     ADMIN SEARCH / FILTER / SORT
  ========================================================= */

  const filteredStudents =
    useMemo(
      () => {

        const term =
          lower(
            searchTerm
          );


        let result =
          students.filter(
            student => {

              if (

                resultFilter ===
                  "withResult" &&

                !student.hasResult

              ) {

                return false;

              }


              if (

                resultFilter ===
                  "withoutResult" &&

                student.hasResult

              ) {

                return false;

              }


              if (!term) {

                return true;

              }


              const haystack = [

                student.studentName,

                student.registrationNumber,

                student.rollNumber,

                student.email,

                student.semester

              ]
                .join(" ")
                .toLowerCase();


              return haystack.includes(
                term
              );

            }
          );


        result =
          [...result].sort(
            (
              a,
              b
            ) => {

              if (
                sortBy ===
                "name"
              ) {

                return clean(
                  a.studentName
                ).localeCompare(
                  clean(
                    b.studentName
                  )
                );

              }


              if (
                sortBy ===
                "sgpaHigh"
              ) {

                return (

                  Number(
                    b.currentSgpa ||
                    0
                  ) -

                  Number(
                    a.currentSgpa ||
                    0
                  )

                );

              }


              if (
                sortBy ===
                "percentageHigh"
              ) {

                return (

                  Number(
                    b.currentPercentage ||
                    0
                  ) -

                  Number(
                    a.currentPercentage ||
                    0
                  )

                );

              }


              return clean(
                a.rollNumber
              ).localeCompare(
                clean(
                  b.rollNumber
                ),
                undefined,
                {
                  numeric: true
                }
              );

            }
          );


        return result;

      },
      [
        students,
        searchTerm,
        resultFilter,
        sortBy
      ]
    );


  /* =========================================================
     ADMIN SUMMARY
  ========================================================= */

  const listSummary =
    useMemo(
      () => {

        const total =
          students.length;


        const withResult =
          students.filter(
            student =>
              student.hasResult
          ).length;


        const withoutResult =
          total -
          withResult;


        const resultStudents =
          students.filter(
            student =>
              student.hasResult
          );


        const averageSgpa =

          resultStudents.length

            ? (

                resultStudents.reduce(
                  (
                    sum,
                    student
                  ) =>

                    sum +
                    Number(
                      student.currentSgpa ||
                      0
                    ),

                  0
                ) /

                resultStudents.length

              ).toFixed(2)

            : "0.00";


        return {

          total,

          withResult,

          withoutResult,

          averageSgpa

        };

      },
      [
        students
      ]
    );


  /* =========================================================
     OPEN RESULT
  ========================================================= */

  const openResult =
    async student => {

      try {

        setResultLoading(
          true
        );


        let data =
          student.resultData;


        if (!data) {

          data =
            await fetchResultByRegistration(
              student.registrationNumber
            );

        }


        if (!data) {

          showMessage(
            "warning",
            `No result found for ${student.studentName}.`
          );

          return;

        }


        setSelectedStudent(
          student
        );


        setResultData(
          data
        );


        const semesterKeys =
          getSemesterKeys(
            data
          );


        setSelectedSemester(

          semesterKeys.includes(
            form.schemeValue
          )

            ? form.schemeValue

            : semesterKeys[0] ||
              ""

        );


        if (
          isAdmin
        ) {

          setShowResult(
            true
          );

        }


      } catch (error) {

        console.error(
          "Open result:",
          error
        );


        showMessage(
          "danger",
          "Could not load result."
        );


      } finally {

        setResultLoading(
          false
        );

      }

    };


  /* =========================================================
     CURRENT SEMESTER DERIVED
  ========================================================= */

  const selectedSemesterData =
    resultData?.semesters?.[
      selectedSemester
    ] ||
    null;


  const selectedSemesterSummary =
    getSemesterSummary(
      selectedSemesterData ||
      {}
    );


  /* =========================================================
     PDF
  ========================================================= */

  const downloadStudentPDF =
    async student => {

      try {

        setDownloadingId(
          `${student.studentId || student.registrationNumber}_pdf`
        );


        const data =

          student.resultData ||

          await fetchResultByRegistration(
            student.registrationNumber
          );


        if (!data) {

          showMessage(
            "warning",
            "Result is not available."
          );

          return;

        }


        const pdf =
          new jsPDF({
            orientation:
              "portrait",
            unit:
              "mm",
            format:
              "a4"
          });


        const pageWidth =
          pdf.internal.pageSize
            .getWidth();


        const margin = 14;


        pdf.setFont(
          "helvetica",
          "bold"
        );


        pdf.setFontSize(
          16
        );


        pdf.text(
          "STUDENT RESULT REPORT",
          pageWidth / 2,
          16,
          {
            align:
              "center"
          }
        );


        let y = 26;


        const profile =
          student.rawProfile ||
          userProfile ||
          {};


        const collegeName =

          profile.collegeName ||

          colleges.find(
            item =>
              item.id ===
              profile.collegeId
          )?.name ||

          "-";


        const departmentName =

          profile.departmentName ||

          allDepartments.find(
            item =>
              item.id ===
              profile.departmentId
          )?.name ||

          "-";


        const branchName =

          profile.branchName ||

          allBranches.find(
            item =>
              item.id ===
              profile.branchId
          )?.name ||

          "-";


        const infoRows = [

          [
            "Student Name",

            data.studentName ||
            student.studentName ||
            "-"
          ],

          [
            "Registration",

            data.registrationNumber ||
            student.registrationNumber ||
            "-"
          ],

          [
            "Roll Number",

            data.rollNumber ||
            student.rollNumber ||
            "-"
          ],

          [
            "College",
            collegeName
          ],

          [
            "Department",
            departmentName
          ],

          [
            "Branch",
            branchName
          ],

          [
            "Session",

            data.session ||
            profile.session ||
            "-"
          ],

          [
            "Section",

            data.section ||
            profile.section ||
            "-"
          ],

          [
            "Overall CGPA",

            calculateCGPA(
              data.semesters ||
              {}
            )
          ]

        ];


        autoTable(
          pdf,
          {
            startY:
              y,

            body:
              infoRows,

            theme:
              "grid",

            margin: {
              left:
                margin,
              right:
                margin
            },

            styles: {
              fontSize:
                8.5,
              cellPadding:
                2.2
            },

            columnStyles: {
              0: {
                fontStyle:
                  "bold",
                cellWidth:
                  38
              }
            }
          }
        );


        y =
          pdf.lastAutoTable
            .finalY +
          8;


        const semesterKeys =
          getSemesterKeys(
            data
          );


        semesterKeys.forEach(
          (
            semester,
            semesterIndex
          ) => {

            const semesterData =
              data?.semesters?.[
                semester
              ];


            if (
              !semesterData
            ) {

              return;

            }


            const summary =
              getSemesterSummary(
                semesterData
              );


            if (
              semesterIndex > 0 &&
              y > 215
            ) {

              pdf.addPage();

              y = 18;

            }


            pdf.setFont(
              "helvetica",
              "bold"
            );


            pdf.setFontSize(
              11
            );


            pdf.text(

              `${
                schemeType ===
                "year"
                  ? "Year"
                  : "Semester"
              } ${semester}`,

              margin,

              y

            );


            y += 5;


            const subjectRows =
              summary.subjects.map(
                subject => [

                  `${subject.subjectName || "-"}${
                    subject.subjectCode
                      ? ` (${subject.subjectCode})`
                      : ""
                  }`,

                  String(
                    subject.obtained
                  ),

                  String(
                    subject.total
                  ),

                  `${subject.percentage.toFixed(2)}%`

                ]
              );


            autoTable(
              pdf,
              {

                startY:
                  y,

                head: [[
                  "Subject",
                  "Obtained",
                  "Total",
                  "%"
                ]],

                body:
                  subjectRows,

                theme:
                  "grid",

                margin: {
                  left:
                    margin,
                  right:
                    margin
                },

                styles: {
                  fontSize:
                    8,
                  cellPadding:
                    2
                },

                columnStyles: {
                  0: {
                    cellWidth:
                      92
                  },
                  1: {
                    halign:
                      "center"
                  },
                  2: {
                    halign:
                      "center"
                  },
                  3: {
                    halign:
                      "center"
                  }
                }

              }
            );


            y =
              pdf.lastAutoTable
                .finalY +
              5;


            pdf.setFont(
              "helvetica",
              "normal"
            );


            pdf.setFontSize(
              9
            );


            pdf.text(

              `Total: ${summary.obtained}/${summary.total}`,

              margin,

              y

            );


            pdf.text(

              `Percentage: ${summary.percentage.toFixed(2)}%`,

              margin + 62,

              y

            );


            pdf.text(

              `SGPA: ${Number(
                semesterData.sgpa ||
                0
              ).toFixed(2)}`,

              margin + 128,

              y

            );


            y += 10;

          }
        );


        pdf.save(

          `${safeFileName(
            student.registrationNumber ||
            student.studentName
          )}_Result.pdf`

        );


      } catch (error) {

        console.error(
          "PDF:",
          error
        );


        showMessage(
          "danger",
          "Could not generate PDF."
        );


      } finally {

        setDownloadingId(
          ""
        );

      }

    };


  /* =========================================================
     EXCEL
  ========================================================= */

  const downloadStudentExcel =
    async student => {

      try {

        setDownloadingId(
          `${student.studentId || student.registrationNumber}_excel`
        );


        const data =

          student.resultData ||

          await fetchResultByRegistration(
            student.registrationNumber
          );


        if (!data) {

          showMessage(
            "warning",
            "Result not available."
          );

          return;

        }


        const workbook =
          XLSX.utils.book_new();


        const infoRows = [

          [
            "STUDENT RESULT RECORD"
          ],

          [],

          [
            "Student Name",

            data.studentName ||
            student.studentName ||
            "-"
          ],

          [
            "Registration Number",

            data.registrationNumber ||
            student.registrationNumber ||
            "-"
          ],

          [
            "Roll Number",

            data.rollNumber ||
            student.rollNumber ||
            "-"
          ],

          [
            "Session",

            data.session ||
            userProfile?.session ||
            form.session ||
            "-"
          ],

          [
            "Section",

            data.section ||
            userProfile?.section ||
            form.section ||
            "-"
          ],

          [
            "CGPA",

            calculateCGPA(
              data.semesters ||
              {}
            )
          ]

        ];


        const infoSheet =
          XLSX.utils.aoa_to_sheet(
            infoRows
          );


        infoSheet["!cols"] = [

          {
            wch: 24
          },

          {
            wch: 35
          }

        ];


        XLSX.utils.book_append_sheet(

          workbook,

          infoSheet,

          "Student Info"

        );


        getSemesterKeys(
          data
        ).forEach(
          semester => {

            const semesterData =
              data?.semesters?.[
                semester
              ];


            if (
              !semesterData
            ) {

              return;

            }


            const summary =
              getSemesterSummary(
                semesterData
              );


            const rows = [];


            summary.subjects.forEach(
              subject => {

                if (
                  subject.exams.length
                ) {

                  subject.exams.forEach(
                    exam => {

                      rows.push({

                        "Subject Code":
                          subject.subjectCode,

                        "Subject":
                          subject.subjectName,

                        "Exam":
                          exam.examName,

                        "Exam Category":
                          exam.examCategory,

                        "Attendance":
                          exam.attendance,

                        "Obtained Marks":
                          exam.obtainedMarks,

                        "Total Marks":
                          exam.totalMarks,

                        "Percentage":

                          exam.totalMarks > 0

                            ? (
                                (
                                  exam.obtainedMarks /
                                  exam.totalMarks
                                ) *
                                100
                              ).toFixed(2)

                            : "0.00",

                        "Exam Date":
                          exam.examDate,

                        "Exam Time":
                          exam.examTime,

                        "Room":
                          exam.roomNo,

                        "Submitted On":
                          exam.submittedOn

                      });

                    }
                  );

                } else {

                  rows.push({

                    "Subject Code":
                      subject.subjectCode,

                    "Subject":
                      subject.subjectName,

                    "Exam":
                      "-",

                    "Exam Category":
                      "-",

                    "Attendance":
                      subject.attendance ||
                      "-",

                    "Obtained Marks":
                      subject.obtained,

                    "Total Marks":
                      subject.total,

                    "Percentage":
                      subject.percentage
                        .toFixed(2),

                    "Exam Date":
                      "-",

                    "Exam Time":
                      "-",

                    "Room":
                      "-",

                    "Submitted On":
                      "-"

                  });

                }

              }
            );


            rows.push({});


            rows.push({

              Subject:
                "SEMESTER TOTAL",

              "Obtained Marks":
                summary.obtained,

              "Total Marks":
                summary.total,

              Percentage:
                summary.percentage
                  .toFixed(2)

            });


            rows.push({

              Subject:
                "SGPA",

              "Obtained Marks":
                Number(
                  semesterData.sgpa ||
                  0
                )

            });


            const sheet =
              XLSX.utils.json_to_sheet(
                rows
              );


            XLSX.utils.book_append_sheet(

              workbook,

              sheet,

              `Sem ${semester}`.slice(
                0,
                31
              )

            );

          }
        );


        XLSX.writeFile(

          workbook,

          `${safeFileName(
            student.registrationNumber ||
            student.studentName
          )}_Complete_Result.xlsx`

        );


      } catch (error) {

        console.error(
          "Excel:",
          error
        );


        showMessage(
          "danger",
          "Could not generate Excel file."
        );


      } finally {

        setDownloadingId(
          ""
        );

      }

    };


  /* =========================================================
     RESET
  ========================================================= */

  const resetAll = () => {

    setForm({

      collegeId: "",

      departmentId: "",

      branchId: "",

      session: "",

      schemeValue: "",

      section: ""

    });


    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setSections([]);

    setSchemeValues([]);

    setSchemeType(
      "semester"
    );

    setStudents([]);

    setSearchTerm("");

    setResultFilter(
      "all"
    );

    setSortBy(
      "roll"
    );

  };


  /* =========================================================
     SUBJECT PERFORMANCE
  ========================================================= */

  const SubjectPerformance =
    ({
      semesterData
    }) => {

      const summary =
        getSemesterSummary(
          semesterData ||
          {}
        );


      if (
        !summary.subjects.length
      ) {

        return (

          <div className="text-center text-muted py-4">
            No subject performance available.
          </div>

        );

      }


      return (

        <div className="result-performance-box">

          <div className="font-weight-bold mb-3">
            Subject-wise Performance
          </div>


          {summary.subjects.map(
            (
              subject,
              index
            ) => {

              const percentage =
                Math.max(

                  0,

                  Math.min(

                    100,

                    Number(
                      subject.percentage ||
                      0
                    )

                  )

                );


              return (

                <div
                  className="subject-performance-row"
                  key={
                    `${subject.subjectCode}_${index}`
                  }
                >

                  <div className="subject-performance-label">

                    <strong>

                      {subject.subjectCode ||
                       `Subject ${index + 1}`}

                    </strong>

                    <div className="small text-muted">

                      {subject.subjectName}

                    </div>

                  </div>


                  <div className="subject-performance-track">

                    <div
                      className="subject-performance-bar"
                      style={{
                        width:
                          `${percentage}%`
                      }}
                    />

                  </div>


                  <div className="subject-performance-value">

                    {percentage.toFixed(1)}%

                  </div>

                </div>

              );

            }
          )}

        </div>

      );

    };


  /* =========================================================
     RESULT DETAILS
  ========================================================= */

  const ResultDetails =
    ({
      popup = false
    }) => {

      if (
        !resultData ||
        !selectedStudent
      ) {

        return null;

      }


      return (

        <div>


          {/* =================================================
              STUDENT INFO
          ================================================= */}

          <div className="student-result-profile mb-3">

            <div className="row">


              <div className="col-xl-3 col-md-6 mb-2">

                <div className="result-profile-label">
                  Student
                </div>

                <div className="result-profile-value">

                  {resultData.studentName ||
                   selectedStudent.studentName ||
                   "-"}

                </div>

              </div>


              <div className="col-xl-3 col-md-6 mb-2">

                <div className="result-profile-label">
                  Registration
                </div>

                <div className="result-profile-value">

                  {resultData.registrationNumber ||
                   selectedStudent.registrationNumber ||
                   "-"}

                </div>

              </div>


              <div className="col-xl-2 col-md-6 mb-2">

                <div className="result-profile-label">
                  Roll Number
                </div>

                <div className="result-profile-value">

                  {resultData.rollNumber ||
                   selectedStudent.rollNumber ||
                   "-"}

                </div>

              </div>


              <div className="col-xl-2 col-md-6 mb-2">

                <div className="result-profile-label">
                  Session
                </div>

                <div className="result-profile-value">

                  {resultData.session ||
                   userProfile?.session ||
                   form.session ||
                   "-"}

                </div>

              </div>


              <div className="col-xl-2 col-md-6 mb-2">

                <div className="result-profile-label">
                  Section
                </div>

                <div className="result-profile-value">

                  {resultData.section ||
                   userProfile?.section ||
                   form.section ||
                   "-"}

                </div>

              </div>

            </div>

          </div>


          {/* =================================================
              SEMESTER SELECTOR
          ================================================= */}

          <div className="d-flex justify-content-between align-items-center flex-wrap mb-3 no-print">


            <div className="semester-buttons">

              {getSemesterKeys(
                resultData
              ).map(
                semester => (

                  <button
                    type="button"
                    key={
                      semester
                    }
                    className={`btn btn-sm ${
                      same(
                        selectedSemester,
                        semester
                      )
                        ? "btn-primary"
                        : "btn-outline-primary"
                    }`}
                    onClick={() =>
                      setSelectedSemester(
                        semester
                      )
                    }
                  >

                    {schemeType ===
                    "year"
                      ? "Year"
                      : "Semester"
                    }

                    {" "}

                    {semester}

                  </button>

                )
              )}

            </div>


            <div>

              <button
                type="button"
                className="btn btn-sm btn-danger mr-2"
                disabled={
                  downloadingId
                }
                onClick={() =>
                  downloadStudentPDF(
                    selectedStudent
                  )
                }
              >
                Download PDF
              </button>


              <button
                type="button"
                className="btn btn-sm btn-success"
                disabled={
                  downloadingId
                }
                onClick={() =>
                  downloadStudentExcel(
                    selectedStudent
                  )
                }
              >
                Download Excel
              </button>

            </div>

          </div>


          {/* =================================================
              SUMMARY
          ================================================= */}

          <div className="row mb-3">


            <div className="col-xl-3 col-md-6 mb-2">

              <div className="result-stat result-stat-primary">

                <small>
                  SGPA
                </small>

                <h4>

                  {Number(
                    selectedSemesterData?.sgpa ||
                    0
                  ).toFixed(2)}

                </h4>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-2">

              <div className="result-stat result-stat-success">

                <small>
                  CGPA
                </small>

                <h4>

                  {calculateCGPA(
                    resultData.semesters ||
                    {}
                  )}

                </h4>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-2">

              <div className="result-stat result-stat-info">

                <small>
                  Marks
                </small>

                <h4>

                  {selectedSemesterSummary.obtained}

                  /

                  {selectedSemesterSummary.total}

                </h4>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-2">

              <div className="result-stat result-stat-warning">

                <small>
                  Percentage
                </small>

                <h4>

                  {selectedSemesterSummary
                    .percentage
                    .toFixed(2)}

                  %

                </h4>

              </div>

            </div>

          </div>


          {/* =================================================
              PERFORMANCE
          ================================================= */}

          <SubjectPerformance
            semesterData={
              selectedSemesterData
            }
          />


          {/* =================================================
              SUBJECT RESULTS
          ================================================= */}

          <div className="card result-content-card">

            <div className="card-header">

              <strong>
                Subject & Exam Details
              </strong>

            </div>


            <div className="card-body p-0">

              <div className="table-responsive">

                <table className="table table-bordered table-hover result-detail-table mb-0">

                  <thead>

                    <tr>

                      <th>
                        Subject
                      </th>

                      <th>
                        Obtained
                      </th>

                      <th>
                        Total
                      </th>

                      <th>
                        %
                      </th>

                      <th>
                        Examination Details
                      </th>

                    </tr>

                  </thead>


                  <tbody>

                    {selectedSemesterSummary
                      .subjects
                      .length ? (

                      selectedSemesterSummary
                        .subjects
                        .map(
                          (
                            subject,
                            index
                          ) => (

                            <tr
                              key={
                                `${subject.subjectCode}_${index}`
                              }
                            >

                              <td
                                style={{
                                  minWidth:
                                    "200px"
                                }}
                              >

                                <strong>

                                  {subject.subjectName ||
                                   "-"}

                                </strong>


                                <div className="small text-muted">

                                  {subject.subjectCode ||
                                   "-"}

                                </div>

                              </td>


                              <td>
                                {subject.obtained}
                              </td>


                              <td>
                                {subject.total}
                              </td>


                              <td>

                                {subject.percentage
                                  .toFixed(2)}

                                %

                              </td>


                              <td
                                style={{
                                  minWidth:
                                    "320px"
                                }}
                              >

                                {subject.exams.length ? (

                                  subject.exams.map(
                                    (
                                      exam,
                                      examIndex
                                    ) => (

                                      <div
                                        className={`exam-detail-box ${
                                          examIndex
                                            ? "border-top pt-2 mt-2"
                                            : ""
                                        }`}
                                        key={
                                          `${exam.examName}_${examIndex}`
                                        }
                                      >

                                        <div>

                                          <strong>

                                            {exam.examName}

                                          </strong>


                                          {exam.examCategory && (

                                            <span className="text-muted ml-1">

                                              ({exam.examCategory})

                                            </span>

                                          )}

                                        </div>


                                        <div className="small mt-1">

                                          Marks:{" "}

                                          <strong>

                                            {exam.obtainedMarks}

                                            /

                                            {exam.totalMarks}

                                          </strong>


                                          {" · "}


                                          <span
                                            className={
                                              same(
                                                exam.attendance,
                                                "absent"
                                              )
                                                ? "text-danger font-weight-bold"
                                                : "text-success font-weight-bold"
                                            }
                                          >

                                            {exam.attendance ||
                                             "present"}

                                          </span>

                                        </div>


                                        {(exam.examDate ||
                                          exam.examTime) && (

                                          <div className="small text-muted mt-1">

                                            {exam.examDate ||
                                             "-"}

                                            {exam.examTime
                                              ? ` · ${exam.examTime}`
                                              : ""
                                            }

                                          </div>

                                        )}


                                        {exam.roomNo && (

                                          <div className="small text-muted">

                                            Room:{" "}

                                            {exam.roomNo}

                                          </div>

                                        )}


                                        {exam.submittedOn && (

                                          <div className="small text-muted">

                                            Submitted:{" "}

                                            {exam.submittedOn}

                                          </div>

                                        )}

                                      </div>

                                    )
                                  )

                                ) : (

                                  <span className="text-muted">
                                    No exam breakup available.
                                  </span>

                                )}

                              </td>

                            </tr>

                          )
                        )

                    ) : (

                      <tr>

                        <td
                          colSpan="5"
                          className="text-center py-4"
                        >
                          No subject result available.
                        </td>

                      </tr>

                    )}

                  </tbody>

                </table>

              </div>

            </div>

          </div>


        </div>

      );

    };


  /* =========================================================
     LOADER
  ========================================================= */

  if (
    authLoading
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
            Loading result...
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

          .student-result-page {
            font-size: 13px;
            color: #26364a;
          }


          .result-main-card,
          .result-content-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #ffffff;
            box-shadow: 0 3px 12px rgba(36,56,87,.05);
          }


          .result-card-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }


          .result-card-title {
            color: #18283e;
            font-size: 15px;
            font-weight: 700;
          }


          .result-card-subtitle {
            font-size: 11px;
            color: #718096;
            margin-top: 3px;
          }


          .result-label {
            display: block;
            color: #34455d;
            font-weight: 600;
            font-size: 12px;
            margin-bottom: 5px;
          }


          .result-control {
            min-height: 39px;
            font-size: 13px;
            border-color: #ccd8e6;
          }


          .result-summary-card {
            border: 1px solid #e1e8f0;
            background: #fff;
            border-radius: 7px;
            padding: 15px;
            height: 100%;
          }


          .result-summary-card small {
            font-size: 11px;
            color: #718096;
            font-weight: 600;
          }


          .result-summary-card .value {
            font-size: 23px;
            font-weight: 700;
            color: #263b53;
            margin-top: 4px;
          }


          .student-result-profile {
            border: 1px solid #dfe7f0;
            background: #f7faff;
            padding: 14px;
            border-radius: 8px;
          }


          .result-profile-label {
            color: #718096;
            font-size: 10px;
            text-transform: uppercase;
            font-weight: 600;
          }


          .result-profile-value {
            color: #24364e;
            font-size: 12px;
            font-weight: 700;
            margin-top: 3px;
          }


          .result-stat {
            background: #fff;
            border: 1px solid #e1e8f0;
            border-radius: 7px;
            padding: 14px;
            height: 100%;
          }


          .result-stat small {
            font-size: 11px;
            color: #718096;
            font-weight: 600;
          }


          .result-stat h4 {
            margin: 5px 0 0;
            font-size: 21px;
            font-weight: 700;
          }


          .result-stat-primary {
            border-left: 4px solid #2563eb;
          }


          .result-stat-success {
            border-left: 4px solid #16a34a;
          }


          .result-stat-info {
            border-left: 4px solid #0ea5e9;
          }


          .result-stat-warning {
            border-left: 4px solid #f59e0b;
          }


          .semester-buttons {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }


          .result-performance-box {
            border: 1px solid #e3e6ea;
            background: #fff;
            border-radius: 8px;
            padding: 15px;
            margin-bottom: 15px;
          }


          .subject-performance-row {
            display: grid;
            grid-template-columns: minmax(150px,230px) 1fr 60px;
            align-items: center;
            gap: 10px;
            margin-bottom: 12px;
          }


          .subject-performance-label {
            font-size: 11px;
            overflow: hidden;
          }


          .subject-performance-track {
            height: 13px;
            background: #edf0f5;
            overflow: hidden;
            border-radius: 2px;
          }


          .subject-performance-bar {
            height: 100%;
            background: #6f1496;
            min-width: 2px;
          }


          .subject-performance-value {
            text-align: right;
            font-size: 11px;
            font-weight: 700;
          }


          .result-detail-table thead th,
          .admin-result-table thead th {
            background: #f5f8fc;
            color: #273a51;
            vertical-align: middle;
            white-space: nowrap;
            font-size: 12px;
          }


          .result-detail-table td,
          .admin-result-table td {
            vertical-align: middle;
            font-size: 12px;
          }


          .exam-detail-box {
            line-height: 1.5;
          }


          .student-result-modal {
            background: rgba(0,0,0,.55);
          }


          .student-result-modal .modal-dialog {
            max-width: 1180px;
          }


          .student-result-modal .modal-body {
            max-height: 80vh;
            overflow-y: auto;
          }


          @media (max-width: 768px) {

            .subject-performance-row {
              grid-template-columns: 1fr;
            }


            .subject-performance-value {
              text-align: left;
            }

          }


          @media print {

            .no-print {
              display: none !important;
            }

          }

        `}

      </style>


      <div className="student-result-page">


        {/* =====================================================
            BREADCRUMB
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Examination
            </li>

            <li className="breadcrumb-item active">
              Student Result
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              MESSAGE
          ===================================================== */}

          {message.text && (

            <div
              className={`alert alert-${message.type} py-2`}
            >
              {message.text}
            </div>

          )}


          {/* =====================================================
              ADMIN VIEW
          ===================================================== */}

          {isAdmin && (

            <>


              {/* ===============================================
                  ADMIN FILTERS
              =============================================== */}

              <div className="result-main-card mb-3 no-print">


                <div className="result-card-header">

                  <div className="d-flex justify-content-between align-items-center">

                    <div>

                      <div className="result-card-title">
                        Search Student Results
                      </div>

                      <div className="result-card-subtitle">

                        Select academic hierarchy to view all student exam results.

                      </div>

                    </div>


                    <button
                      type="button"
                      className="btn btn-sm btn-light border"
                      onClick={
                        resetAll
                      }
                    >
                      Reset
                    </button>

                  </div>

                </div>


                <div className="card-body">

                  <div className="row">


                    {/* COLLEGE */}

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">
                        College
                      </label>

                      <select
                        name="collegeId"
                        value={
                          form.collegeId
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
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

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">
                        Department
                      </label>

                      <select
                        name="departmentId"
                        value={
                          form.departmentId
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
                        disabled={
                          !form.collegeId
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

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">
                        Branch
                      </label>

                      <select
                        name="branchId"
                        value={
                          form.branchId
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
                        disabled={
                          !form.departmentId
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

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">
                        Session
                      </label>

                      <select
                        name="session"
                        value={
                          form.session
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
                        disabled={
                          !form.branchId
                        }
                      >

                        <option value="">
                          Select Session
                        </option>

                        {sessions.map(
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


                    {/* SEMESTER */}

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">

                        {schemeType ===
                        "year"
                          ? "Year"
                          : "Semester"
                        }

                      </label>

                      <select
                        name="schemeValue"
                        value={
                          form.schemeValue
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
                        disabled={
                          !form.session
                        }
                      >

                        <option value="">

                          Select{" "}

                          {schemeType ===
                          "year"
                            ? "Year"
                            : "Semester"
                          }

                        </option>

                        {schemeValues.map(
                          value => (

                            <option
                              key={
                                value
                              }
                              value={
                                value
                              }
                            >

                              {schemeType ===
                              "year"
                                ? `Year ${value}`
                                : `Semester ${value}`
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>


                    {/* SECTION */}

                    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 mb-3">

                      <label className="result-label">
                        Section
                      </label>

                      <select
                        name="section"
                        value={
                          form.section
                        }
                        onChange={
                          handleChange
                        }
                        className="form-control result-control"
                        disabled={
                          !form.schemeValue
                        }
                      >

                        <option value="">
                          Select Section
                        </option>

                        {sections.map(
                          section => (

                            <option
                              key={
                                section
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

                  </div>


                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={
                      loadStudents
                    }
                    disabled={
                      loadingStudents
                    }
                  >

                    {loadingStudents
                      ? "Loading..."
                      : "Load Students"
                    }

                  </button>

                </div>

              </div>


              {/* ===============================================
                  SUMMARY
              =============================================== */}

              {students.length > 0 && (

                <div className="row">


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="result-summary-card">

                      <small>
                        Students
                      </small>

                      <div className="value">
                        {listSummary.total}
                      </div>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="result-summary-card">

                      <small>
                        Result Available
                      </small>

                      <div className="value text-success">
                        {listSummary.withResult}
                      </div>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="result-summary-card">

                      <small>
                        Result Pending
                      </small>

                      <div className="value text-danger">
                        {listSummary.withoutResult}
                      </div>

                    </div>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <div className="result-summary-card">

                      <small>
                        Average SGPA
                      </small>

                      <div className="value">
                        {listSummary.averageSgpa}
                      </div>

                    </div>

                  </div>

                </div>

              )}


              {/* ===============================================
                  ADMIN STUDENT TABLE
              =============================================== */}

              {students.length > 0 && (

                <div className="card result-content-card">

                  <div className="card-header">

                    <strong>
                      Student Result Records
                    </strong>

                  </div>


                  <div className="card-body">


                    <div className="row mb-3 no-print">


                      <div className="col-xl-5 col-lg-5 col-md-12 mb-2">

                        <input
                          type="text"
                          className="form-control"
                          placeholder="Search name, registration, roll number, email..."
                          value={
                            searchTerm
                          }
                          onChange={e =>
                            setSearchTerm(
                              e.target.value
                            )
                          }
                        />

                      </div>


                      <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                        <select
                          className="form-control"
                          value={
                            resultFilter
                          }
                          onChange={e =>
                            setResultFilter(
                              e.target.value
                            )
                          }
                        >

                          <option value="all">
                            All Students
                          </option>

                          <option value="withResult">
                            Result Available
                          </option>

                          <option value="withoutResult">
                            Result Pending
                          </option>

                        </select>

                      </div>


                      <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                        <select
                          className="form-control"
                          value={
                            sortBy
                          }
                          onChange={e =>
                            setSortBy(
                              e.target.value
                            )
                          }
                        >

                          <option value="roll">
                            Sort by Roll No.
                          </option>

                          <option value="name">
                            Sort by Name
                          </option>

                          <option value="sgpaHigh">
                            Highest SGPA
                          </option>

                          <option value="percentageHigh">
                            Highest Percentage
                          </option>

                        </select>

                      </div>


                      <div className="col-xl-1 col-lg-1 col-md-12">

                        <span className="badge badge-info">

                          {filteredStudents.length}

                        </span>

                      </div>

                    </div>


                    <div className="table-responsive">

                      <table className="table table-bordered table-hover admin-result-table">

                        <thead>

                          <tr>

                            <th>#</th>

                            <th>Registration</th>

                            <th>Roll</th>

                            <th>Student</th>

                            <th>Email</th>

                            <th>
                              {schemeType ===
                              "year"
                                ? "Year"
                                : "Semester"
                              }
                            </th>

                            <th>SGPA</th>

                            <th>CGPA</th>

                            <th>%</th>

                            <th>Status</th>

                            <th>Action</th>

                          </tr>

                        </thead>


                        <tbody>

                          {filteredStudents.map(
                            (
                              student,
                              index
                            ) => (

                              <tr
                                key={
                                  student.studentId
                                }
                              >

                                <td>
                                  {index + 1}
                                </td>


                                <td>
                                  {student.registrationNumber}
                                </td>


                                <td>
                                  {student.rollNumber}
                                </td>


                                <td>
                                  <strong>
                                    {student.studentName}
                                  </strong>
                                </td>


                                <td>
                                  {student.email}
                                </td>


                                <td>
                                  {student.semester}
                                </td>


                                <td>

                                  {student.hasResult

                                    ? Number(
                                        student.currentSgpa ||
                                        0
                                      ).toFixed(2)

                                    : "-"
                                  }

                                </td>


                                <td>

                                  {student.hasResult

                                    ? Number(
                                        student.cgpa ||
                                        0
                                      ).toFixed(2)

                                    : "-"
                                  }

                                </td>


                                <td>

                                  {student.hasResult

                                    ? `${Number(
                                        student.currentPercentage ||
                                        0
                                      ).toFixed(2)}%`

                                    : "-"
                                  }

                                </td>


                                <td>

                                  {student.hasResult ? (

                                    <span className="badge badge-success">
                                      Available
                                    </span>

                                  ) : (

                                    <span className="badge badge-warning">
                                      Pending
                                    </span>

                                  )}

                                </td>


                                <td
                                  style={{
                                    minWidth:
                                      "245px"
                                  }}
                                >

                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary mr-1"
                                    disabled={
                                      !student.hasResult
                                    }
                                    onClick={() =>
                                      openResult(
                                        student
                                      )
                                    }
                                  >
                                    View
                                  </button>


                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger mr-1"
                                    disabled={
                                      !student.hasResult
                                    }
                                    onClick={() =>
                                      downloadStudentPDF(
                                        student
                                      )
                                    }
                                  >
                                    PDF
                                  </button>


                                  <button
                                    type="button"
                                    className="btn btn-sm btn-success"
                                    disabled={
                                      !student.hasResult
                                    }
                                    onClick={() =>
                                      downloadStudentExcel(
                                        student
                                      )
                                    }
                                  >
                                    Excel
                                  </button>

                                </td>

                              </tr>

                            )
                          )}

                        </tbody>

                      </table>

                    </div>

                  </div>

                </div>

              )}

            </>

          )}


          {/* =====================================================
              STUDENT VIEW
          ===================================================== */}

          {!isAdmin && (

            <>


              {resultLoading ? (

                <div className="card result-content-card">

                  <div className="card-body text-center py-5">

                    <div className="spinner-border text-primary" />

                    <div className="mt-3">
                      Loading your result...
                    </div>

                  </div>

                </div>

              ) : resultData &&
                selectedStudent ? (

                <ResultDetails />

              ) : (

                <div className="card result-content-card">

                  <div className="card-body text-center py-5">

                    <div
                      style={{
                        fontSize:
                          "32px"
                      }}
                    >
                      📄
                    </div>

                    <h6 className="mt-2 font-weight-bold">
                      Result Not Available
                    </h6>

                    <p className="text-muted mb-0">
                      Your published result will appear here automatically.
                    </p>

                  </div>

                </div>

              )}

            </>

          )}

        </div>

      </div>


      {/* =====================================================
          ADMIN RESULT POPUP
      ===================================================== */}

      {isAdmin &&
        showResult &&
        resultData &&
        selectedStudent && (

        <div
          className="modal fade show d-block student-result-modal"
          tabIndex="-1"
        >

          <div className="modal-dialog modal-xl">

            <div className="modal-content">


              <div className="modal-header bg-dark text-white">

                <div>

                  <h5 className="modal-title mb-1">
                    Student Performance Report
                  </h5>

                  <small>

                    {selectedStudent.studentName}

                    {" · "}

                    {selectedStudent.registrationNumber}

                  </small>

                </div>


                <button
                  type="button"
                  className="close text-white"
                  onClick={() => {

                    setShowResult(
                      false
                    );

                    setResultData(
                      null
                    );

                    setSelectedStudent(
                      null
                    );

                    setSelectedSemester(
                      ""
                    );

                  }}
                >
                  &times;
                </button>

              </div>


              <div className="modal-body">

                <ResultDetails
                  popup
                />

              </div>


              <div className="modal-footer">

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {

                    setShowResult(
                      false
                    );

                    setResultData(
                      null
                    );

                    setSelectedStudent(
                      null
                    );

                    setSelectedSemester(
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

    </div>

  );

};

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
  getDoc
} from "firebase/firestore";

import { db } from "../firebase/firebase";

import {
  uid,
  roles,
  initAuthUser
} from "../Login/AuthUser";


export const StudentTimetableInd = () => {

  /* =========================================================
     AUTH
  ========================================================= */

  const [authReady, setAuthReady] =
    useState(false);

  const [isAdmin, setIsAdmin] =
    useState(false);

  const [
    loggedInStudent,
    setLoggedInStudent
  ] = useState(null);


  /* =========================================================
     LOADING
  ========================================================= */

  const [loading, setLoading] =
    useState(false);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] =
    useState([]);

  const [
    allDepartments,
    setAllDepartments
  ] = useState([]);

  const [
    departments,
    setDepartments
  ] = useState([]);

  const [
    allBranches,
    setAllBranches
  ] = useState([]);

  const [branches, setBranches] =
    useState([]);

  const [sessions, setSessions] =
    useState([]);

  const [
    sessionDocuments,
    setSessionDocuments
  ] = useState([]);

  const [
    schemeType,
    setSchemeType
  ] = useState("");

  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);

  const [sections, setSections] =
    useState([]);


  /* =========================================================
     ADMIN FILTER
  ========================================================= */

  const [filters, setFilters] =
    useState({

      collegeId: "",

      departmentId: "",

      branchId: "",

      session: "",

      schemeValue: "",

      section: ""

    });


  /* =========================================================
     TIMETABLE
  ========================================================= */

  const [
    timetableRecord,
    setTimetableRecord
  ] = useState(null);

  const [
    timetableStructure,
    setTimetableStructure
  ] = useState(null);

  const [
    timetableMessage,
    setTimetableMessage
  ] = useState("");


  /* =========================================================
     HELPERS
  ========================================================= */

  const normalize = value =>

    String(value || "")
      .trim()
      .toLowerCase();


  const sameValue = (a, b) =>

    normalize(a) ===
    normalize(b);


  const uniqueArray = values => [

    ...new Set(
      (values || [])
        .filter(Boolean)
    )

  ];


  const hasRole = role => {

    if (
      Array.isArray(
        roles
      )
    ) {

      return roles

        .map(
          item =>
            normalize(item)
        )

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


  const getSessionValue = data => {

    return (

      data?.session ||

      data?.sessionName ||

      data?.name ||

      data?.value ||

      ""

    );

  };


  const getStudentSemester =
    student => {

      return (

        student?.semesterOrYear ||

        student?.schemeValue ||

        student?.semester ||

        student?.year ||

        ""

      );

    };


  /* =========================================================
     NORMALIZE TIMETABLE CELL

     Supports your current object format
     and old string timetable format.
  ========================================================= */

  const normalizeCell = value => {

    const blank = {

      slotType:
        "EMPTY",

      activityName:
        "",

      subjectId:
        "",

      subjectCode:
        "",

      subjectName:
        "",

      facultyId:
        "",

      facultyName:
        "",

      facultyCode:
        "",

      mappingId:
        "",

      section:
        "",

      roomNo:
        ""

    };


    if (!value) {

      return blank;

    }


    /* =====================================================
       OBJECT FORMAT
    ===================================================== */

    if (
      typeof value ===
      "object"
    ) {

      const type =
        String(
          value.slotType ||
          ""
        ).toUpperCase();


      /* =========================
         LUNCH
      ========================= */

      if (

        type === "LUNCH" ||

        normalize(
          value.activityName
        ) === "lunch" ||

        normalize(
          value.subjectName
        ) === "lunch"

      ) {

        return {

          ...blank,

          slotType:
            "LUNCH",

          activityName:
            "LUNCH",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      /* =========================
         ACTIVITY
      ========================= */

      if (
        type ===
        "ACTIVITY"
      ) {

        return {

          ...blank,

          slotType:
            "ACTIVITY",

          activityName:

            value.activityName ||

            value.subjectName ||

            "",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      /* =========================
         LECTURE
      ========================= */

      if (

        value.subjectCode ||

        value.subjectName

      ) {

        return {

          ...blank,

          slotType:
            "LECTURE",

          subjectId:
            value.subjectId ||
            "",

          subjectCode:
            value.subjectCode ||
            "",

          subjectName:
            value.subjectName ||
            "",

          facultyId:
            value.facultyId ||
            "",

          facultyName:
            value.facultyName ||
            "",

          facultyCode:
            value.facultyCode ||
            "",

          mappingId:
            value.mappingId ||
            "",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      return {

        ...blank,

        roomNo:
          value.roomNo ||
          value.room ||
          ""

      };

    }


    /* =====================================================
       OLD STRING FORMAT
    ===================================================== */

    const text =
      String(value)
        .trim();


    if (!text) {

      return blank;

    }


    if (
      normalize(text) ===
      "lunch"
    ) {

      return {

        ...blank,

        slotType:
          "LUNCH",

        activityName:
          "LUNCH"

      };

    }


    const activities = [

      "mmm",

      "library",

      "sports",

      "tutorial",

      "seminar",

      "workshop",

      "project",

      "mini project",

      "project / mini project",

      "club activity",

      "training",

      "remedial class",

      "counselling",

      "placement activity"

    ];


    if (
      activities.includes(
        normalize(text)
      )
    ) {

      return {

        ...blank,

        slotType:
          "ACTIVITY",

        activityName:
          text.toUpperCase()

      };

    }


    /*
     * Example:
     *
     * Artificial Intelligence (BBC501)
     */

    const match =
      text.match(
        /\((.*?)\)/
      );


    const code =
      match
        ? match[1].trim()
        : "";


    const name =
      text
        .replace(
          /\((.*?)\)/,
          ""
        )
        .trim();


    return {

      ...blank,

      slotType:
        "LECTURE",

      subjectCode:
        code,

      subjectName:
        name

    };

  };


  const hasTimetableEntry =
    value => {

      const cell =
        normalizeCell(
          value
        );


      return (

        cell.slotType ===
          "LUNCH" ||

        cell.slotType ===
          "ACTIVITY" ||

        (
          cell.slotType ===
            "LECTURE" &&

          Boolean(

            cell.subjectCode ||

            cell.subjectName

          )
        )

      );

    };


  /* =========================================================
     INITIAL AUTH
  ========================================================= */

  useEffect(() => {

    const initialize =
      async () => {

        try {

          setLoading(true);


          /*
           * Initialize same ERP AuthUser.
           */

          await initAuthUser();


          const adminAccess =
            checkAdminAccess();


          setIsAdmin(
            adminAccess
          );


          /*
           * Load master data for admin filtering.
           */

          await loadMasterData();


          /*
           * Student Login:
           *
           * No filters will be shown.
           * Timetable will automatically load
           * from his/her profile.
           */

          if (!adminAccess) {

            const student =
              await getLoggedInStudent();


            if (!student) {

              setTimetableMessage(
                "Student profile not found."
              );

              return;

            }


            setLoggedInStudent(
              student
            );


            await loadStudentTimetable(
              student
            );

          }


        } catch (error) {

          console.error(
            "Timetable initialization error:",
            error
          );


          setTimetableMessage(
            "Unable to initialize timetable."
          );


        } finally {

          setLoading(false);

          setAuthReady(true);

        }

      };


    initialize();

  }, []);


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const loadMasterData =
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


        const collegeList =
          collegeSnap.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        const departmentList =
          departmentSnap.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        const branchList =
          branchSnap.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        setColleges(
          collegeList
        );


        setAllDepartments(
          departmentList
        );


        setAllBranches(
          branchList
        );


      } catch (error) {

        console.error(
          "Master Data Error:",
          error
        );

      }

    };


  /* =========================================================
     LOGGED-IN STUDENT
  ========================================================= */

  const getLoggedInStudent =
    async () => {

      if (!uid) {

        return null;

      }


      /* =====================================================
         FIRST:
         users/{uid}
      ===================================================== */

      try {

        const userRef =
          doc(
            db,
            "users",
            uid
          );


        const userSnap =
          await getDoc(
            userRef
          );


        if (
          userSnap.exists()
        ) {

          return {

            id:
              userSnap.id,

            ...userSnap.data()

          };

        }


      } catch (error) {

        console.warn(
          "Direct User Lookup:",
          error
        );

      }


      /* =====================================================
         FALLBACK:
         users where uid == current uid
      ===================================================== */

      try {

        const qUser =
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


        const snap =
          await getDocs(
            qUser
          );


        if (!snap.empty) {

          return {

            id:
              snap.docs[0].id,

            ...snap.docs[0].data()

          };

        }


      } catch (error) {

        console.error(
          "UID User Query Error:",
          error
        );

      }


      return null;

    };


  /* =========================================================
     LOAD SESSION
  ========================================================= */

  const loadSessions =
    async branchId => {

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);


      if (!branchId) {

        return [];

      }


      try {

        const sessionQuery =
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

          );


        const snap =
          await getDocs(
            sessionQuery
          );


        let docs =
          snap.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        /*
         * Same fallback used in your
         * timetable creation page.
         */

        if (!docs.length) {

          const allSnap =
            await getDocs(

              collection(
                db,
                "sessions"
              )

            );


          docs =
            allSnap.docs

              .map(
                item => ({

                  id:
                    item.id,

                  ...item.data()

                })
              )

              .filter(
                item =>

                  sameValue(

                    item.branchId ||
                    item.branchID,

                    branchId

                  )

              );

        }


        setSessionDocuments(
          docs
        );


        const sessionValues =
          uniqueArray(

            docs.map(
              item =>

                getSessionValue(
                  item
                )

            )

          );


        setSessions(
          sessionValues
        );


        return docs;


      } catch (error) {

        console.error(
          "Session Error:",
          error
        );


        return [];

      }

    };


  /* =========================================================
     LOAD SECTIONS
  ========================================================= */

  const loadSections =
    async (

      selectedSession,

      selectedSchemeValue,

      docs =
        sessionDocuments,

      selectedBranchId =
        filters.branchId,

      selectedSchemeType =
        schemeType

    ) => {

      if (

        !selectedBranchId ||

        !selectedSession ||

        !selectedSchemeValue

      ) {

        setSections([]);

        return [];

      }


      let source =
        docs || [];


      if (!source.length) {

        source =
          await loadSessions(
            selectedBranchId
          );

      }


      let matching =
        source.filter(
          item => {

            const sessionMatch =
              sameValue(

                getSessionValue(
                  item
                ),

                selectedSession

              );


            const schemeTypeMatch =

              !item.schemeType ||

              !selectedSchemeType ||

              sameValue(

                item.schemeType,

                selectedSchemeType

              );


            const schemeValueMatch =

              !item.schemeValue ||

              sameValue(

                item.schemeValue,

                selectedSchemeValue

              );


            return (

              sessionMatch &&

              schemeTypeMatch &&

              schemeValueMatch

            );

          }
        );


      /*
       * Session fallback.
       */

      if (!matching.length) {

        matching =
          source.filter(
            item =>

              sameValue(

                getSessionValue(
                  item
                ),

                selectedSession

              )

          );

      }


      const result =
        uniqueArray(

          matching.flatMap(
            item => {

              if (
                Array.isArray(
                  item.sections
                )
              ) {

                return (
                  item.sections
                );

              }


              if (
                item.section
              ) {

                return [
                  item.section
                ];

              }


              return [];

            }
          )

        );


      setSections(
        result
      );


      return result;

    };


  /* =========================================================
     ADMIN FILTER CHANGE
  ========================================================= */

  const handleFilterChange =
    async event => {

      const {
        name,
        value
      } = event.target;


      /*
       * Reset timetable when hierarchy changes.
       */

      setTimetableRecord(null);

      setTimetableStructure(null);

      setTimetableMessage("");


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

        setSessionDocuments([]);

        setSchemeType("");

        setSchemeValues([]);

        setSections([]);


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


        setFilters(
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


        setSessions([]);

        setSessionDocuments([]);

        setSections([]);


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

            schemeValue:
              "",

            section:
              ""

          })
        );


        setSessions([]);

        setSessionDocuments([]);

        setSections([]);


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

        setFilters(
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


        return;

      }


      /* =====================================================
         SEMESTER / YEAR
      ===================================================== */

      if (
        name ===
        "schemeValue"
      ) {

        setFilters(
          prev => ({

            ...prev,

            schemeValue:
              value,

            section:
              ""

          })
        );


        setSections([]);


        if (

          value &&

          filters.session &&

          filters.branchId

        ) {

          await loadSections(

            filters.session,

            value,

            sessionDocuments,

            filters.branchId,

            schemeType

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

        setFilters(
          prev => ({

            ...prev,

            section:
              value

          })
        );

      }

    };


  /* =========================================================
     CLEAR FILTERS
  ========================================================= */

  const clearFilters = () => {

    setFilters({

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

    setSessionDocuments([]);

    setSections([]);

    setSchemeType("");

    setSchemeValues([]);

    setTimetableRecord(null);

    setTimetableStructure(null);

    setTimetableMessage("");

  };


  /* =========================================================
     FIND TIMETABLE
  ========================================================= */

  const findTimetable =
    async ({
      collegeId,
      departmentId,
      branchId,
      session,
      schemeValue,
      section
    }) => {

      if (

        !collegeId ||

        !departmentId ||

        !branchId ||

        !session ||

        !schemeValue ||

        !section

      ) {

        return null;

      }


      /*
       * Firestore basic query.
       *
       * Remaining matching is done locally
       * to avoid unnecessary composite indexes.
       */

      const timetableQuery =
        query(

          collection(
            db,
            "timetables"
          ),

          where(
            "collegeId",
            "==",
            collegeId
          ),

          where(
            "departmentId",
            "==",
            departmentId
          ),

          where(
            "branchId",
            "==",
            branchId
          )

        );


      const snap =
        await getDocs(
          timetableQuery
        );


      const timetableList =
        snap.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      /*
       * Exact class match:
       *
       * Session
       * Semester / Year
       * Section
       */

      const found =
        timetableList.find(
          record => {

            return (

              sameValue(
                record.session,
                session
              ) &&

              sameValue(
                record.schemeValue,
                schemeValue
              ) &&

              sameValue(
                record.section,
                section
              )

            );

          }
        );


      return (
        found || null
      );

    };


  /* =========================================================
     LOAD TIMETABLE CONFIG
  ========================================================= */

  const loadTimetableStructure =
    async structureId => {

      if (!structureId) {

        return null;

      }


      /* =====================================================
         DIRECT timetable_configs/{structureId}
      ===================================================== */

      try {

        const structureRef =
          doc(

            db,

            "timetable_configs",

            structureId

          );


        const structureSnap =
          await getDoc(
            structureRef
          );


        if (
          structureSnap.exists()
        ) {

          return {

            id:
              structureSnap.id,

            ...structureSnap.data()

          };

        }


      } catch (error) {

        console.warn(
          "Direct Structure Lookup:",
          error
        );

      }


      /* =====================================================
         FALLBACK
      ===================================================== */

      try {

        const snap =
          await getDocs(

            collection(
              db,
              "timetable_configs"
            )

          );


        const list =
          snap.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        return (

          list.find(
            item =>
              item.id ===
              structureId
          ) ||

          null

        );


      } catch (error) {

        console.error(
          "Structure Error:",
          error
        );


        return null;

      }

    };


  /* =========================================================
     LOAD SELECTED TIMETABLE
  ========================================================= */

  const loadTimetable =
    async criteria => {

      try {

        setLoading(true);

        setTimetableMessage("");

        setTimetableRecord(null);

        setTimetableStructure(null);


        const record =
          await findTimetable(
            criteria
          );


        if (!record) {

          setTimetableMessage(
            "No timetable found for the selected class and section."
          );

          return;

        }


        const structure =
          await loadTimetableStructure(
            record.structureId
          );


        setTimetableRecord(
          record
        );


        setTimetableStructure(
          structure
        );


        if (!structure) {

          setTimetableMessage(
            "Timetable found, but timetable structure/configuration is missing."
          );

        }


      } catch (error) {

        console.error(
          "Timetable Load Error:",
          error
        );


        setTimetableMessage(
          "Unable to load timetable."
        );


      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     ADMIN LOAD
  ========================================================= */

  const loadAdminTimetable =
    async () => {

      if (

        !filters.collegeId ||

        !filters.departmentId ||

        !filters.branchId ||

        !filters.session ||

        !filters.schemeValue ||

        !filters.section

      ) {

        alert(
          "Please select College, Department, Branch, Session, Semester/Year and Section."
        );

        return;

      }


      await loadTimetable(
        filters
      );

    };


  /* =========================================================
     STUDENT AUTOMATIC LOAD
  ========================================================= */

  const loadStudentTimetable =
    async student => {

      const criteria = {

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

        schemeValue:
          getStudentSemester(
            student
          ),

        section:
          student.section ||
          ""

      };


      /*
       * Helpful validation.
       */

      if (

        !criteria.collegeId ||

        !criteria.departmentId ||

        !criteria.branchId ||

        !criteria.session ||

        !criteria.schemeValue ||

        !criteria.section

      ) {

        setTimetableMessage(
          "Your academic profile is incomplete. College, Department, Branch, Session, Semester/Year and Section are required."
        );

        return;

      }


      await loadTimetable(
        criteria
      );

    };


  /* =========================================================
     TIMETABLE STATISTICS
  ========================================================= */

  const statistics =
    useMemo(() => {

      if (!timetableRecord) {

        return {

          lectures: 0,

          lunches: 0,

          activities: 0,

          subjects: [],

          faculty: [],

          rooms: []

        };

      }


      const cells =
        Object.values(
          timetableRecord.timetable ||
          {}
        )

          .map(
            value =>
              normalizeCell(
                value
              )
          )

          .filter(
            cell =>
              hasTimetableEntry(
                cell
              )
          );


      const lectures =
        cells.filter(
          cell =>
            cell.slotType ===
            "LECTURE"
        );


      const lunches =
        cells.filter(
          cell =>
            cell.slotType ===
            "LUNCH"
        );


      const activities =
        cells.filter(
          cell =>
            cell.slotType ===
            "ACTIVITY"
        );


      return {

        lectures:
          lectures.length,

        lunches:
          lunches.length,

        activities:
          activities.length,


        subjects:
          uniqueArray(

            lectures.map(
              cell =>
                cell.subjectCode
                  ? `${cell.subjectCode} - ${cell.subjectName}`
                  : cell.subjectName
            )

          ),


        faculty:
          uniqueArray(

            lectures.map(
              cell =>
                cell.facultyName
            )

          ),


        rooms:
          uniqueArray(

            cells.map(
              cell =>
                cell.roomNo
            )

          )

      };


    }, [
      timetableRecord
    ]);


  /* =========================================================
     ESCAPE HTML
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
     PRINT / PDF
  ========================================================= */

  const printTimetable = () => {

    if (

      !timetableRecord ||

      !timetableStructure

    ) {

      alert(
        "No timetable available."
      );

      return;

    }


    const record =
      timetableRecord;


    const structure =
      timetableStructure;


    const html = `

      <html>

      <head>

        <title>
          Timetable
        </title>


        <style>

          @page {

            size:
              A4 landscape;

            margin:
              10mm;

          }


          body {

            font-family:
              Arial,
              sans-serif;

            color:
              #222;

          }


          h2,
          h3,
          p {

            text-align:
              center;

            margin:
              5px 0;

          }


          table {

            width:
              100%;

            border-collapse:
              collapse;

            margin-top:
              18px;

          }


          th,
          td {

            border:
              1px solid #333;

            padding:
              7px;

            text-align:
              center;

            vertical-align:
              middle;

            font-size:
              10px;

          }


          th {

            background:
              #f0f3f6;

          }


          .subject {

            font-weight:
              bold;

            font-size:
              11px;

          }


          .faculty {

            margin-top:
              4px;

          }


          .room {

            margin-top:
              4px;

            font-weight:
              bold;

          }


          .lunch {

            background:
              #fff4d4;

            font-size:
              13px;

            font-weight:
              bold;

          }


          .activity {

            background:
              #edf7ff;

            font-size:
              11px;

            font-weight:
              bold;

          }

        </style>

      </head>


      <body>


        <h2>

          ${escapeHtml(
            record.collegeName ||
            ""
          )}

        </h2>


        <h3>

          ${escapeHtml(
            record.departmentName ||
            ""
          )}

          -

          ${escapeHtml(
            record.branchName ||
            ""
          )}

        </h3>


        <p>

          Session:

          <strong>

            ${escapeHtml(
              record.session
            )}

          </strong>


          &nbsp; | &nbsp;


          ${
            record.schemeType ===
            "year"
              ? "Year"
              : "Semester"
          }:


          <strong>

            ${escapeHtml(
              record.schemeValue
            )}

          </strong>


          &nbsp; | &nbsp;


          Section:

          <strong>

            ${escapeHtml(
              record.section
            )}

          </strong>

        </p>


        <table>


          <thead>

            <tr>

              <th>
                Day
              </th>


              ${structure.periods
                .map(
                  period => `

                    <th>

                      Period
                      ${escapeHtml(
                        period.period
                      )}

                      <br/>

                      ${escapeHtml(
                        period.from
                      )}

                      -

                      ${escapeHtml(
                        period.to
                      )}

                    </th>

                  `
                )
                .join("")}

            </tr>

          </thead>


          <tbody>


            ${structure.workingDays
              .map(
                day => `

                  <tr>

                    <td>

                      <strong>
                        ${escapeHtml(
                          day
                        )}
                      </strong>

                    </td>


                    ${structure.periods
                      .map(
                        period => {

                          const cell =
                            normalizeCell(

                              record
                                .timetable?.[
                                  `${day}_${period.period}`
                                ]

                            );


                          if (
                            !hasTimetableEntry(
                              cell
                            )
                          ) {

                            return (
                              "<td>-</td>"
                            );

                          }


                          if (
                            cell.slotType ===
                            "LUNCH"
                          ) {

                            return `

                              <td class="lunch">

                                LUNCH

                                ${
                                  cell.roomNo
                                    ? `
                                      <div class="room">
                                        Room:
                                        ${escapeHtml(
                                          cell.roomNo
                                        )}
                                      </div>
                                    `
                                    : ""
                                }

                              </td>

                            `;

                          }


                          if (
                            cell.slotType ===
                            "ACTIVITY"
                          ) {

                            return `

                              <td class="activity">

                                ${escapeHtml(
                                  cell.activityName
                                )}

                                ${
                                  cell.roomNo
                                    ? `
                                      <div class="room">
                                        Room:
                                        ${escapeHtml(
                                          cell.roomNo
                                        )}
                                      </div>
                                    `
                                    : ""
                                }

                              </td>

                            `;

                          }


                          return `

                            <td>

                              <div class="subject">

                                ${escapeHtml(
                                  cell.subjectName
                                )}

                              </div>


                              <div>

                                ${cell.subjectCode
                                  ? `(${escapeHtml(
                                      cell.subjectCode
                                    )})`
                                  : ""
                                }

                              </div>


                              <div class="faculty">

                                Faculty:

                                ${escapeHtml(
                                  cell.facultyName ||
                                  "-"
                                )}

                              </div>


                              ${
                                cell.roomNo
                                  ? `
                                    <div class="room">

                                      Room:
                                      ${escapeHtml(
                                        cell.roomNo
                                      )}

                                    </div>
                                  `
                                  : ""
                              }

                            </td>

                          `;

                        }
                      )
                      .join("")}

                  </tr>

                `
              )
              .join("")}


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
        "Please allow popup to print timetable."
      );

      return;

    }


    printWindow.document.write(
      html
    );


    printWindow.document.close();


    printWindow.focus();


    setTimeout(
      () => {

        printWindow.print();

      },
      300
    );

  };


  /* =========================================================
     EXPORT EXCEL
  ========================================================= */

  const exportExcel = () => {

    if (

      !timetableRecord ||

      !timetableStructure

    ) {

      alert(
        "No timetable available."
      );

      return;

    }


    const record =
      timetableRecord;


    let html = `

      <table border="1">

        <thead>

          <tr>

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
              Day
            </th>

            <th>
              Period
            </th>

            <th>
              Time
            </th>

            <th>
              Type
            </th>

            <th>
              Subject Code
            </th>

            <th>
              Subject
            </th>

            <th>
              Faculty
            </th>

            <th>
              Activity
            </th>

            <th>
              Room
            </th>

          </tr>

        </thead>

        <tbody>

    `;


    timetableStructure
      .workingDays
      .forEach(
        day => {


          timetableStructure
            .periods
            .forEach(
              period => {


                const cell =
                  normalizeCell(

                    record
                      .timetable?.[
                        `${day}_${period.period}`
                      ]

                  );


                if (
                  !hasTimetableEntry(
                    cell
                  )
                ) {

                  return;

                }


                html += `

                  <tr>


                    <td>
                      ${escapeHtml(
                        record.collegeName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        record.departmentName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        record.branchName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        record.session
                      )}
                    </td>


                    <td>

                      ${escapeHtml(
                        record.schemeType
                      )}

                      ${escapeHtml(
                        record.schemeValue
                      )}

                    </td>


                    <td>
                      ${escapeHtml(
                        record.section
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        day
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        period.period
                      )}
                    </td>


                    <td>

                      ${escapeHtml(
                        period.from
                      )}

                      -

                      ${escapeHtml(
                        period.to
                      )}

                    </td>


                    <td>
                      ${escapeHtml(
                        cell.slotType
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        cell.subjectCode
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        cell.subjectName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        cell.facultyName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        cell.activityName
                      )}
                    </td>


                    <td>
                      ${escapeHtml(
                        cell.roomNo
                      )}
                    </td>


                  </tr>

                `;

              }
            );

        }
      );


    html += `

        </tbody>

      </table>

    `;


    const blob =
      new Blob(
        [html],
        {
          type:
            "application/vnd.ms-excel"
        }
      );


    const url =
      URL.createObjectURL(
        blob
      );


    const link =
      document.createElement(
        "a"
      );


    link.href =
      url;


    link.download =

      `Timetable_${
        record.branchName ||
        "Class"
      }_${
        record.schemeValue ||
        ""
      }_${
        record.section ||
        ""
      }.xls`;


    link.click();


    URL.revokeObjectURL(
      url
    );

  };


  /* =========================================================
     AUTH LOADING
  ========================================================= */

  if (!authReady) {

    return (

      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          minHeight:
            "75vh"
        }}
      >

        <div className="text-center">

          <div
            className="spinner-border text-primary"
            role="status"
          />

          <div className="mt-3">
            Loading timetable...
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
          SAME THEME STYLE
      ===================================================== */}

      <style>

        {`

          .student-timetable-page {
            font-size: 13px;
            color: #26364a;
          }


          .tt-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #ffffff;
            box-shadow: 0 3px 12px rgba(36,56,87,.05);
          }


          .tt-card-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }


          .tt-title {
            color: #18283e;
            font-size: 15px;
            font-weight: 700;
          }


          .tt-subtitle {
            color: #718096;
            font-size: 11px;
            margin-top: 3px;
          }


          .tt-label {
            display: block;
            font-size: 12px;
            color: #34455d;
            font-weight: 600;
            margin-bottom: 5px;
          }


          .tt-control {
            min-height: 39px;
            border-color: #ccd8e6;
            font-size: 13px;
          }


          .tt-summary-box {
            border: 1px solid #e0e8f1;
            background: #fff;
            padding: 14px;
            height: 100%;
            border-radius: 7px;
          }


          .tt-summary-box small {
            font-size: 11px;
            font-weight: 600;
            color: #718096;
          }


          .tt-summary-box h5 {
            margin: 5px 0 0 0;
            color: #263b53;
            font-weight: 700;
          }


          .student-profile-box {
            background: #f7faff;
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            padding: 14px;
          }


          .student-profile-label {
            color: #718096;
            font-size: 10px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: .3px;
          }


          .student-profile-value {
            margin-top: 3px;
            color: #24364e;
            font-size: 12px;
            font-weight: 700;
          }


          .timetable-view-table {
            min-width: 1200px;
            margin-bottom: 0;
          }


          .timetable-view-table thead th {
            background: #f5f8fc;
            color: #24364e;
            text-align: center;
            vertical-align: middle;
            font-size: 11px;
            white-space: nowrap;
          }


          .timetable-view-table tbody td {
            vertical-align: middle;
            text-align: center;
            padding: 8px;
            min-width: 185px;
          }


          .timetable-day {
            width: 105px;
            min-width: 105px !important;
            background: #fafcff;
            color: #263b53;
            font-weight: 700;
            font-size: 12px;
          }


          .lecture-display {
            background: #f6faff;
            border: 1px solid #dce9f4;
            padding: 8px;
            min-height: 92px;
            display: flex;
            flex-direction: column;
            justify-content: center;
          }


          .lecture-subject {
            color: #23435e;
            font-size: 11px;
            font-weight: 700;
            line-height: 1.4;
          }


          .lecture-code {
            color: #718096;
            font-size: 10px;
            margin-top: 2px;
          }


          .lecture-faculty {
            color: #53718a;
            font-size: 10px;
            margin-top: 5px;
          }


          .lecture-room {
            color: #7c5c1e;
            font-size: 10px;
            font-weight: 600;
            margin-top: 4px;
          }


          .lunch-display {
            background: #fff5d9;
            border: 1px solid #ecd79f;
            color: #745516;
            font-weight: 700;
            padding: 15px 8px;
            min-height: 92px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-direction: column;
          }


          .activity-display {
            background: #edf7ff;
            border: 1px solid #cee3f2;
            color: #345f7d;
            font-weight: 700;
            padding: 15px 8px;
            min-height: 92px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-direction: column;
          }


          .empty-display {
            min-height: 92px;
            display: flex;
            justify-content: center;
            align-items: center;
            color: #a2afbd;
          }


          .tt-toolbar {
            background: #f7faff;
            border: 1px solid #e0e8f1;
            padding: 12px;
          }


          .mini-chip {
            display: inline-block;
            margin: 2px;
            padding: 3px 7px;
            border: 1px solid #dae6ef;
            background: #f2f7fb;
            color: #49657c;
            font-size: 10px;
            border-radius: 3px;
          }


          .room-chip {
            background: #fff8e9;
            border-color: #ead9b6;
            color: #805f25;
          }


          @media print {

            .no-print {
              display: none !important;
            }

            .tt-card {
              box-shadow: none !important;
            }

          }

        `}

      </style>


      <div className="student-timetable-page">


        {/* =====================================================
            PAGE HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Academics
            </li>

            <li className="breadcrumb-item active">
              Timetable
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              ADMIN FILTERS
          ===================================================== */}

          {isAdmin && (

            <div className="card tt-card mb-3 no-print">


              <div className="tt-card-header">

                <div className="d-flex justify-content-between align-items-center">

                  <div>

                    <div className="tt-title">
                      View Student Timetable
                    </div>

                    <div className="tt-subtitle">
                      Select academic details to view class-wise timetable.
                    </div>

                  </div>


                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={
                      clearFilters
                    }
                  >
                    Clear
                  </button>

                </div>

              </div>


              <div className="card-body">

                <div className="row">


                  {/* COLLEGE */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">
                      College
                    </label>

                    <select
                      className="form-control tt-control"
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
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* DEPARTMENT */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">
                      Department
                    </label>

                    <select
                      className="form-control tt-control"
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
                        Select Department
                      </option>

                      {departments.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* BRANCH */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">
                      Branch
                    </label>

                    <select
                      className="form-control tt-control"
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
                        Select Branch
                      </option>

                      {branches.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* SESSION */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">
                      Session
                    </label>

                    <select
                      className="form-control tt-control"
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
                        Select Session
                      </option>

                      {sessions.map(
                        (
                          item,
                          index
                        ) => (

                          <option
                            key={
                              index
                            }
                            value={
                              item
                            }
                          >
                            {item}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* SEMESTER / YEAR */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">

                      {schemeType ===
                      "year"
                        ? "Year"
                        : "Semester"
                      }

                    </label>

                    <select
                      className="form-control tt-control"
                      name="schemeValue"
                      value={
                        filters.schemeValue
                      }
                      disabled={
                        !filters.session
                      }
                      onChange={
                        handleFilterChange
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
                        (
                          item,
                          index
                        ) => (

                          <option
                            key={index}
                            value={item}
                          >
                            {item}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* SECTION */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="tt-label">
                      Section
                    </label>

                    <select
                      className="form-control tt-control"
                      name="section"
                      value={
                        filters.section
                      }
                      disabled={
                        !filters.schemeValue
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        Select Section
                      </option>

                      {sections.map(
                        (
                          item,
                          index
                        ) => (

                          <option
                            key={index}
                            value={item}
                          >
                            {item}
                          </option>

                        )
                      )}

                    </select>

                  </div>

                </div>


                <div className="text-end">

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={

                      loading ||

                      !filters.collegeId ||

                      !filters.departmentId ||

                      !filters.branchId ||

                      !filters.session ||

                      !filters.schemeValue ||

                      !filters.section

                    }
                    onClick={
                      loadAdminTimetable
                    }
                  >

                    {loading
                      ? "Loading Timetable..."
                      : "View Timetable"
                    }

                  </button>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              STUDENT DETAILS

              ONLY STUDENT LOGIN
          ===================================================== */}

          {!isAdmin &&
            loggedInStudent && (

            <div className="student-profile-box mb-3">

              <div className="row">


                <div className="col-xl-3 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Student
                  </div>

                  <div className="student-profile-value">

                    {loggedInStudent.name ||
                     loggedInStudent.studentName ||
                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Roll Number
                  </div>

                  <div className="student-profile-value">

                    {loggedInStudent.rollNumber ||
                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Course / Branch
                  </div>

                  <div className="student-profile-value">

                    {loggedInStudent.branchName ||
                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Semester / Year
                  </div>

                  <div className="student-profile-value">

                    {getStudentSemester(
                      loggedInStudent
                    ) || "-"}

                  </div>

                </div>


                <div className="col-xl-1 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Section
                  </div>

                  <div className="student-profile-value">

                    {loggedInStudent.section ||
                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="student-profile-label">
                    Session
                  </div>

                  <div className="student-profile-value">

                    {loggedInStudent.session ||
                     "-"}

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              LOADING
          ===================================================== */}

          {loading && (

            <div className="card tt-card">

              <div className="card-body text-center py-5">

                <div
                  className="spinner-border text-primary"
                  role="status"
                />

                <div className="mt-3 text-muted">
                  Loading timetable...
                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              MESSAGE
          ===================================================== */}

          {!loading &&
            timetableMessage && (

            <div className="alert alert-warning">

              {timetableMessage}

            </div>

          )}


          {/* =====================================================
              TIMETABLE RESULT
          ===================================================== */}

          {!loading &&
            timetableRecord &&
            timetableStructure && (

            <>


              {/* =================================================
                  SUMMARY
              ================================================= */}

              <div className="row mb-3">


                <div className="col-xl-3 col-md-6 mb-3">

                  <div className="tt-summary-box">

                    <small>
                      Lectures
                    </small>

                    <h5>
                      {statistics.lectures}
                    </h5>

                  </div>

                </div>


                <div className="col-xl-3 col-md-6 mb-3">

                  <div className="tt-summary-box">

                    <small>
                      Lunch
                    </small>

                    <h5>
                      {statistics.lunches}
                    </h5>

                  </div>

                </div>


                <div className="col-xl-3 col-md-6 mb-3">

                  <div className="tt-summary-box">

                    <small>
                      Activities
                    </small>

                    <h5>
                      {statistics.activities}
                    </h5>

                  </div>

                </div>


                <div className="col-xl-3 col-md-6 mb-3">

                  <div className="tt-summary-box">

                    <small>
                      Rooms
                    </small>

                    <div className="mt-2">

                      {!statistics.rooms.length
                        ? "-"
                        : statistics.rooms.map(
                            (
                              room,
                              index
                            ) => (

                              <span
                                key={
                                  index
                                }
                                className="mini-chip room-chip"
                              >
                                {room}
                              </span>

                            )
                          )
                      }

                    </div>

                  </div>

                </div>

              </div>


              {/* =================================================
                  TIMETABLE CARD
              ================================================= */}

              <div className="card tt-card">


                <div className="tt-card-header">

                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">


                    <div>

                      <div className="tt-title">
                        Weekly Timetable
                      </div>

                      <div className="tt-subtitle">

                        {timetableRecord.collegeName ||
                         "-"}

                        {" • "}

                        {timetableRecord.departmentName ||
                         "-"}

                        {" • "}

                        {timetableRecord.branchName ||
                         "-"}

                        {" • "}

                        {timetableRecord.session ||
                         "-"}

                        {" • "}

                        {timetableRecord.schemeType ===
                        "year"
                          ? "Year"
                          : "Semester"
                        }

                        {" "}

                        {timetableRecord.schemeValue}

                        {" • Section "}

                        {timetableRecord.section}

                      </div>

                    </div>


                    <div className="no-print">

                      <button
                        type="button"
                        className="btn btn-outline-success btn-sm me-2"
                        onClick={
                          exportExcel
                        }
                      >
                        Export Excel
                      </button>


                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={
                          printTimetable
                        }
                      >
                        Print / PDF
                      </button>

                    </div>

                  </div>

                </div>


                <div className="card-body">

                  <div className="table-responsive">

                    <table className="table table-bordered timetable-view-table">


                      <thead>

                        <tr>

                          <th>
                            Day
                          </th>


                          {timetableStructure
                            .periods
                            .map(
                              period => (

                                <th
                                  key={
                                    period.period
                                  }
                                >

                                  Period{" "}
                                  {period.period}

                                  <br />

                                  <span
                                    style={{
                                      fontWeight: 400,
                                      color: "#718096"
                                    }}
                                  >

                                    {period.from}

                                    {" - "}

                                    {period.to}

                                  </span>

                                </th>

                              )
                            )}

                        </tr>

                      </thead>


                      <tbody>


                        {timetableStructure
                          .workingDays
                          .map(
                            day => (

                              <tr key={day}>


                                <td className="timetable-day">

                                  {day}

                                </td>


                                {timetableStructure
                                  .periods
                                  .map(
                                    period => {


                                      const key =

                                        `${day}_${period.period}`;


                                      const cell =
                                        normalizeCell(

                                          timetableRecord
                                            .timetable?.[
                                              key
                                            ]

                                        );


                                      return (

                                        <td
                                          key={
                                            period.period
                                          }
                                        >


                                          {/* EMPTY */}

                                          {!hasTimetableEntry(
                                            cell
                                          ) ? (

                                            <div className="empty-display">
                                              —
                                            </div>

                                          ) :


                                          /* LUNCH */

                                          cell.slotType ===
                                          "LUNCH" ? (

                                            <div className="lunch-display">

                                              <div>
                                                LUNCH
                                              </div>


                                              {cell.roomNo && (

                                                <div
                                                  style={{
                                                    marginTop: "5px",
                                                    fontSize: "10px"
                                                  }}
                                                >

                                                  Room:{" "}
                                                  {cell.roomNo}

                                                </div>

                                              )}

                                            </div>

                                          ) :


                                          /* ACTIVITY */

                                          cell.slotType ===
                                          "ACTIVITY" ? (

                                            <div className="activity-display">

                                              <div>

                                                {cell.activityName}

                                              </div>


                                              {cell.roomNo && (

                                                <div
                                                  style={{
                                                    marginTop: "5px",
                                                    fontSize: "10px"
                                                  }}
                                                >

                                                  Room:{" "}
                                                  {cell.roomNo}

                                                </div>

                                              )}

                                            </div>

                                          ) :


                                          /* LECTURE */

                                          (

                                            <div className="lecture-display">


                                              <div className="lecture-subject">

                                                {cell.subjectName ||
                                                 "-"}

                                              </div>


                                              {cell.subjectCode && (

                                                <div className="lecture-code">

                                                  ({cell.subjectCode})

                                                </div>

                                              )}


                                              <div className="lecture-faculty">

                                                Faculty:{" "}

                                                <strong>

                                                  {cell.facultyName ||
                                                   "-"}

                                                </strong>

                                              </div>


                                              {cell.roomNo && (

                                                <div className="lecture-room">

                                                  Room:{" "}
                                                  {cell.roomNo}

                                                </div>

                                              )}


                                            </div>

                                          )}

                                        </td>

                                      );

                                    }
                                  )}

                              </tr>

                            )
                          )}


                      </tbody>

                    </table>

                  </div>

                </div>

              </div>

            </>

          )}


          {/* =====================================================
              ADMIN EMPTY STATE
          ===================================================== */}

          {!loading &&
            isAdmin &&
            !timetableRecord &&
            !timetableMessage && (

            <div className="card tt-card">

              <div className="card-body text-center py-5">

                <div
                  style={{
                    fontSize: "30px",
                    marginBottom: "10px"
                  }}
                >
                  📅
                </div>

                <h6 className="fw-bold">
                  Select Academic Details
                </h6>

                <p className="text-muted mb-0">

                  Select College, Department,
                  Branch, Session, Semester /
                  Year and Section to view the
                  timetable.

                </p>

              </div>

            </div>

          )}

        </div>

      </div>

    </div>

  );

};


export default StudentTimetableInd;
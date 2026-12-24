import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "firebase/firestore";

import {
  onAuthStateChanged
} from "firebase/auth";

import * as XLSX from "xlsx";

import {
  auth,
  db
} from "../firebase/firebase";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


/* =========================================================
   ROLE HELPER
========================================================= */

const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


/* =========================================================
   EXAM SCHEDULE
========================================================= */

const AddExamSchedule = () => {

  const fileInputRef = useRef(null);


  /* =======================================================
     PAGE PERMISSIONS
  ======================================================= */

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
    ) === "superadmin";


  /* =======================================================
     CURRENT ERP USER
  ======================================================= */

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


  const [
    scopedCollegeId,
    setScopedCollegeId
  ] = useState("");


  const currentUserCollegeKey =

    currentERPUser?.collegeId ||

    currentERPUser?.college?.id ||

    currentERPUser?.college?.value ||

    currentERPUser?.collegeCode ||

    (
      typeof currentERPUser?.college ===
      "string"

        ? currentERPUser.college

        : ""
    ) ||

    currentERPUser?.collegeName ||

    "";


  /* =======================================================
     FORM
  ======================================================= */

  const [
    form,
    setForm
  ] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    session: "",

    schemeValue: ""

  });


  /* =======================================================
     MASTER DATA
  ======================================================= */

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
  ] = useState("");


  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);


  const [
    subjects,
    setSubjects
  ] = useState([]);


  const [
    facultyList,
    setFacultyList
  ] = useState([]);


  const [
    availableExamTypes,
    setAvailableExamTypes
  ] = useState([]);


  /* =======================================================
     SCHEDULE SELECTION
  ======================================================= */

  const [
    examType,
    setExamType
  ] = useState("");


  const [
    selectedSections,
    setSelectedSections
  ] = useState([]);


  const [
    selectedSubjects,
    setSelectedSubjects
  ] = useState([]);


  const [
    selectedFaculty,
    setSelectedFaculty
  ] = useState([]);


  const [
    examDate,
    setExamDate
  ] = useState("");


  const [
    examTime,
    setExamTime
  ] = useState("");


  const [
    roomNo,
    setRoomNo
  ] = useState("");


  const [
    remarks,
    setRemarks
  ] = useState("");


  /* =======================================================
     RECORDS / UI
  ======================================================= */

  const [
    examSchedules,
    setExamSchedules
  ] = useState([]);


  const [
    editId,
    setEditId
  ] = useState(null);


  const [
    searchTerm,
    setSearchTerm
  ] = useState("");


  const [
    subjectSearch,
    setSubjectSearch
  ] = useState("");


  const [
    facultySearch,
    setFacultySearch
  ] = useState("");


  const [
    loading,
    setLoading
  ] = useState(false);


  const [
    dependencyLoading,
    setDependencyLoading
  ] = useState(false);


  const [
    message,
    setMessage
  ] = useState({

    type: "",

    text: ""

  });


  /* =======================================================
     IMPORT
  ======================================================= */

  const [
    importRows,
    setImportRows
  ] = useState([]);


  const [
    importFileName,
    setImportFileName
  ] = useState("");


  const [
    importing,
    setImporting
  ] = useState(false);


  /* =======================================================
     BASIC HELPERS
  ======================================================= */

  const text = value =>
    String(
      value ?? ""
    ).trim();


  const lower = value =>
    text(
      value
    ).toLowerCase();


  const sameValue = (
    first,
    second
  ) =>
    lower(first) ===
    lower(second);


  const uniqueStrings = (
    values = []
  ) => {

    const seen =
      new Set();


    return values

      .map(
        value =>
          text(value)
      )

      .filter(Boolean)

      .filter(
        value => {

          const key =
            lower(value);


          if (
            seen.has(key)
          ) {

            return false;

          }


          seen.add(key);


          return true;

        }
      );

  };


  const getSessionValue = (
    data = {}
  ) =>

    text(

      data.session ||

      data.sessionName ||

      data.academicSession ||

      data.academicYear

    );


  const getSchemeValue = (
    data = {}
  ) =>

    text(

      data.schemeValue ||

      data.semesterId ||

      data.semester ||

      data.semesterName ||

      data.yearId ||

      data.year ||

      data.scheme

    );


  /* =======================================================
     SECTION HELPERS
  ======================================================= */

  const getSectionLabel = (
    section
  ) => {

    if (
      typeof section ===
        "string" ||

      typeof section ===
        "number"
    ) {

      return text(
        section
      );

    }


    if (
      section &&
      typeof section ===
        "object"
    ) {

      return text(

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


  const extractSectionsFromRecord = (
    data = {}
  ) => {

    const result =
      [];


    if (
      Array.isArray(
        data.sections
      )
    ) {

      data.sections.forEach(
        section =>

          result.push(
            getSectionLabel(
              section
            )
          )

      );

    }


    if (
      Array.isArray(
        data.sectionNames
      )
    ) {

      data.sectionNames.forEach(
        section =>

          result.push(
            getSectionLabel(
              section
            )
          )

      );

    }


    [

      data.section,

      data.sectionName,

      data.name

    ].forEach(
      section => {

        if (section) {

          result.push(
            getSectionLabel(
              section
            )
          );

        }

      }
    );


    return uniqueStrings(
      result
    );

  };


  /* =======================================================
     DATE FORMAT
  ======================================================= */

  const formatDateForInput = value => {

    if (!value) {

      return "";

    }


    if (
      value instanceof Date &&
      !Number.isNaN(
        value.getTime()
      )
    ) {

      const year =
        value.getFullYear();


      const month =
        String(
          value.getMonth() + 1
        ).padStart(
          2,
          "0"
        );


      const day =
        String(
          value.getDate()
        ).padStart(
          2,
          "0"
        );


      return `${year}-${month}-${day}`;

    }


    if (
      typeof value ===
      "number"
    ) {

      const parsed =
        XLSX.SSF.parse_date_code(
          value
        );


      if (parsed) {

        return (
          `${parsed.y}-` +

          `${String(parsed.m).padStart(2, "0")}-` +

          `${String(parsed.d).padStart(2, "0")}`
        );

      }

    }


    const raw =
      text(
        value
      );


    if (!raw) {

      return "";

    }


    if (
      /^\d{4}-\d{2}-\d{2}$/.test(
        raw
      )
    ) {

      return raw;

    }


    const match =
      raw.match(
        /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/
      );


    if (match) {

      return (

        `${match[3]}-` +

        `${String(match[2]).padStart(2, "0")}-` +

        `${String(match[1]).padStart(2, "0")}`

      );

    }


    const parsed =
      new Date(
        raw
      );


    if (
      !Number.isNaN(
        parsed.getTime()
      )
    ) {

      return formatDateForInput(
        parsed
      );

    }


    return "";

  };


  /* =======================================================
     TIME FORMAT
  ======================================================= */

  const formatTimeForInput = value => {

    if (
      value === null ||

      value === undefined ||

      value === ""
    ) {

      return "";

    }


    if (
      typeof value ===
      "number"
    ) {

      const totalMinutes =
        Math.round(
          value *
          24 *
          60
        );


      const hours =
        String(
          Math.floor(
            totalMinutes / 60
          ) % 24
        ).padStart(
          2,
          "0"
        );


      const minutes =
        String(
          totalMinutes % 60
        ).padStart(
          2,
          "0"
        );


      return `${hours}:${minutes}`;

    }


    const raw =
      text(
        value
      );


    if (
      /^\d{1,2}:\d{2}$/.test(
        raw
      )
    ) {

      const [
        hours,
        minutes
      ] =
        raw.split(":");


      return (

        `${String(hours).padStart(2, "0")}:` +

        `${minutes}`

      );

    }


    const ampm =
      raw.match(
        /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i
      );


    if (ampm) {

      let hour =
        Number(
          ampm[1]
        );


      const minute =
        ampm[2];


      const marker =
        ampm[3]
          .toUpperCase();


      if (
        marker === "PM" &&
        hour !== 12
      ) {

        hour += 12;

      }


      if (
        marker === "AM" &&
        hour === 12
      ) {

        hour = 0;

      }


      return (

        `${String(hour).padStart(2, "0")}:` +

        minute

      );

    }


    return "";

  };


  /* =======================================================
     MESSAGE
  ======================================================= */

  const showMessage = (
    type,
    messageText
  ) => {

    setMessage({

      type,

      text:
        messageText

    });


    window.clearTimeout(
      window.__examScheduleMessageTimer
    );


    window.__examScheduleMessageTimer =
      window.setTimeout(
        () => {

          setMessage({

            type: "",

            text: ""

          });

        },
        5000
      );

  };


  /* =======================================================
     CURRENT ERP USER
  ======================================================= */

  useEffect(
    () => {

      const unsubscribe =
        onAuthStateChanged(

          auth,

          async firebaseUser => {

            setCurrentUserLoading(
              true
            );


            setScopeError("");


            if (
              !firebaseUser
            ) {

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


                const snapshot =
                  await getDocs(
                    userQuery
                  );


                if (
                  !snapshot.empty
                ) {

                  userData = {

                    id:
                      snapshot.docs[0].id,

                    ...snapshot.docs[0].data()

                  };

                }

              }


              setCurrentERPUser(
                userData
              );

            } catch (error) {

              console.error(
                "ERP User Error:",
                error
              );


              setCurrentERPUser(
                null
              );


              setScopeError(
                "Unable to determine the logged-in ERP user."
              );

            } finally {

              setCurrentUserLoading(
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


  /* =======================================================
     RESOLVE USER COLLEGE
  ======================================================= */

  const resolveOwnCollege =
    async () => {

      if (
        !currentUserCollegeKey
      ) {

        return null;

      }


      try {

        const directSnapshot =
          await getDoc(

            doc(
              db,
              "colleges",
              String(
                currentUserCollegeKey
              )
            )

          );


        if (
          directSnapshot.exists()
        ) {

          return {

            id:
              directSnapshot.id,

            ...directSnapshot.data()

          };

        }

      } catch (error) {

        console.warn(
          "Direct college lookup:",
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


      for (
        const field of fields
      ) {

        try {

          const snapshot =
            await getDocs(

              query(

                collection(
                  db,
                  "colleges"
                ),

                where(
                  field,
                  "==",
                  currentUserCollegeKey
                )

              )

            );


          if (
            !snapshot.empty
          ) {

            return {

              id:
                snapshot.docs[0].id,

              ...snapshot.docs[0].data()

            };

          }

        } catch (error) {

          console.warn(
            `College lookup ${field}:`,
            error
          );

        }

      }


      return null;

    };


  /* =======================================================
     COLLEGE SECURITY
  ======================================================= */

  const canAccessCollege =
    targetCollegeId => {

      if (
        isSuperAdmin
      ) {

        return true;

      }


      return (

        Boolean(
          scopedCollegeId
        ) &&

        targetCollegeId ===
          scopedCollegeId

      );

    };


  /* =======================================================
     CURRENT CONTEXT
  ======================================================= */

  const contextReady =
    Boolean(

      form.collegeId &&

      form.departmentId &&

      form.branchId &&

      form.session &&

      form.schemeValue

    );


  const canManageEntry =
    editId

      ? canEdit

      : canAdd;


  const selectedExam =
    useMemo(
      () =>

        availableExamTypes.find(
          exam =>
            exam.id ===
            examType
        ) || null,

      [
        availableExamTypes,
        examType
      ]
    );


  /* =======================================================
     MASTER NAME HELPERS
  ======================================================= */

  const getCollegeName =
    id => {

      const college =
        colleges.find(
          item =>
            item.id === id
        );


      return text(

        college?.name ||

        college?.collegeName

      );

    };


  const getDepartmentName =
    id => {

      const department =
        allDepartments.find(
          item =>
            item.id === id
        );


      return text(

        department?.name ||

        department?.departmentName

      );

    };


  const getBranchName =
    id => {

      const branch =
        allBranches.find(
          item =>
            item.id === id
        );


      return text(

        branch?.name ||

        branch?.branchName

      );

    };


  const currentCollegeName =

    isSuperAdmin

      ? "All Colleges"

      : (

          getCollegeName(
            scopedCollegeId
          ) ||

          currentERPUser?.collegeName ||

          "-"

        );


  /* =======================================================
     RESET ENTRY
  ======================================================= */

  const resetEntryForm =
    () => {

      setEditId(
        null
      );

      setExamType("");

      setSelectedSections([]);

      setSelectedSubjects([]);

      setSelectedFaculty([]);

      setExamDate("");

      setExamTime("");

      setRoomNo("");

      setRemarks("");

      setSubjectSearch("");

      setFacultySearch("");

    };


  const clearWorkingSelections =
    (
      clearExam = true
    ) => {

      if (clearExam) {

        setExamType("");

      }


      setSelectedSections([]);

      setSelectedSubjects([]);

      setSelectedFaculty([]);

      setSubjects([]);

      setFacultyList([]);

      setAvailableExamTypes([]);

      setExamDate("");

      setExamTime("");

      setRoomNo("");

      setRemarks("");

      setEditId(
        null
      );

      setImportRows([]);

      setImportFileName("");

    };


  /* =======================================================
     LOAD MASTER DATA
  ======================================================= */

  const loadMasterData =
    async () => {

      try {

        setDependencyLoading(
          true
        );


        setScopeError("");


        /* ================================================
           SUPER ADMIN
        ================================================ */

        if (
          isSuperAdmin
        ) {

          const [

            collegeSnapshot,

            departmentSnapshot,

            branchSnapshot

          ] =
            await Promise.all([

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
            collegeSnapshot.docs.map(
              item => ({

                id:
                  item.id,

                ...item.data()

              })
            );


          const departmentList =
            departmentSnapshot.docs.map(
              item => ({

                id:
                  item.id,

                ...item.data()

              })
            );


          const branchList =
            branchSnapshot.docs.map(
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


          setScopedCollegeId(
            ""
          );


          setForm({

            collegeId: "",

            departmentId: "",

            branchId: "",

            session: "",

            schemeValue: ""

          });


          setDepartments([]);

          setBranches([]);

          setSessions([]);

          setSections([]);

          setSchemeType("");

          setSchemeValues([]);

          setExamSchedules([]);

          clearWorkingSelections();


          return;

        }


        /* ================================================
           OTHER ROLES
        ================================================ */

        const ownCollege =
          await resolveOwnCollege();


        if (
          !ownCollege
        ) {

          setColleges([]);

          setAllDepartments([]);

          setAllBranches([]);

          setDepartments([]);

          setBranches([]);

          setSessions([]);

          setSections([]);

          setExamSchedules([]);

          setScopedCollegeId("");


          setScopeError(
            "Your assigned college could not be matched with the Colleges master."
          );


          return;

        }


        const departmentSnapshot =
          await getDocs(

            query(

              collection(
                db,
                "departments"
              ),

              where(
                "collegeId",
                "==",
                ownCollege.id
              )

            )

          );


        const departmentList =
          departmentSnapshot.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        const branchGroups =
          await Promise.all(

            departmentList.map(
              async department => {

                const snapshot =
                  await getDocs(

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

                    )

                  );


                return snapshot.docs

                  .map(
                    item => ({

                      id:
                        item.id,

                      ...item.data()

                    })
                  )

                  .filter(
                    branch =>

                      !branch.collegeId ||

                      branch.collegeId ===
                        ownCollege.id ||

                      branch.collegeId ===
                        currentUserCollegeKey

                  );

              }
            )

          );


        const branchList =
          branchGroups.flat();


        setColleges([
          ownCollege
        ]);


        setAllDepartments(
          departmentList
        );


        setAllBranches(
          branchList
        );


        setDepartments(
          departmentList
        );


        setBranches([]);

        setSessions([]);

        setSections([]);


        setScopedCollegeId(
          ownCollege.id
        );


        setForm({

          collegeId:
            ownCollege.id,

          departmentId: "",

          branchId: "",

          session: "",

          schemeValue: ""

        });


        setSchemeType("");

        setSchemeValues([]);

        setExamSchedules([]);

        clearWorkingSelections();

      } catch (error) {

        console.error(
          "Master Data Error:",
          error
        );


        setScopeError(
          "Could not load College / Department / Branch master data."
        );

      } finally {

        setDependencyLoading(
          false
        );

      }

    };


  /* =======================================================
     ROLE / PERMISSION INITIAL LOAD
  ======================================================= */

  useEffect(
    () => {

      if (
        permissionLoading ||
        currentUserLoading
      ) {

        return;

      }


      if (
        !canView
      ) {

        setColleges([]);

        setAllDepartments([]);

        setAllBranches([]);

        setDepartments([]);

        setBranches([]);

        setExamSchedules([]);


        return;

      }


      if (
        !isSuperAdmin &&
        !currentUserCollegeKey
      ) {

        setScopeError(
          "No college is assigned to your ERP user account."
        );


        setColleges([]);

        setAllDepartments([]);

        setAllBranches([]);

        setDepartments([]);

        setBranches([]);

        setExamSchedules([]);


        return;

      }


      loadMasterData();

    },

    [
      permissionLoading,
      currentUserLoading,
      canView,
      activeRole,
      isSuperAdmin,
      currentUserCollegeKey
    ]
  );


  /* =======================================================
     PERMISSION CHANGE
  ======================================================= */

  useEffect(
    () => {

      if (
        editId &&
        !canEdit &&
        !permissionLoading
      ) {

        resetEntryForm();

      }


      if (
        !canImport
      ) {

        setImportRows([]);

        setImportFileName("");

      }

    },

    [
      activeRole,
      canEdit,
      canImport,
      editId,
      permissionLoading
    ]
  );


  /* =======================================================
     RESET ALL
  ======================================================= */

  const resetEverything =
    () => {

      const lockedCollege =
        isSuperAdmin

          ? ""

          : scopedCollegeId;


      setForm({

        collegeId:
          lockedCollege,

        departmentId: "",

        branchId: "",

        session: "",

        schemeValue: ""

      });


      setDepartments(

        lockedCollege

          ? allDepartments.filter(
              department =>
                department.collegeId ===
                lockedCollege
            )

          : []

      );


      setBranches([]);

      setSessions([]);

      setSections([]);

      setSchemeType("");

      setSchemeValues([]);

      setExamSchedules([]);

      setSearchTerm("");

      clearWorkingSelections();

    };


  /* =======================================================
     DEPENDENCY CHANGE
  ======================================================= */

  const handleDependencyChange =
    event => {

      const {
        name,
        value
      } =
        event.target;


      /* COLLEGE */

      if (
        name ===
        "collegeId"
      ) {

        if (
          !isSuperAdmin ||
          editId
        ) {

          return;

        }


        setForm({

          collegeId:
            value,

          departmentId: "",

          branchId: "",

          session: "",

          schemeValue: ""

        });


        setDepartments(

          allDepartments.filter(
            department =>
              department.collegeId ===
              value
          )

        );


        setBranches([]);

        setSessions([]);

        setSections([]);

        setSchemeType("");

        setSchemeValues([]);

        setExamSchedules([]);

        clearWorkingSelections();


        return;

      }


      if (
        !canAccessCollege(
          form.collegeId
        )
      ) {

        return;

      }


      /* DEPARTMENT */

      if (
        name ===
        "departmentId"
      ) {

        if (editId) {

          return;

        }


        const department =
          allDepartments.find(
            item =>
              item.id ===
              value
          );


        setForm(
          previous => ({

            ...previous,

            departmentId:
              value,

            branchId: "",

            session: "",

            schemeValue: ""

          })
        );


        setBranches(

          allBranches.filter(
            branch =>
              branch.departmentId ===
              value
          )

        );


        setSessions([]);

        setSections([]);


        setSchemeType(

          lower(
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


        setExamSchedules([]);

        clearWorkingSelections();


        return;

      }


      /* BRANCH */

      if (
        name ===
        "branchId"
      ) {

        if (editId) {

          return;

        }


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
          previous => ({

            ...previous,

            branchId:
              value,

            session: "",

            schemeValue: ""

          })
        );


        const branchSchemeValues =
          Array.isArray(
            branch?.schemeValues
          )

            ? branch.schemeValues

            : [];


        const departmentSchemeValues =
          Array.isArray(
            department?.schemeValues
          )

            ? department.schemeValues

            : [];


        setSchemeType(

          lower(

            branch?.schemeType ||

            department?.schemeType

          ) ||

          "semester"

        );


        setSchemeValues(

          branchSchemeValues.length

            ? branchSchemeValues

            : departmentSchemeValues

        );


        setSessions([]);

        setSections([]);

        setExamSchedules([]);

        clearWorkingSelections();


        return;

      }


      /* SESSION */

      if (
        name ===
        "session"
      ) {

        if (editId) {

          return;

        }


        setForm(
          previous => ({

            ...previous,

            session:
              value,

            schemeValue: ""

          })
        );


        setSections([]);

        setExamSchedules([]);

        clearWorkingSelections();


        return;

      }


      /* SEMESTER / YEAR */

      if (
        name ===
        "schemeValue"
      ) {

        if (editId) {

          return;

        }


        setForm(
          previous => ({

            ...previous,

            schemeValue:
              value

          })
        );


        setSections([]);

        setExamSchedules([]);

        clearWorkingSelections();

      }

    };


  /* =======================================================
     LOAD SESSIONS
  ======================================================= */

  useEffect(
    () => {

      if (
        !form.branchId ||
        !canAccessCollege(
          form.collegeId
        )
      ) {

        setSessions([]);

        return;

      }


      let active =
        true;


      const loadSessions =
        async () => {

          try {

            setDependencyLoading(
              true
            );


            const snapshot =
              await getDocs(

                query(

                  collection(
                    db,
                    "sessions"
                  ),

                  where(
                    "branchId",
                    "==",
                    form.branchId
                  )

                )

              );


            if (!active) {

              return;

            }


            const values =
              uniqueStrings(

                snapshot.docs

                  .map(
                    item =>
                      getSessionValue(
                        item.data()
                      )
                  )

                  .filter(Boolean)

              );


            setSessions(
              values
            );

          } catch (error) {

            console.error(
              "Session Error:",
              error
            );


            if (active) {

              setSessions([]);


              showMessage(
                "danger",
                "Sessions could not be loaded for this branch."
              );

            }

          } finally {

            if (active) {

              setDependencyLoading(
                false
              );

            }

          }

        };


      loadSessions();


      return () => {

        active = false;

      };

    },

    [
      form.branchId,
      form.collegeId,
      scopedCollegeId,
      isSuperAdmin
    ]
  );


  /* =======================================================
     LOAD SECTIONS
  ======================================================= */

  const loadSections =
    async () => {

      if (
        !form.branchId ||
        !form.session ||
        !form.schemeValue
      ) {

        setSections([]);

        return [];

      }


      if (
        !canAccessCollege(
          form.collegeId
        )
      ) {

        setSections([]);

        return [];

      }


      const sectionNames =
        [];


      const sessionSnapshot =
        await getDocs(

          query(

            collection(
              db,
              "sessions"
            ),

            where(
              "branchId",
              "==",
              form.branchId
            )

          )

        );


      sessionSnapshot.docs.forEach(
        item => {

          const data =
            item.data();


          const sessionMatch =
            sameValue(

              getSessionValue(
                data
              ),

              form.session

            );


          const documentScheme =
            getSchemeValue(
              data
            );


          const schemeMatch =

            !documentScheme ||

            sameValue(
              documentScheme,
              form.schemeValue
            );


          if (
            sessionMatch &&
            schemeMatch
          ) {

            sectionNames.push(

              ...extractSectionsFromRecord(
                data
              )

            );

          }

        }
      );


      /* FALLBACK SECTIONS COLLECTION */

      if (
        !sectionNames.length
      ) {

        try {

          const sectionSnapshot =
            await getDocs(

              query(

                collection(
                  db,
                  "sections"
                ),

                where(
                  "branchId",
                  "==",
                  form.branchId
                )

              )

            );


          sectionSnapshot.docs.forEach(
            item => {

              const data =
                item.data();


              const documentSession =
                getSessionValue(
                  data
                );


              const documentScheme =
                getSchemeValue(
                  data
                );


              const sessionMatch =

                !documentSession ||

                sameValue(
                  documentSession,
                  form.session
                );


              const schemeMatch =

                !documentScheme ||

                sameValue(
                  documentScheme,
                  form.schemeValue
                );


              const collegeMatch =

                !data.collegeId ||

                data.collegeId ===
                  form.collegeId;


              const departmentMatch =

                !data.departmentId ||

                data.departmentId ===
                  form.departmentId;


              if (

                sessionMatch &&

                schemeMatch &&

                collegeMatch &&

                departmentMatch

              ) {

                sectionNames.push(

                  ...extractSectionsFromRecord(
                    data
                  )

                );

              }

            }
          );

        } catch (error) {

          console.warn(
            "Sections fallback:",
            error
          );

        }

      }


      const finalSections =
        uniqueStrings(
          sectionNames
        ).sort(
          (
            first,
            second
          ) =>

            first.localeCompare(

              second,

              undefined,

              {
                numeric: true
              }

            )

        );


      setSections(
        finalSections
      );


      return finalSections;

    };


  /* =======================================================
     LOAD SUBJECTS
  ======================================================= */

 /* =======================================================
   LOAD SUBJECTS
   - SAME DESIGN
   - ONLY DUPLICATE SUBJECTS REMOVED
======================================================= */

const loadSubjects =
  async () => {

    if (
      !form.branchId ||
      !form.session ||
      !form.schemeValue
    ) {

      setSubjects([]);

      return [];

    }


    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {

      setSubjects([]);

      return [];

    }


    try {

      const snapshot =
        await getDocs(

          query(

            collection(
              db,
              "subjects"
            ),

            where(
              "branchId",
              "==",
              form.branchId
            )

          )

        );


      /*
       * First keep your original filtering exactly same.
       */
      const filteredList =
        snapshot.docs

          .map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          )

          .filter(
            subject => {

              const collegeMatch =

                !subject.collegeId ||

                subject.collegeId ===
                  form.collegeId;


              const departmentMatch =

                !subject.departmentId ||

                subject.departmentId ===
                  form.departmentId;


              const sessionValue =
                getSessionValue(
                  subject
                );


              const schemeValue =
                getSchemeValue(
                  subject
                );


              const sessionMatch =

                !sessionValue ||

                sameValue(
                  sessionValue,
                  form.session
                );


              const schemeMatch =

                !schemeValue ||

                sameValue(
                  schemeValue,
                  form.schemeValue
                );


              return (

                collegeMatch &&

                departmentMatch &&

                sessionMatch &&

                schemeMatch

              );

            }
          );


      /* ===================================================
         REMOVE DUPLICATE SUBJECTS

         Primary identification:
         Subject Code

         Fallback:
         Subject Name

         Example:
         BBC101 Fundamental of Computers
         BBC101 Fundamental of Computers

         becomes only:

         BBC101 Fundamental of Computers
      =================================================== */

      const uniqueSubjectMap =
        new Map();


      filteredList.forEach(
        subject => {

          const subjectCode =
            lower(

              subject.subjectCode ||

              subject.code

            );


          const subjectName =
            lower(

              subject.subjectName ||

              subject.name

            );


          /*
           * Subject Code is normally unique,
           * therefore use it first.
           *
           * If code is missing,
           * use Subject Name.
           */

          const uniqueKey =

            subjectCode

              ? `code_${subjectCode}`

              : subjectName

                ? `name_${subjectName}`

                : `id_${subject.id}`;


          const existingSubject =
            uniqueSubjectMap.get(
              uniqueKey
            );


          /*
           * First record becomes the displayed subject.
           *
           * During Edit:
           * if another duplicate document is the one
           * previously saved in exam schedule,
           * prefer that document so checkbox remains checked.
           */

          if (
            !existingSubject
          ) {

            uniqueSubjectMap.set(

              uniqueKey,

              subject

            );

          } else if (

            selectedSubjects.includes(
              subject.id
            )

          ) {

            uniqueSubjectMap.set(

              uniqueKey,

              subject

            );

          }

        }
      );


      /*
       * Convert Map back to array.
       */
      const uniqueList =
        Array.from(
          uniqueSubjectMap.values()
        );


      /*
       * Keep your original sorting.
       */
      uniqueList.sort(
        (
          first,
          second
        ) => {

          const firstCode =
            text(

              first.subjectCode ||

              first.code

            );


          const secondCode =
            text(

              second.subjectCode ||

              second.code

            );


          const codeCompare =
            firstCode.localeCompare(

              secondCode,

              undefined,

              {
                numeric: true
              }

            );


          /*
           * If codes are different,
           * sort by code.
           */
          if (
            codeCompare !== 0
          ) {

            return codeCompare;

          }


          /*
           * Same code:
           * sort using name.
           */
          const firstName =
            text(

              first.subjectName ||

              first.name

            );


          const secondName =
            text(

              second.subjectName ||

              second.name

            );


          return firstName.localeCompare(
            secondName
          );

        }
      );


      /*
       * IMPORTANT:
       * subjects state now contains only unique subjects.
       *
       * Nothing in your design needs to change.
       */
      setSubjects(
        uniqueList
      );


      return uniqueList;

    } catch (error) {

      console.error(
        "Subject Load Error:",
        error
      );


      setSubjects([]);


      showMessage(

        "danger",

        "Subjects could not be loaded."

      );


      return [];

    }

  };


  /* =======================================================
     LOAD FACULTY
  ======================================================= */

  const loadFaculty =
    async () => {

      if (
        !form.departmentId ||
        !canAccessCollege(
          form.collegeId
        )
      ) {

        setFacultyList([]);

        return [];

      }


      const snapshot =
        await getDocs(

          query(

            collection(
              db,
              "users"
            ),

            where(
              "departmentId",
              "==",
              form.departmentId
            )

          )

        );


      const list =
        snapshot.docs

          .map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          )

          .filter(
            faculty => {

              const roleValues = [

                faculty.role,

                ...(
                  Array.isArray(
                    faculty.roles
                  )

                    ? faculty.roles

                    : []
                )

              ]
                .filter(Boolean)

                .map(
                  role =>

                    normalizeRole(

                      typeof role ===
                        "object"

                        ? (
                            role?.value ||

                            role?.name ||

                            role?.label ||

                            role?.role
                          )

                        : role

                    )
                );


              const isFaculty =
                roleValues.some(
                  role =>
                    role.includes(
                      "faculty"
                    )
                );


              const collegeMatch =

                !faculty.collegeId ||

                faculty.collegeId ===
                  form.collegeId;


              const branchMatch =

                !faculty.branchId ||

                faculty.branchId ===
                  form.branchId;


              return (

                isFaculty &&

                collegeMatch &&

                branchMatch

              );

            }
          )

          .sort(
            (
              first,
              second
            ) =>

              text(
                first.name
              ).localeCompare(

                text(
                  second.name
                )

              )

          );


      setFacultyList(
        list
      );


      return list;

    };


  /* =======================================================
     LOAD EXAM TYPES
  ======================================================= */

  const loadExamTypes =
    async () => {

      if (
        !form.branchId ||
        !form.session ||
        !form.schemeValue
      ) {

        setAvailableExamTypes([]);

        return [];

      }


      if (
        !canAccessCollege(
          form.collegeId
        )
      ) {

        setAvailableExamTypes([]);

        return [];

      }


      const snapshot =
        await getDocs(

          query(

            collection(
              db,
              "exam_types"
            ),

            where(
              "branchId",
              "==",
              form.branchId
            )

          )

        );


      const list =
        snapshot.docs

          .map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          )

          .filter(
            exam => {

              const sessionValue =
                getSessionValue(
                  exam
                );


              const schemeValue =
                getSchemeValue(
                  exam
                );


              const sessionMatch =

                !sessionValue ||

                sameValue(
                  sessionValue,
                  form.session
                );


              const schemeMatch =

                !schemeValue ||

                sameValue(
                  schemeValue,
                  form.schemeValue
                );


              const collegeMatch =

                !exam.collegeId ||

                exam.collegeId ===
                  form.collegeId;


              const departmentMatch =

                !exam.departmentId ||

                exam.departmentId ===
                  form.departmentId;


              return (

                sessionMatch &&

                schemeMatch &&

                collegeMatch &&

                departmentMatch

              );

            }
          )

          .sort(
            (
              first,
              second
            ) =>

              text(
                first.examName
              ).localeCompare(

                text(
                  second.examName
                )

              )

          );


      setAvailableExamTypes(
        list
      );


      return list;

    };


  /* =======================================================
     LOAD CONTEXT DEPENDENCIES
  ======================================================= */

  useEffect(
    () => {

      if (
        !contextReady ||
        !canView ||
        !canAccessCollege(
          form.collegeId
        )
      ) {

        setSections([]);

        setSubjects([]);

        setFacultyList([]);

        setAvailableExamTypes([]);


        return;

      }


      let active =
        true;


      const loadContextData =
        async () => {

          try {

            setDependencyLoading(
              true
            );


            await Promise.all([

              loadSections(),

              loadSubjects(),

              loadFaculty(),

              loadExamTypes()

            ]);

          } catch (error) {

            console.error(
              "Context Load:",
              error
            );


            if (active) {

              showMessage(

                "danger",

                "Some schedule dependencies could not be loaded."

              );

            }

          } finally {

            if (active) {

              setDependencyLoading(
                false
              );

            }

          }

        };


      loadContextData();


      return () => {

        active = false;

      };

    },

    [
      form.collegeId,
      form.departmentId,
      form.branchId,
      form.session,
      form.schemeValue,
      canView,
      scopedCollegeId,
      isSuperAdmin
    ]
  );


  /* =======================================================
     REALTIME SCHEDULES
  ======================================================= */

  useEffect(
    () => {

      if (
        !canView ||

        !form.branchId ||

        !form.session ||

        !form.schemeValue ||

        !canAccessCollege(
          form.collegeId
        )
      ) {

        setExamSchedules([]);

        return;

      }


      const scheduleQuery =
        query(

          collection(
            db,
            "exam_schedules"
          ),

          where(
            "branchId",
            "==",
            form.branchId
          )

        );


      const unsubscribe =
        onSnapshot(

          scheduleQuery,

          snapshot => {

            const list =
              snapshot.docs

                .map(
                  item => ({

                    id:
                      item.id,

                    ...item.data()

                  })
                )

                .filter(
                  record =>

                    record.collegeId ===
                      form.collegeId &&

                    (
                      !record.departmentId ||

                      record.departmentId ===
                        form.departmentId
                    ) &&

                    sameValue(
                      record.session,
                      form.session
                    ) &&

                    sameValue(
                      record.schemeValue,
                      form.schemeValue
                    )

                );


            setExamSchedules(
              list
            );

          },

          error => {

            console.error(
              "Schedule Realtime:",
              error
            );


            showMessage(
              "danger",
              "Could not load saved exam schedules."
            );

          }

        );


      return () =>
        unsubscribe();

    },

    [
      form.collegeId,
      form.departmentId,
      form.branchId,
      form.session,
      form.schemeValue,
      canView,
      scopedCollegeId,
      isSuperAdmin
    ]
  );


  /* =======================================================
     SEARCH SUBJECTS
  ======================================================= */

  const filteredSubjects =
    useMemo(
      () => {

        const term =
          lower(
            subjectSearch
          );


        if (!term) {

          return subjects;

        }


        return subjects.filter(
          subject =>

            `${text(
              subject.subjectCode ||
              subject.code
            )} ${text(
              subject.subjectName ||
              subject.name
            )}`

              .toLowerCase()

              .includes(
                term
              )

        );

      },

      [
        subjects,
        subjectSearch
      ]
    );


  /* =======================================================
     SEARCH FACULTY
  ======================================================= */

  const filteredFaculty =
    useMemo(
      () => {

        const term =
          lower(
            facultySearch
          );


        if (!term) {

          return facultyList;

        }


        return facultyList.filter(
          faculty =>

            `${text(
              faculty.name
            )} ${text(
              faculty.facultyCode ||
              faculty.employeeCode ||
              faculty.code
            )}`

              .toLowerCase()

              .includes(
                term
              )

        );

      },

      [
        facultyList,
        facultySearch
      ]
    );


  /* =======================================================
     SEARCH SCHEDULES
  ======================================================= */

  const filteredSchedules =
    useMemo(
      () => {

        const term =
          lower(
            searchTerm
          );


        return examSchedules.filter(
          record => {

            if (
              !canAccessCollege(
                record.collegeId
              )
            ) {

              return false;

            }


            if (!term) {

              return true;

            }


            const subjectText =
              (
                record.subjects ||
                []
              )

                .map(
                  subject =>

                    `${text(
                      subject.subjectCode
                    )} ${text(
                      subject.subjectName
                    )} ${text(
                      subject.date
                    )} ${text(
                      subject.time
                    )}`

                )

                .join(" ");


            return (

              `${text(
                record.facultyName
              )} ${text(
                record.facultyCode
              )} ${text(
                record.collegeName
              )} ${text(
                record.departmentName
              )} ${text(
                record.branchName
              )} ${text(
                record.session
              )} ${text(
                record.schemeValue
              )} ${text(
                record.examName
              )} ${text(
                record.examCategory
              )} ${text(
                record.totalMarks
              )} ${(record.sections || []).join(" ")} ${subjectText} ${text(
                record.roomNo
              )} ${text(
                record.remarks
              )}`

                .toLowerCase()

                .includes(
                  term
                )

            );

          }
        );

      },

      [
        searchTerm,
        examSchedules,
        scopedCollegeId,
        isSuperAdmin
      ]
    );


  /* =======================================================
     CHECKBOX HELPERS
  ======================================================= */

  const toggleItem =
    (
      value,
      list,
      setter
    ) => {

      if (
        !canManageEntry
      ) {

        return;

      }


      setter(

        list.includes(
          value
        )

          ? list.filter(
              item =>
                item !==
                value
            )

          : [
              ...list,
              value
            ]

      );

    };


  const toggleAllSections =
    () => {

      if (
        !canManageEntry
      ) {

        return;

      }


      setSelectedSections(

        selectedSections.length ===
          sections.length

          ? []

          : [
              ...sections
            ]

      );

    };


  const toggleAllVisibleSubjects =
    () => {

      if (
        !canManageEntry
      ) {

        return;

      }


      const visibleIds =
        filteredSubjects.map(
          subject =>
            subject.id
        );


      const allSelected =
        visibleIds.every(
          id =>
            selectedSubjects.includes(
              id
            )
        );


      if (
        allSelected
      ) {

        setSelectedSubjects(
          previous =>

            previous.filter(
              id =>
                !visibleIds.includes(
                  id
                )
            )
        );

      } else {

        setSelectedSubjects(
          previous =>

            uniqueStrings([

              ...previous,

              ...visibleIds

            ])
        );

      }

    };


  const toggleAllVisibleFaculty =
    () => {

      if (
        !canManageEntry
      ) {

        return;

      }


      const visibleIds =
        filteredFaculty.map(
          faculty =>
            faculty.id
        );


      const allSelected =
        visibleIds.every(
          id =>
            selectedFaculty.includes(
              id
            )
        );


      if (
        allSelected
      ) {

        setSelectedFaculty(
          previous =>

            previous.filter(
              id =>
                !visibleIds.includes(
                  id
                )
            )
        );

      } else {

        setSelectedFaculty(
          previous =>

            uniqueStrings([

              ...previous,

              ...visibleIds

            ])
        );

      }

    };


  /* =======================================================
     VALIDATION
  ======================================================= */

  const validateSchedule =
    () => {

      if (
        !canAccessCollege(
          form.collegeId
        )
      ) {

        return (
          "You cannot manage exam schedules for another college."
        );

      }


      if (
        !contextReady
      ) {

        return (
          "Please complete College, Department, Branch, Session and Semester/Year."
        );

      }


      if (
        !examType
      ) {

        return (
          "Please select an exam."
        );

      }


      if (
        !selectedSections.length
      ) {

        return (
          "Please select at least one section."
        );

      }


      if (
        !selectedSubjects.length
      ) {

        return (
          "Please select at least one subject."
        );

      }


      if (
        !selectedFaculty.length
      ) {

        return (
          "Please select at least one faculty member."
        );

      }


      if (
        !examDate
      ) {

        return (
          "Please select the exam date."
        );

      }


      if (
        !examTime
      ) {

        return (
          "Please select the exam time."
        );

      }


      return "";

    };


  /* =======================================================
     SUBJECT DATA
  ======================================================= */

  const buildSubjectData =
    () =>

      subjects

        .filter(
          subject =>
            selectedSubjects.includes(
              subject.id
            )
        )

        .map(
          subject => ({

            subjectId:
              subject.id,

            subjectCode:
              text(
                subject.subjectCode ||
                subject.code
              ),

            subjectName:
              text(
                subject.subjectName ||
                subject.name
              ),

            date:
              examDate,

            time:
              examTime,

            roomNo:
              text(
                roomNo
              ),

            remarks:
              text(
                remarks
              )

          })
        );


  /* =======================================================
     DUPLICATE CHECK
  ======================================================= */

  const checkExactDuplicate =
    (
      facultyId,
      subjectData
    ) => {

      if (
        editId
      ) {

        return false;

      }


      return examSchedules.some(
        record => {

          if (
            record.collegeId !==
              form.collegeId
          ) {

            return false;

          }


          if (
            record.facultyId !==
              facultyId
          ) {

            return false;

          }


          if (
            record.examId !==
              examType
          ) {

            return false;

          }


          const sameSections =

            [
              ...(
                record.sections ||
                []
              )
            ]
              .sort()
              .join("|")
              .toLowerCase() ===

            [
              ...selectedSections
            ]
              .sort()
              .join("|")
              .toLowerCase();


          if (
            !sameSections
          ) {

            return false;

          }


          return subjectData.every(
            subject =>

              (
                record.subjects ||
                []
              ).some(
                existing =>

                  existing.subjectId ===
                    subject.subjectId &&

                  existing.date ===
                    subject.date &&

                  existing.time ===
                    subject.time

              )
          );

        }
      );

    };


  /* =======================================================
     SAVE / UPDATE
  ======================================================= */

  const handleSave =
    async () => {

      if (
        editId &&
        !canEdit
      ) {

        showMessage(
          "warning",
          "You do not have Edit permission for this page."
        );


        return;

      }


      if (
        !editId &&
        !canAdd
      ) {

        showMessage(
          "warning",
          "You do not have Add permission for this page."
        );


        return;

      }


      const validationError =
        validateSchedule();


      if (
        validationError
      ) {

        showMessage(
          "warning",
          validationError
        );


        return;

      }


      const exam =
        availableExamTypes.find(
          item =>
            item.id ===
            examType
        );


      if (!exam) {

        showMessage(

          "warning",

          "Selected exam is no longer available. Please select it again."

        );


        return;

      }


      const subjectData =
        buildSubjectData();


      const facultyData =
        facultyList.filter(
          faculty =>
            selectedFaculty.includes(
              faculty.id
            )
        );


      try {

        setLoading(
          true
        );


        /* ===============================================
           UPDATE
        =============================================== */

        if (
          editId
        ) {

          const faculty =
            facultyData[0];


          if (!faculty) {

            showMessage(
              "warning",
              "Please select a faculty member."
            );


            return;

          }


          const currentRecord =
            examSchedules.find(
              record =>
                record.id ===
                editId
            );


          if (
            !currentRecord ||
            !canAccessCollege(
              currentRecord.collegeId
            )
          ) {

            showMessage(
              "danger",
              "You cannot edit this schedule."
            );


            return;

          }


          await updateDoc(

            doc(
              db,
              "exam_schedules",
              editId
            ),

            {

              facultyId:
                faculty.id,

              facultyName:
                text(
                  faculty.name
                ),

              facultyCode:
                text(

                  faculty.facultyCode ||

                  faculty.employeeCode ||

                  faculty.code

                ),


              examId:
                exam.id,

              examName:
                text(
                  exam.examName
                ),

              examCategory:
                text(

                  exam.examType ||

                  exam.examCategory

                ),

              totalMarks:
                exam.totalMarks ??
                "",


              collegeId:
                form.collegeId,

              collegeName:
                getCollegeName(
                  form.collegeId
                ),

              departmentId:
                form.departmentId,

              departmentName:
                getDepartmentName(
                  form.departmentId
                ),

              branchId:
                form.branchId,

              branchName:
                getBranchName(
                  form.branchId
                ),


              session:
                form.session,

              schemeValue:
                form.schemeValue,

              schemeType,


              sections:
                selectedSections,

              subjects:
                subjectData,


              roomNo:
                text(
                  roomNo
                ),

              remarks:
                text(
                  remarks
                ),


              updatedAt:
                serverTimestamp()

            }

          );


          showMessage(
            "success",
            "Exam schedule updated successfully."
          );

        }

        /* ===============================================
           ADD
        =============================================== */

        else {

          let created =
            0;


          let skipped =
            0;


          for (
            const faculty of
            facultyData
          ) {

            if (
              checkExactDuplicate(

                faculty.id,

                subjectData

              )
            ) {

              skipped += 1;

              continue;

            }


            await addDoc(

              collection(
                db,
                "exam_schedules"
              ),

              {

                facultyId:
                  faculty.id,

                facultyName:
                  text(
                    faculty.name
                  ),

                facultyCode:
                  text(

                    faculty.facultyCode ||

                    faculty.employeeCode ||

                    faculty.code

                  ),


                examId:
                  exam.id,

                examName:
                  text(
                    exam.examName
                  ),

                examCategory:
                  text(

                    exam.examType ||

                    exam.examCategory

                  ),

                totalMarks:
                  exam.totalMarks ??
                  "",


                collegeId:
                  form.collegeId,

                collegeName:
                  getCollegeName(
                    form.collegeId
                  ),

                departmentId:
                  form.departmentId,

                departmentName:
                  getDepartmentName(
                    form.departmentId
                  ),

                branchId:
                  form.branchId,

                branchName:
                  getBranchName(
                    form.branchId
                  ),


                session:
                  form.session,

                schemeValue:
                  form.schemeValue,

                schemeType,


                sections:
                  selectedSections,

                subjects:
                  subjectData,


                roomNo:
                  text(
                    roomNo
                  ),

                remarks:
                  text(
                    remarks
                  ),


                createdAt:
                  serverTimestamp(),

                updatedAt:
                  serverTimestamp()

              }

            );


            created += 1;

          }


          showMessage(

            "success",

            skipped

              ? `${created} schedule(s) saved. ${skipped} duplicate(s) skipped.`

              : `${created} schedule(s) saved successfully.`

          );

        }


        resetEntryForm();

      } catch (error) {

        console.error(
          "Save Schedule:",
          error
        );


        showMessage(

          "danger",

          `Could not save schedule: ${
            error.message ||
            "Unknown error"
          }`

        );

      } finally {

        setLoading(
          false
        );

      }

    };


  /* =======================================================
     DELETE
  ======================================================= */

  const handleDelete =
    async record => {

      if (
        !canDelete
      ) {

        showMessage(
          "warning",
          "You do not have Delete permission."
        );


        return;

      }


      if (
        !record ||
        !canAccessCollege(
          record.collegeId
        )
      ) {

        showMessage(
          "danger",
          "You cannot delete another college's schedule."
        );


        return;

      }


      if (
        !window.confirm(
          "Delete this exam schedule?"
        )
      ) {

        return;

      }


      try {

        await deleteDoc(

          doc(
            db,
            "exam_schedules",
            record.id
          )

        );


        if (
          editId ===
          record.id
        ) {

          resetEntryForm();

        }


        showMessage(
          "success",
          "Schedule deleted successfully."
        );

      } catch (error) {

        console.error(
          "Delete Schedule:",
          error
        );


        showMessage(
          "danger",
          "Could not delete the schedule."
        );

      }

    };


  /* =======================================================
     EDIT
  ======================================================= */

  const handleEdit =
    async record => {

      if (
        !canEdit
      ) {

        showMessage(
          "warning",
          "You do not have Edit permission."
        );


        return;

      }


      if (
        !record ||
        !canAccessCollege(
          record.collegeId
        )
      ) {

        showMessage(
          "danger",
          "You cannot edit another college's schedule."
        );


        return;

      }


      try {

        setDependencyLoading(
          true
        );


        const department =
          allDepartments.find(
            item =>
              item.id ===
              record.departmentId
          );


        const branch =
          allBranches.find(
            item =>
              item.id ===
              record.branchId
          );


        setDepartments(

          allDepartments.filter(
            item =>
              item.collegeId ===
              record.collegeId
          )

        );


        setBranches(

          allBranches.filter(
            item =>
              item.departmentId ===
              record.departmentId
          )

        );


        setSchemeType(

          lower(

            branch?.schemeType ||

            department?.schemeType ||

            record.schemeType

          ) ||

          "semester"

        );


        setSchemeValues(

          Array.isArray(
            branch?.schemeValues
          ) &&
          branch.schemeValues.length

            ? branch.schemeValues

            : Array.isArray(
                department?.schemeValues
              )

              ? department.schemeValues

              : []

        );


        const sessionSnapshot =
          await getDocs(

            query(

              collection(
                db,
                "sessions"
              ),

              where(
                "branchId",
                "==",
                record.branchId
              )

            )

          );


        const sessionValues =
          uniqueStrings(

            sessionSnapshot.docs

              .map(
                item =>
                  getSessionValue(
                    item.data()
                  )
              )

              .filter(Boolean)

          );


        setSessions(
          sessionValues
        );


        setForm({

          collegeId:
            record.collegeId ||
            "",

          departmentId:
            record.departmentId ||
            "",

          branchId:
            record.branchId ||
            "",

          session:
            record.session ||
            "",

          schemeValue:
            record.schemeValue ||
            ""

        });


        setEditId(
          record.id
        );


        setExamType(
          record.examId ||
          ""
        );


        setSelectedSections(
          record.sections ||
          []
        );


        setSelectedSubjects(

          (
            record.subjects ||
            []
          )

            .map(
              subject =>
                subject.subjectId
            )

            .filter(Boolean)

        );


        setSelectedFaculty(

          record.facultyId

            ? [
                record.facultyId
              ]

            : []

        );


        setExamDate(

          record.subjects?.[0]?.date ||

          ""

        );


        setExamTime(

          record.subjects?.[0]?.time ||

          ""

        );


        setRoomNo(

          record.roomNo ||

          record.subjects?.[0]?.roomNo ||

          ""

        );


        setRemarks(

          record.remarks ||

          record.subjects?.[0]?.remarks ||

          ""

        );


        window.setTimeout(
          () => {

            setExamType(
              record.examId ||
              ""
            );


            setSelectedSections(
              record.sections ||
              []
            );


            setSelectedSubjects(

              (
                record.subjects ||
                []
              )

                .map(
                  subject =>
                    subject.subjectId
                )

                .filter(Boolean)

            );


            setSelectedFaculty(

              record.facultyId

                ? [
                    record.facultyId
                  ]

                : []

            );

          },
          250
        );


        window.scrollTo({

          top: 0,

          behavior:
            "smooth"

        });

      } catch (error) {

        console.error(
          "Edit Schedule:",
          error
        );


        showMessage(
          "danger",
          "Could not load schedule for editing."
        );

      } finally {

        setDependencyLoading(
          false
        );

      }

    };


  /* =======================================================
     EXPORT ROWS
  ======================================================= */

  const getExportRows =
    () => {

      const rows =
        [];


      filteredSchedules.forEach(
        record => {

          const base = {

            College:
              record.collegeName ||
              "",

            Department:
              record.departmentName ||
              "",

            Branch:
              record.branchName ||
              "",

            Session:
              record.session ||
              "",

            "Semester/Year":
              record.schemeValue ||
              "",

            Exam:
              record.examName ||
              "",

            "Exam Category":
              record.examCategory ||
              "",

            "Total Marks":
              record.totalMarks ??
              "",

            Sections:
              (
                record.sections ||
                []
              ).join(", "),

            Faculty:
              record.facultyName ||
              "",

            "Faculty Code":
              record.facultyCode ||
              "",

            Room:
              record.roomNo ||
              "",

            Remarks:
              record.remarks ||
              ""

          };


          if (
            record.subjects?.length
          ) {

            record.subjects.forEach(
              subject => {

                rows.push({

                  ...base,

                  "Subject Code":
                    subject.subjectCode ||
                    "",

                  Subject:
                    subject.subjectName ||
                    "",

                  Date:
                    subject.date ||
                    "",

                  Time:
                    subject.time ||
                    ""

                });

              }
            );

          } else {

            rows.push({

              ...base,

              "Subject Code": "",

              Subject: "",

              Date: "",

              Time: ""

            });

          }

        }
      );


      return rows;

    };


  /* =======================================================
     EXPORT EXCEL
  ======================================================= */

  const exportExcel =
    () => {

      if (
        !canExport
      ) {

        showMessage(
          "warning",
          "You do not have Export permission."
        );


        return;

      }


      const rows =
        getExportRows();


      if (
        !rows.length
      ) {

        showMessage(
          "warning",
          "No schedule records available to export."
        );


        return;

      }


      const worksheet =
        XLSX.utils.json_to_sheet(
          rows
        );


      worksheet["!cols"] = [

        { wch: 24 },

        { wch: 24 },

        { wch: 20 },

        { wch: 14 },

        { wch: 16 },

        { wch: 22 },

        { wch: 18 },

        { wch: 12 },

        { wch: 18 },

        { wch: 24 },

        { wch: 16 },

        { wch: 14 },

        { wch: 28 },

        { wch: 16 },

        { wch: 28 },

        { wch: 14 },

        { wch: 12 }

      ];


      const workbook =
        XLSX.utils.book_new();


      XLSX.utils.book_append_sheet(

        workbook,

        worksheet,

        "Exam Schedule"

      );


      XLSX.writeFile(

        workbook,

        `Exam_Schedule_${
          form.branchId ||
          "All"
        }_${
          form.session ||
          "Session"
        }_${
          form.schemeValue ||
          "Scheme"
        }.xlsx`

      );

    };


  /* =======================================================
     EXPORT CSV
  ======================================================= */

  const exportCsv =
    () => {

      if (
        !canExport
      ) {

        showMessage(
          "warning",
          "You do not have Export permission."
        );


        return;

      }


      const rows =
        getExportRows();


      if (
        !rows.length
      ) {

        showMessage(
          "warning",
          "No schedule records available to export."
        );


        return;

      }


      const worksheet =
        XLSX.utils.json_to_sheet(
          rows
        );


      const csv =
        XLSX.utils.sheet_to_csv(
          worksheet
        );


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
        "Exam_Schedule.csv";


      link.click();


      URL.revokeObjectURL(
        url
      );

    };


  /* =======================================================
     DOWNLOAD SAMPLE
  ======================================================= */

  const downloadSample =
    () => {

      if (
        !canDownload
      ) {

        showMessage(
          "warning",
          "You do not have Download permission."
        );


        return;

      }


      const sampleSection =
        sections[0] ||
        "A";


      const firstSubject =
        subjects[0];


      const secondSubject =
        subjects[1];


      const firstFaculty =
        facultyList[0];


      const secondFaculty =
        facultyList[1];


      const template = [

        {

          Sections:
            sampleSection,

          SubjectCode:

            text(

              firstSubject?.subjectCode ||

              firstSubject?.code

            ) ||

            "SUB101",

          FacultyCode:

            text(

              firstFaculty?.facultyCode ||

              firstFaculty?.employeeCode ||

              firstFaculty?.code

            ) ||

            "FAC001",

          Date:
            "2026-09-25",

          Time:
            "10:00",

          RoomNo:
            "R-101",

          Remarks:
            "Optional"

        },

        {

          Sections:

            sections
              .slice(
                0,
                2
              )
              .join(", ") ||

            "A, B",

          SubjectCode:

            text(

              secondSubject?.subjectCode ||

              secondSubject?.code

            ) ||

            "SUB102",

          FacultyCode:

            text(

              secondFaculty?.facultyCode ||

              secondFaculty?.employeeCode ||

              secondFaculty?.code

            ) ||

            "FAC002",

          Date:
            "2026-09-26",

          Time:
            "10:00",

          RoomNo:
            "R-102",

          Remarks:
            ""

        }

      ];


      const instructions = [

        {

          Field:
            "Sections",

          Instruction:
            "Comma-separated section names, e.g. A, B"

        },

        {

          Field:
            "SubjectCode",

          Instruction:
            "Must match a subject code loaded for the selected Branch/Session/Semester."

        },

        {

          Field:
            "FacultyCode",

          Instruction:
            "Must match a faculty code loaded for the selected Department/Branch."

        },

        {

          Field:
            "Date",

          Instruction:
            "Use YYYY-MM-DD"

        },

        {

          Field:
            "Time",

          Instruction:
            "Use HH:MM in 24-hour format."

        },

        {

          Field:
            "RoomNo",

          Instruction:
            "Optional room / lab / hall number."

        },

        {

          Field:
            "Remarks",

          Instruction:
            "Optional."

        },

        {

          Field:
            "Important",

          Instruction:
            "Select College, Department, Branch, Session, Semester/Year and Exam before importing."

        }

      ];


      const workbook =
        XLSX.utils.book_new();


      const templateSheet =
        XLSX.utils.json_to_sheet(
          template
        );


      const instructionSheet =
        XLSX.utils.json_to_sheet(
          instructions
        );


      templateSheet["!cols"] = [

        { wch: 18 },

        { wch: 18 },

        { wch: 18 },

        { wch: 14 },

        { wch: 12 },

        { wch: 14 },

        { wch: 32 }

      ];


      instructionSheet["!cols"] = [

        { wch: 20 },

        { wch: 80 }

      ];


      XLSX.utils.book_append_sheet(

        workbook,

        templateSheet,

        "Template"

      );


      XLSX.utils.book_append_sheet(

        workbook,

        instructionSheet,

        "Instructions"

      );


      XLSX.writeFile(

        workbook,

        "Exam_Schedule_Import_Sample.xlsx"

      );

    };


  /* =======================================================
     GET EXCEL CELL
  ======================================================= */

  const getCell =
    (
      row,
      candidates
    ) => {

      const rowKeys =
        Object.keys(
          row ||
          {}
        );


      for (
        const candidate of
        candidates
      ) {

        const matchingKey =
          rowKeys.find(
            key =>

              lower(key)
                .replace(
                  /[\s_-]/g,
                  ""
                ) ===

              lower(candidate)
                .replace(
                  /[\s_-]/g,
                  ""
                )

          );


        if (
          matchingKey
        ) {

          return row[
            matchingKey
          ];

        }

      }


      return "";

    };


  /* =======================================================
     IMPORT FILE
  ======================================================= */

  const handleImportFile =
    async event => {

      const file =
        event.target.files?.[0];


      event.target.value =
        "";


      if (!file) {

        return;

      }


      if (
        !canImport
      ) {

        showMessage(
          "warning",
          "You do not have Import permission."
        );


        return;

      }


      if (

        !contextReady ||

        !examType ||

        !canAccessCollege(
          form.collegeId
        )

      ) {

        showMessage(

          "warning",

          "Select College, Department, Branch, Session, Semester/Year and Exam before importing."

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
              type: "array",
              cellDates: true
            }

          );


        const firstSheet =
          workbook.Sheets[
            workbook.SheetNames[0]
          ];


        const rawRows =
          XLSX.utils.sheet_to_json(

            firstSheet,

            {
              defval: ""
            }

          );


        if (
          !rawRows.length
        ) {

          showMessage(
            "warning",
            "The selected Excel file has no data rows."
          );


          return;

        }


        const parsedRows =
          rawRows.map(
            (
              row,
              index
            ) => {

              const sectionInput =
                text(

                  getCell(

                    row,

                    [
                      "Sections",
                      "Section"
                    ]

                  )

                );


              const subjectCode =
                text(

                  getCell(

                    row,

                    [
                      "SubjectCode",
                      "Subject Code",
                      "Code"
                    ]

                  )

                );


              const facultyCode =
                text(

                  getCell(

                    row,

                    [
                      "FacultyCode",
                      "Faculty Code",
                      "EmployeeCode"
                    ]

                  )

                );


              const date =
                formatDateForInput(

                  getCell(

                    row,

                    [
                      "Date",
                      "ExamDate",
                      "Exam Date"
                    ]

                  )

                );


              const timeValue =
                formatTimeForInput(

                  getCell(

                    row,

                    [
                      "Time",
                      "ExamTime",
                      "Exam Time"
                    ]

                  )

                );


              const importedRoom =
                text(

                  getCell(

                    row,

                    [
                      "RoomNo",
                      "Room",
                      "Room Number"
                    ]

                  )

                );


              const importedRemarks =
                text(

                  getCell(

                    row,

                    [
                      "Remarks",
                      "Remark",
                      "Notes"
                    ]

                  )

                );


              const rowSections =
                uniqueStrings(

                  sectionInput

                    .split(
                      /[,;/|]/
                    )

                    .map(
                      section =>
                        section.trim()
                    )

                    .filter(Boolean)

                );


              const matchedSubject =
                subjects.find(
                  subject =>

                    sameValue(

                      subject.subjectCode ||

                      subject.code,

                      subjectCode

                    )
                );


              const matchedFaculty =
                facultyList.find(
                  faculty =>

                    sameValue(

                      faculty.facultyCode ||

                      faculty.employeeCode ||

                      faculty.code,

                      facultyCode

                    )
                );


              const invalidSections =
                rowSections.filter(
                  section =>

                    !sections.some(
                      available =>

                        sameValue(
                          available,
                          section
                        )
                    )
                );


              const errors =
                [];


              if (
                !rowSections.length
              ) {

                errors.push(
                  "Section required"
                );

              }


              if (
                invalidSections.length
              ) {

                errors.push(

                  `Invalid section: ${
                    invalidSections.join(
                      ", "
                    )
                  }`

                );

              }


              if (
                !subjectCode
              ) {

                errors.push(
                  "SubjectCode required"
                );

              }


              if (
                !matchedSubject
              ) {

                errors.push(

                  `Subject not found: ${
                    subjectCode ||
                    "-"
                  }`

                );

              }


              if (
                !facultyCode
              ) {

                errors.push(
                  "FacultyCode required"
                );

              }


              if (
                !matchedFaculty
              ) {

                errors.push(

                  `Faculty not found: ${
                    facultyCode ||
                    "-"
                  }`

                );

              }


              if (!date) {

                errors.push(
                  "Invalid date"
                );

              }


              if (
                !timeValue
              ) {

                errors.push(
                  "Invalid time"
                );

              }


              return {

                rowNumber:
                  index + 2,

                sections:
                  rowSections,

                subjectCode,

                subject:
                  matchedSubject ||
                  null,

                facultyCode,

                faculty:
                  matchedFaculty ||
                  null,

                date,

                time:
                  timeValue,

                roomNo:
                  importedRoom,

                remarks:
                  importedRemarks,

                errors,

                valid:
                  errors.length ===
                  0

              };

            }
          );


        setImportRows(
          parsedRows
        );


        setImportFileName(
          file.name
        );


        const validCount =
          parsedRows.filter(
            row =>
              row.valid
          ).length;


        const invalidCount =
          parsedRows.length -
          validCount;


        showMessage(

          invalidCount

            ? "warning"

            : "success",

          `${validCount} valid row(s), ${invalidCount} invalid row(s) found in ${file.name}.`

        );

      } catch (error) {

        console.error(
          "Import Parse:",
          error
        );


        showMessage(
          "danger",
          "Could not read the Excel file."
        );

      }

    };


  /* =======================================================
     IMPORT VALID ROWS
  ======================================================= */

  const importValidRows =
    async () => {

      if (
        !canImport
      ) {

        showMessage(
          "warning",
          "You do not have Import permission."
        );


        return;

      }


      if (
        !canAccessCollege(
          form.collegeId
        )
      ) {

        showMessage(
          "danger",
          "You cannot import schedules for another college."
        );


        return;

      }


      const validRows =
        importRows.filter(
          row =>
            row.valid
        );


      if (
        !validRows.length
      ) {

        showMessage(
          "warning",
          "There are no valid rows to import."
        );


        return;

      }


      const exam =
        availableExamTypes.find(
          item =>
            item.id ===
            examType
        );


      if (!exam) {

        showMessage(
          "warning",
          "Please re-select the exam before importing."
        );


        return;

      }


      try {

        setImporting(
          true
        );


        let imported =
          0;


        for (
          const row of
          validRows
        ) {

          await addDoc(

            collection(
              db,
              "exam_schedules"
            ),

            {

              facultyId:
                row.faculty.id,

              facultyName:
                text(
                  row.faculty.name
                ),

              facultyCode:
                text(

                  row.faculty.facultyCode ||

                  row.faculty.employeeCode ||

                  row.faculty.code

                ),


              examId:
                exam.id,

              examName:
                text(
                  exam.examName
                ),

              examCategory:
                text(

                  exam.examType ||

                  exam.examCategory

                ),

              totalMarks:
                exam.totalMarks ??
                "",


              collegeId:
                form.collegeId,

              collegeName:
                getCollegeName(
                  form.collegeId
                ),

              departmentId:
                form.departmentId,

              departmentName:
                getDepartmentName(
                  form.departmentId
                ),

              branchId:
                form.branchId,

              branchName:
                getBranchName(
                  form.branchId
                ),


              session:
                form.session,

              schemeValue:
                form.schemeValue,

              schemeType,


              sections:
                row.sections,


              subjects: [

                {

                  subjectId:
                    row.subject.id,

                  subjectCode:
                    text(

                      row.subject.subjectCode ||

                      row.subject.code

                    ),

                  subjectName:
                    text(

                      row.subject.subjectName ||

                      row.subject.name

                    ),

                  date:
                    row.date,

                  time:
                    row.time,

                  roomNo:
                    row.roomNo,

                  remarks:
                    row.remarks

                }

              ],


              roomNo:
                row.roomNo,

              remarks:
                row.remarks,


              imported:
                true,


              createdAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()

            }

          );


          imported += 1;

        }


        setImportRows([]);

        setImportFileName("");


        showMessage(

          "success",

          `${imported} schedule row(s) imported successfully.`

        );

      } catch (error) {

        console.error(
          "Import Save:",
          error
        );


        showMessage(

          "danger",

          `Import failed: ${
            error.message ||
            "Unknown error"
          }`

        );

      } finally {

        setImporting(
          false
        );

      }

    };


  /* =======================================================
     DEPENDENCY SELECT COMPONENT
  ======================================================= */

  const DependencySelect = ({

    label,

    step,

    name,

    value,

    disabled,

    placeholder,

    children

  }) => (

    <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">

      <label className="exam-label">

        <span className="exam-step">

          {step}

        </span>

        {label}

      </label>


      <select

        className="form-control exam-control"

        name={
          name
        }

        value={
          value
        }

        onChange={
          handleDependencyChange
        }

        disabled={
          disabled
        }

      >

        <option value="">

          {placeholder}

        </option>


        {children}

      </select>

    </div>

  );


  /* =======================================================
     LOADING
  ======================================================= */

  if (
    permissionLoading ||
    currentUserLoading
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Examination

            </li>

            <li className="breadcrumb-item active">

              Exam Schedule

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="card">

            <div className="card-body text-center p-4">

              <div

                className="spinner-border text-primary"

                role="status"

              />


              <div className="mt-2 text-muted">

                Loading permissions and college scope...

              </div>

            </div>

          </div>

        </div>

      </div>

    );

  }


  /* =======================================================
     VIEW DENIED
  ======================================================= */

  if (
    !canView
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Examination

            </li>

            <li className="breadcrumb-item active">

              Exam Schedule

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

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

                  {activeRole || "-"}

                </strong>

              </small>


              <small className="d-block">

                Page:{" "}

                <strong>

                  {pagePath || "-"}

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

    );

  }


  /* =======================================================
     UI
  ======================================================= */

  return (

    <>

      <style>

        {`

          .exam-schedule-module {
            --exam-primary: #1f4b99;
            --exam-primary-soft: #eef4ff;
            --exam-border: #e5e9f0;
            --exam-text: #1f2937;
            --exam-muted: #6b7280;
            width: 100%;
            color: var(--exam-text);
          }

          .exam-stat {
            background: #fff;
            border: 1px solid var(--exam-border);
            border-radius: 0;
            padding: 9px 14px;
            min-width: 105px;
            text-align: center;
          }

          .exam-stat strong {
            display: block;
            font-size: 18px;
            color: var(--exam-primary);
          }

          .exam-stat span {
            font-size: 11px;
            color: var(--exam-muted);
          }

          .exam-card {
            border: 1px solid var(--exam-border);
            border-radius: 0;
            box-shadow: none;
            background: #fff;
          }

          .exam-card-title {
            font-size: 14px;
            font-weight: 700;
            margin: 0;
          }

          .exam-card-subtitle {
            font-size: 12px;
            color: var(--exam-muted);
            margin-top: 2px;
          }

          .exam-label {
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 6px;
            color: #374151;
            display: flex;
            align-items: center;
          }

          .exam-step {
            width: 21px;
            height: 21px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: var(--exam-primary-soft);
            color: var(--exam-primary);
            border-radius: 50%;
            font-size: 10px;
            font-weight: 700;
            margin-right: 7px;
            flex: 0 0 auto;
          }

          .exam-control {
            min-height: 40px;
            border-color: #dbe2ec;
            font-size: 13px;
          }

          .exam-control:focus {
            border-color: #7da4e8;
            box-shadow:
              0 0 0 .15rem
              rgba(31,75,153,.11);
          }

          .exam-panel {
            border: 1px solid var(--exam-border);
            border-radius: 10px;
            background: #fff;
            height: 100%;
            overflow: hidden;
          }

          .exam-panel-header {
            padding: 12px 14px;
            border-bottom: 1px solid var(--exam-border);
            background: #fafbfc;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
          }

          .exam-panel-body {
            padding: 12px 14px;
          }

          .exam-list {
            max-height: 300px;
            overflow-y: auto;
            padding-right: 3px;
          }

          .exam-check-row {
            display: flex;
            align-items: flex-start;
            gap: 9px;
            padding: 9px 8px;
            border-bottom: 1px solid #f0f2f5;
            border-radius: 6px;
          }

          .exam-check-row:hover {
            background: #f8faff;
          }

          .exam-check-row input {
            margin-top: 3px;
          }

          .exam-check-title {
            font-size: 12.5px;
            font-weight: 600;
          }

          .exam-check-sub {
            font-size: 11px;
            color: var(--exam-muted);
          }

          .exam-chip {
            display: inline-flex;
            align-items: center;
            padding: 7px 10px;
            border-radius: 8px;
            border: 1px solid #dce3ed;
            background: #fff;
            font-size: 12px;
            margin: 0 6px 6px 0;
            cursor: pointer;
            user-select: none;
          }

          .exam-chip.active {
            color: var(--exam-primary);
            border-color: #9cb9eb;
            background: var(--exam-primary-soft);
            font-weight: 600;
          }

          .exam-chip.disabled {
            opacity: .65;
            cursor: not-allowed;
          }

          .exam-toolbar {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            align-items: center;
          }

          .exam-btn-soft {
            background: #f4f7fb;
            border: 1px solid #dce3ed;
            color: #334155;
          }

          .exam-btn-soft:hover {
            background: #edf2f8;
          }

          .exam-empty {
            padding: 25px 12px;
            text-align: center;
            color: #8a94a4;
            font-size: 12px;
            background: #fafbfc;
            border-radius: 8px;
          }

          .exam-context-bar {
            background: #f8faff;
            border: 1px dashed #cdd9ec;
            border-radius: 9px;
            padding: 10px 12px;
            font-size: 12px;
          }

          .exam-badge {
            display: inline-block;
            border-radius: 6px;
            padding: 4px 7px;
            background: #eef4ff;
            color: #234f98;
            font-size: 10.5px;
            font-weight: 600;
          }

          .exam-table {
            min-width: 1180px;
          }

          .exam-table thead th {
            background: #f7f9fc;
            color: #475569;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: .02em;
            border-bottom: 1px solid #e5e9f0;
            white-space: nowrap;
          }

          .exam-table td {
            font-size: 12px;
            vertical-align: middle;
            border-color: #edf0f4;
          }

          .exam-subject-line + .exam-subject-line {
            border-top: 1px dashed #e5e7eb;
            margin-top: 6px;
            padding-top: 6px;
          }

          .exam-import-preview {
            max-height: 320px;
            overflow: auto;
            -webkit-overflow-scrolling: touch;
          }

          .exam-import-table {
            min-width: 900px;
          }

          .exam-summary-strip {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
          }

          .exam-action-wrap {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }

          .exam-required {
            color: #dc3545;
          }

          @media (max-width: 767.98px) {

            .exam-stat {
              min-width: calc(50% - 4px);
              flex: 1 1 calc(50% - 4px);
            }

            .exam-summary-strip {
              width: 100%;
            }

            .exam-toolbar {
              width: 100%;
              align-items: stretch;
            }

            .exam-toolbar .btn {
              width: 100%;
              flex: 1 1 100%;
              margin: 0 !important;
            }

            .exam-panel-header {
              flex-direction: column;
              align-items: flex-start;
            }

            .exam-panel-header .btn {
              width: 100%;
            }

            .exam-list {
              max-height: 260px;
            }

            .exam-action-wrap .btn {
              width: 100%;
              flex: 1 1 100%;
            }

          }

        `}

      </style>


      <div className="container-fluid">

        {/* PAGE HEADER */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Examination

            </li>

            <li className="breadcrumb-item active">

              Exam Schedule

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-12">

              <div className="exam-schedule-module">

                {/* COLLEGE SCOPE */}

                {!isSuperAdmin &&
                  scopedCollegeId && (

                  <div className="alert alert-info py-2 px-3">

                    Showing exam schedule data only for{" "}

                    <strong>

                      {currentCollegeName}

                    </strong>

                    .

                  </div>

                )}


                {scopeError && (

                  <div className="alert alert-danger py-2 px-3">

                    {scopeError}

                  </div>

                )}


                {message.text && (

                  <div

                    className={
                      `alert alert-${message.type} py-2 px-3`
                    }

                    style={{
                      fontSize: 12
                    }}

                  >

                    {message.text}

                  </div>

                )}


                {/* INTRO */}

                <div className="card mb-3">

                  <div className="card-header">

                    <div className="d-flex justify-content-between align-items-center flex-wrap">

                      <div className="card-title mb-0">

                        <u>

                          Exam Schedule Manager

                        </u>

                      </div>


                      <span className="badge badge-primary">

                        Active Role:{" "}

                        {activeRole || "-"}

                      </span>

                    </div>

                  </div>


                  <div className="card-body">

                    <div className="d-flex flex-wrap justify-content-between align-items-center">

                      <div

                        style={{
                          fontSize: 12,
                          color: "#6b7280"
                        }}

                      >

                        Create, edit, import, export and manage exam schedules.

                      </div>


                      <div className="exam-summary-strip">

                        <div className="exam-stat">

                          <strong>

                            {sections.length}

                          </strong>

                          <span>

                            Sections

                          </span>

                        </div>


                        <div className="exam-stat">

                          <strong>

                            {subjects.length}

                          </strong>

                          <span>

                            Subjects

                          </span>

                        </div>


                        <div className="exam-stat">

                          <strong>

                            {facultyList.length}

                          </strong>

                          <span>

                            Faculty

                          </span>

                        </div>


                        <div className="exam-stat">

                          <strong>

                            {examSchedules.length}

                          </strong>

                          <span>

                            Schedules

                          </span>

                        </div>

                      </div>

                    </div>

                  </div>

                </div>


                {!canAdd &&
                  !canEdit &&
                  !canDelete &&
                  !canImport && (

                  <div className="alert alert-info">

                    This role has view-only access to Exam Schedule.

                  </div>

                )}


                {/* ACADEMIC CONTEXT */}

                <div className="exam-card mb-3">

                  <div className="card-body pb-1">

                    <div className="d-flex justify-content-between align-items-center flex-wrap mb-3">

                      <div>

                        <h5 className="exam-card-title">

                          Academic Context

                        </h5>

                        <div className="exam-card-subtitle">

                          Select in sequence. Parent changes reset dependent fields.

                        </div>

                      </div>


                      <div className="exam-toolbar">

                        {dependencyLoading && (

                          <span

                            className="text-primary"

                            style={{
                              fontSize: 12
                            }}

                          >

                            Loading dependencies...

                          </span>

                        )}


                        <button

                          type="button"

                          className="btn btn-sm exam-btn-soft"

                          disabled={
                            dependencyLoading ||
                            Boolean(editId)
                          }

                          onClick={
                            resetEverything
                          }

                        >

                          Reset Filters

                        </button>

                      </div>

                    </div>


                    <div className="row">

                      {/* COLLEGE */}

                      <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">

                        <label className="exam-label">

                          <span className="exam-step">

                            1

                          </span>

                          College

                        </label>


                        {isSuperAdmin ? (

                          <select

                            className="form-control exam-control"

                            name="collegeId"

                            value={
                              form.collegeId
                            }

                            disabled={
                              Boolean(
                                editId
                              )
                            }

                            onChange={
                              handleDependencyChange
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
                                    college.name ||
                                    college.collegeName
                                  }

                                </option>

                              )
                            )}

                          </select>

                        ) : (

                          <input

                            type="text"

                            className="form-control exam-control"

                            value={
                              currentCollegeName
                            }

                            readOnly

                          />

                        )}

                      </div>


                      {/* DEPARTMENT */}

                      <DependencySelect

                        step="2"

                        label="Department"

                        name="departmentId"

                        value={
                          form.departmentId
                        }

                        disabled={
                          !form.collegeId ||
                          Boolean(editId)
                        }

                        placeholder="Select Department"

                      >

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
                                department.name ||
                                department.departmentName
                              }

                            </option>

                          )
                        )}

                      </DependencySelect>


                      {/* BRANCH */}

                      <DependencySelect

                        step="3"

                        label="Branch"

                        name="branchId"

                        value={
                          form.branchId
                        }

                        disabled={
                          !form.departmentId ||
                          Boolean(editId)
                        }

                        placeholder="Select Branch"

                      >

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
                                branch.name ||
                                branch.branchName
                              }

                            </option>

                          )
                        )}

                      </DependencySelect>


                      {/* SESSION */}

                      <DependencySelect

                        step="4"

                        label="Session"

                        name="session"

                        value={
                          form.session
                        }

                        disabled={

                          !form.branchId ||

                          !sessions.length ||

                          Boolean(editId)

                        }

                        placeholder="Select Session"

                      >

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

                      </DependencySelect>


                      {/* SEMESTER / YEAR */}

                      <DependencySelect

                        step="5"

                        label={
                          schemeType ===
                          "year"

                            ? "Year"

                            : "Semester"
                        }

                        name="schemeValue"

                        value={
                          form.schemeValue
                        }

                        disabled={

                          !form.session ||

                          !schemeValues.length ||

                          Boolean(editId)

                        }

                        placeholder={
                          `Select ${
                            schemeType ===
                            "year"

                              ? "Year"

                              : "Semester"
                          }`
                        }

                      >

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

                              {value}

                            </option>

                          )
                        )}

                      </DependencySelect>


                      {/* EXAM */}

                      <div className="col-xl-2 col-lg-3 col-md-4 col-sm-6 col-12 mb-3">

                        <label className="exam-label">

                          <span className="exam-step">

                            6

                          </span>

                          Exam

                        </label>


                        <select

                          className="form-control exam-control"

                          value={
                            examType
                          }

                          disabled={

                            !contextReady ||

                            !availableExamTypes.length ||

                            !canManageEntry

                          }

                          onChange={
                            event =>
                              setExamType(
                                event.target.value
                              )
                          }

                        >

                          <option value="">

                            Select Exam

                          </option>


                          {availableExamTypes.map(
                            exam => (

                              <option

                                key={
                                  exam.id
                                }

                                value={
                                  exam.id
                                }

                              >

                                {exam.examName}

                                {exam.examType
                                  ? ` (${exam.examType})`
                                  : ""
                                }

                                {exam.totalMarks
                                  ? ` - ${exam.totalMarks} Marks`
                                  : ""
                                }

                              </option>

                            )
                          )}

                        </select>

                      </div>

                    </div>


                    {contextReady && (

                      <div className="exam-context-bar mb-3">

                        <strong>

                          Loaded:

                        </strong>

                        {" "}

                        {sections.length} section(s),

                        {" "}

                        {subjects.length} subject(s),

                        {" "}

                        {facultyList.length} faculty member(s),

                        {" "}

                        {availableExamTypes.length} exam type(s).


                        {!sections.length && (

                          <span className="text-danger ml-2">

                            No sections found for this Session +{" "}

                            {
                              schemeType ===
                              "year"

                                ? "Year"

                                : "Semester"
                            }

                            .

                          </span>

                        )}

                      </div>

                    )}

                  </div>

                </div>


                {/* IMPORT / EXPORT */}

                {(

                  canDownload ||

                  canImport ||

                  canExport

                ) && (

                  <div className="exam-card mb-3">

                    <div className="card-body py-3">

                      <div className="d-flex justify-content-between align-items-center flex-wrap">

                        <div>

                          <h5 className="exam-card-title">

                            Import / Export Tools

                          </h5>

                          <div className="exam-card-subtitle">

                            Excel import validates Sections, Subject Code, Faculty Code, Date and Time.

                          </div>

                        </div>


                        <div className="exam-toolbar">

                          {canDownload && (

                            <button

                              type="button"

                              className="btn btn-sm exam-btn-soft"

                              onClick={
                                downloadSample
                              }

                            >

                              Download Sample

                            </button>

                          )}


                          {canImport && (

                            <button

                              type="button"

                              className="btn btn-sm btn-outline-primary"

                              disabled={

                                !contextReady ||

                                !examType ||

                                importing

                              }

                              onClick={
                                () =>
                                  fileInputRef
                                    .current
                                    ?.click()
                              }

                            >

                              Import Excel

                            </button>

                          )}


                          {canExport && (

                            <>

                              <button

                                type="button"

                                className="btn btn-sm btn-outline-success"

                                onClick={
                                  exportExcel
                                }

                              >

                                Export Excel

                              </button>


                              <button

                                type="button"

                                className="btn btn-sm btn-outline-secondary"

                                onClick={
                                  exportCsv
                                }

                              >

                                Export CSV

                              </button>

                            </>

                          )}


                          <input

                            ref={
                              fileInputRef
                            }

                            type="file"

                            accept=".xlsx,.xls,.csv"

                            style={{
                              display: "none"
                            }}

                            onChange={
                              handleImportFile
                            }

                          />

                        </div>

                      </div>

                    </div>

                  </div>

                )}


                {/* IMPORT PREVIEW */}

                {canImport &&
                  importRows.length >
                    0 && (

                  <div className="exam-card mb-3">

                    <div className="card-body">

                      <div className="d-flex justify-content-between align-items-center flex-wrap mb-3">

                        <div>

                          <h5 className="exam-card-title">

                            Import Preview

                          </h5>

                          <div className="exam-card-subtitle">

                            {importFileName}

                            {" · "}

                            {
                              importRows.filter(
                                row =>
                                  row.valid
                              ).length
                            }

                            {" valid · "}

                            {
                              importRows.filter(
                                row =>
                                  !row.valid
                              ).length
                            }

                            {" invalid"}

                          </div>

                        </div>


                        <div className="exam-toolbar">

                          <button

                            type="button"

                            className="btn btn-sm exam-btn-soft"

                            onClick={
                              () => {

                                setImportRows([]);

                                setImportFileName("");

                              }
                            }

                          >

                            Cancel

                          </button>


                          <button

                            type="button"

                            className="btn btn-sm btn-success"

                            disabled={

                              importing ||

                              !importRows.some(
                                row =>
                                  row.valid
                              )

                            }

                            onClick={
                              importValidRows
                            }

                          >

                            {importing
                              ? "Importing..."
                              : "Import Valid Rows"
                            }

                          </button>

                        </div>

                      </div>


                      <div className="table-responsive exam-import-preview">

                        <table className="table table-sm table-bordered exam-table exam-import-table mb-0">

                          <thead>

                            <tr>

                              <th>
                                Row
                              </th>

                              <th>
                                Sections
                              </th>

                              <th>
                                Subject
                              </th>

                              <th>
                                Faculty
                              </th>

                              <th>
                                Date
                              </th>

                              <th>
                                Time
                              </th>

                              <th>
                                Room
                              </th>

                              <th>
                                Status
                              </th>

                            </tr>

                          </thead>


                          <tbody>

                            {importRows.map(
                              row => (

                                <tr

                                  key={
                                    row.rowNumber
                                  }

                                >

                                  <td>

                                    {row.rowNumber}

                                  </td>


                                  <td>

                                    {
                                      row.sections.join(
                                        ", "
                                      )
                                    }

                                  </td>


                                  <td>

                                    {row.subjectCode}

                                  </td>


                                  <td>

                                    {row.facultyCode}

                                  </td>


                                  <td>

                                    {row.date || "-"}

                                  </td>


                                  <td>

                                    {row.time || "-"}

                                  </td>


                                  <td>

                                    {row.roomNo || "-"}

                                  </td>


                                  <td

                                    style={{
                                      minWidth: 180
                                    }}

                                  >

                                    {row.valid ? (

                                      <span className="badge badge-success">

                                        Valid

                                      </span>

                                    ) : (

                                      <span

                                        className="text-danger"

                                        style={{
                                          fontSize: 11
                                        }}

                                      >

                                        {
                                          row.errors.join(
                                            "; "
                                          )
                                        }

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

                  </div>

                )}


                {/* MAIN SCHEDULER */}

                {(

                  canAdd ||

                  canEdit

                ) && (

                  <div className="row">

                    {/* SELECTIONS */}

                    <div className="col-xl-8 col-lg-12 mb-3">

                      <div className="exam-card h-100">

                        <div className="card-body">

                          <div className="d-flex justify-content-between align-items-center flex-wrap mb-3">

                            <div>

                              <h5 className="exam-card-title">

                                {editId
                                  ? "Edit Schedule Selection"
                                  : "Build Schedule Selection"
                                }

                              </h5>

                              <div className="exam-card-subtitle">

                                Choose sections, subjects and invigilator / faculty.

                              </div>

                            </div>


                            {editId && (

                              <span className="badge badge-warning">

                                Edit Mode

                              </span>

                            )}

                          </div>


                          {!canManageEntry && (

                            <div className="alert alert-warning">

                              {editId
                                ? "Edit permission is disabled."
                                : "Add permission is disabled."
                              }

                            </div>

                          )}


                          <div className="row">

                            {/* SECTIONS */}

                            <div className="col-lg-4 col-md-12 mb-3">

                              <div className="exam-panel">

                                <div className="exam-panel-header">

                                  <div>

                                    <div className="exam-card-title">

                                      Sections

                                    </div>

                                    <div className="exam-card-subtitle">

                                      {selectedSections.length} selected

                                    </div>

                                  </div>


                                  <button

                                    type="button"

                                    className="btn btn-sm exam-btn-soft"

                                    disabled={

                                      !sections.length ||

                                      !canManageEntry

                                    }

                                    onClick={
                                      toggleAllSections
                                    }

                                  >

                                    {sections.length &&
                                    selectedSections.length ===
                                      sections.length

                                      ? "Clear"

                                      : "Select All"
                                    }

                                  </button>

                                </div>


                                <div className="exam-panel-body">

                                  {!contextReady ? (

                                    <div className="exam-empty">

                                      Complete Academic Context first.

                                    </div>

                                  ) :

                                  !sections.length ? (

                                    <div className="exam-empty">

                                      No sections found.

                                    </div>

                                  ) : (

                                    <div>

                                      {sections.map(
                                        section => {

                                          const active =
                                            selectedSections.includes(
                                              section
                                            );


                                          return (

                                            <span

                                              key={
                                                section
                                              }

                                              className={
                                                `exam-chip ${
                                                  active
                                                    ? "active"
                                                    : ""
                                                } ${
                                                  !canManageEntry
                                                    ? "disabled"
                                                    : ""
                                                }`
                                              }

                                              onClick={
                                                () =>
                                                  toggleItem(

                                                    section,

                                                    selectedSections,

                                                    setSelectedSections

                                                  )
                                              }

                                            >

                                              <input

                                                type="checkbox"

                                                checked={
                                                  active
                                                }

                                                disabled={
                                                  !canManageEntry
                                                }

                                                readOnly

                                                style={{
                                                  marginRight: 6
                                                }}

                                              />

                                              {section}

                                            </span>

                                          );

                                        }
                                      )}

                                    </div>

                                  )}

                                </div>

                              </div>

                            </div>


                            {/* SUBJECTS */}

                            <div className="col-lg-4 col-md-6 mb-3">

                              <div className="exam-panel">

                                <div className="exam-panel-header">

                                  <div>

                                    <div className="exam-card-title">

                                      Subjects

                                    </div>

                                    <div className="exam-card-subtitle">

                                      {selectedSubjects.length} selected

                                    </div>

                                  </div>


                                  <button

                                    type="button"

                                    className="btn btn-sm exam-btn-soft"

                                    disabled={

                                      !filteredSubjects.length ||

                                      !canManageEntry

                                    }

                                    onClick={
                                      toggleAllVisibleSubjects
                                    }

                                  >

                                    Select / Clear

                                  </button>

                                </div>


                                <div className="exam-panel-body">

                                  <input

                                    type="text"

                                    className="form-control form-control-sm mb-2"

                                    placeholder="Search subject..."

                                    value={
                                      subjectSearch
                                    }

                                    onChange={
                                      event =>
                                        setSubjectSearch(
                                          event.target.value
                                        )
                                    }

                                  />


                                  {!filteredSubjects.length ? (

                                    <div className="exam-empty">

                                      No subjects found.

                                    </div>

                                  ) : (

                                    <div className="exam-list">

                                      {filteredSubjects.map(
                                        subject => {

                                          const code =
                                            text(

                                              subject.subjectCode ||

                                              subject.code

                                            );


                                          const name =
                                            text(

                                              subject.subjectName ||

                                              subject.name

                                            );


                                          return (

                                            <label

                                              className="exam-check-row mb-0"

                                              key={
                                                subject.id
                                              }

                                            >

                                              <input

                                                type="checkbox"

                                                checked={
                                                  selectedSubjects.includes(
                                                    subject.id
                                                  )
                                                }

                                                disabled={
                                                  !canManageEntry
                                                }

                                                onChange={
                                                  () =>
                                                    toggleItem(

                                                      subject.id,

                                                      selectedSubjects,

                                                      setSelectedSubjects

                                                    )
                                                }

                                              />


                                              <span>

                                                <span className="exam-check-title">

                                                  {name || code}

                                                </span>

                                                <span className="exam-check-sub d-block">

                                                  {code}

                                                </span>

                                              </span>

                                            </label>

                                          );

                                        }
                                      )}

                                    </div>

                                  )}

                                </div>

                              </div>

                            </div>


                            {/* FACULTY */}

                            <div className="col-lg-4 col-md-6 mb-3">

                              <div className="exam-panel">

                                <div className="exam-panel-header">

                                  <div>

                                    <div className="exam-card-title">

                                      Faculty / Invigilator

                                    </div>

                                    <div className="exam-card-subtitle">

                                      {selectedFaculty.length} selected

                                    </div>

                                  </div>


                                  <button

                                    type="button"

                                    className="btn btn-sm exam-btn-soft"

                                    disabled={

                                      !filteredFaculty.length ||

                                      !canManageEntry

                                    }

                                    onClick={
                                      toggleAllVisibleFaculty
                                    }

                                  >

                                    Select / Clear

                                  </button>

                                </div>


                                <div className="exam-panel-body">

                                  <input

                                    type="text"

                                    className="form-control form-control-sm mb-2"

                                    placeholder="Search faculty..."

                                    value={
                                      facultySearch
                                    }

                                    onChange={
                                      event =>
                                        setFacultySearch(
                                          event.target.value
                                        )
                                    }

                                  />


                                  {!filteredFaculty.length ? (

                                    <div className="exam-empty">

                                      No faculty found.

                                    </div>

                                  ) : (

                                    <div className="exam-list">

                                      {filteredFaculty.map(
                                        faculty => {

                                          const code =
                                            text(

                                              faculty.facultyCode ||

                                              faculty.employeeCode ||

                                              faculty.code

                                            );


                                          return (

                                            <label

                                              className="exam-check-row mb-0"

                                              key={
                                                faculty.id
                                              }

                                            >

                                              <input

                                                type="checkbox"

                                                checked={
                                                  selectedFaculty.includes(
                                                    faculty.id
                                                  )
                                                }

                                                disabled={
                                                  !canManageEntry
                                                }

                                                onChange={
                                                  () =>
                                                    toggleItem(

                                                      faculty.id,

                                                      selectedFaculty,

                                                      setSelectedFaculty

                                                    )
                                                }

                                              />


                                              <span>

                                                <span className="exam-check-title">

                                                  {faculty.name}

                                                </span>

                                                <span className="exam-check-sub d-block">

                                                  {code || "No code"}

                                                </span>

                                              </span>

                                            </label>

                                          );

                                        }
                                      )}

                                    </div>

                                  )}

                                </div>

                              </div>

                            </div>

                          </div>

                        </div>

                      </div>

                    </div>


                    {/* DETAILS */}

                    <div className="col-xl-4 col-lg-12 mb-3">

                      <div className="exam-card h-100">

                        <div className="card-body">

                          <h5 className="exam-card-title mb-1">

                            Schedule Details

                          </h5>

                          <div className="exam-card-subtitle mb-3">

                            Date, time and optional room / remarks.

                          </div>


                          <div className="form-group">

                            <label className="exam-label">

                              Exam Date

                              <span className="exam-required ml-1">

                                *

                              </span>

                            </label>


                            <input

                              type="date"

                              className="form-control exam-control"

                              value={
                                examDate
                              }

                              disabled={
                                !canManageEntry
                              }

                              onChange={
                                event =>
                                  setExamDate(
                                    event.target.value
                                  )
                              }

                            />

                          </div>


                          <div className="form-group">

                            <label className="exam-label">

                              Exam Time

                              <span className="exam-required ml-1">

                                *

                              </span>

                            </label>


                            <input

                              type="time"

                              className="form-control exam-control"

                              value={
                                examTime
                              }

                              disabled={
                                !canManageEntry
                              }

                              onChange={
                                event =>
                                  setExamTime(
                                    event.target.value
                                  )
                              }

                            />

                          </div>


                          <div className="form-group">

                            <label className="exam-label">

                              Room / Hall No.

                            </label>


                            <input

                              type="text"

                              className="form-control exam-control"

                              placeholder="e.g. R-101 / Lab-2"

                              value={
                                roomNo
                              }

                              disabled={
                                !canManageEntry
                              }

                              onChange={
                                event =>
                                  setRoomNo(
                                    event.target.value
                                  )
                              }

                            />

                          </div>


                          <div className="form-group">

                            <label className="exam-label">

                              Remarks

                            </label>


                            <textarea

                              className="form-control exam-control"

                              rows="3"

                              placeholder="Optional notes / instructions"

                              value={
                                remarks
                              }

                              disabled={
                                !canManageEntry
                              }

                              onChange={
                                event =>
                                  setRemarks(
                                    event.target.value
                                  )
                              }

                            />

                          </div>


                          {selectedExam && (

                            <div className="exam-context-bar mb-3">

                              <strong>

                                {selectedExam.examName}

                              </strong>


                              <div className="text-muted mt-1">

                                {
                                  selectedExam.examType ||
                                  "Exam"
                                }

                                {selectedExam.totalMarks
                                  ? ` · ${selectedExam.totalMarks} marks`
                                  : ""
                                }

                              </div>

                            </div>

                          )}


                          {canManageEntry && (

                            <button

                              type="button"

                              className="btn btn-primary btn-block"

                              disabled={
                                loading
                              }

                              onClick={
                                handleSave
                              }

                            >

                              {loading

                                ? "Saving..."

                                : editId

                                  ? "Update Exam Schedule"

                                  : "Save Exam Schedule"
                              }

                            </button>

                          )}


                          <button

                            type="button"

                            className="btn exam-btn-soft btn-block mt-2"

                            disabled={
                              loading
                            }

                            onClick={
                              resetEntryForm
                            }

                          >

                            {editId
                              ? "Cancel Edit"
                              : "Clear Entry"
                            }

                          </button>

                        </div>

                      </div>

                    </div>

                  </div>

                )}


                {/* SAVED SCHEDULES */}

                <div className="exam-card mb-4">

                  <div className="card-body">

                    <div className="d-flex justify-content-between align-items-center flex-wrap mb-3">

                      <div>

                        <h5 className="exam-card-title">

                          Saved Exam Schedules

                        </h5>

                        <div className="exam-card-subtitle">

                          {filteredSchedules.length} visible record(s)

                        </div>

                      </div>


                      <div

                        style={{
                          width: "100%",
                          maxWidth: 430
                        }}

                      >

                        <input

                          type="text"

                          className="form-control form-control-sm"

                          placeholder="Search exam, subject, faculty, section, room..."

                          value={
                            searchTerm
                          }

                          onChange={
                            event =>
                              setSearchTerm(
                                event.target.value
                              )
                          }

                        />

                      </div>

                    </div>


                    <div className="table-responsive">

                      <table className="table table-hover exam-table mb-0">

                        <thead>

                          <tr>

                            <th>
                              Exam
                            </th>

                            <th>
                              Subject & Schedule
                            </th>

                            <th>
                              Sections
                            </th>

                            <th>
                              Faculty
                            </th>

                            <th>
                              Academic Context
                            </th>

                            <th>
                              Room
                            </th>

                            <th>
                              Actions
                            </th>

                          </tr>

                        </thead>


                        <tbody>

                          {!filteredSchedules.length ? (

                            <tr>

                              <td
                                colSpan="7"
                              >

                                <div className="exam-empty">

                                  {contextReady
                                    ? "No exam schedule records found for this selection."
                                    : "Select Branch, Session and Semester/Year to view schedules."
                                  }

                                </div>

                              </td>

                            </tr>

                          ) : (

                            filteredSchedules.map(
                              record => (

                                <tr
                                  key={
                                    record.id
                                  }
                                >

                                  {/* EXAM */}

                                  <td>

                                    <strong>

                                      {
                                        record.examName ||
                                        "-"
                                      }

                                    </strong>

                                    <div

                                      className="text-muted mt-1"

                                      style={{
                                        fontSize: 11
                                      }}

                                    >

                                      {
                                        record.examCategory ||
                                        "Exam"
                                      }

                                      {record.totalMarks
                                        ? ` · ${record.totalMarks} marks`
                                        : ""
                                      }

                                    </div>

                                  </td>


                                  {/* SUBJECT */}

                                  <td

                                    style={{
                                      minWidth: 230
                                    }}

                                  >

                                    {(
                                      record.subjects ||
                                      []
                                    ).map(
                                      (
                                        subject,
                                        index
                                      ) => (

                                        <div

                                          className="exam-subject-line"

                                          key={
                                            `${record.id}-${index}`
                                          }

                                        >

                                          <div>

                                            <span className="exam-badge mr-1">

                                              {
                                                subject.subjectCode ||
                                                "-"
                                              }

                                            </span>

                                            <strong>

                                              {
                                                subject.subjectName ||
                                                "-"
                                              }

                                            </strong>

                                          </div>


                                          <div

                                            className="text-muted mt-1"

                                            style={{
                                              fontSize: 11
                                            }}

                                          >

                                            {
                                              subject.date ||
                                              "No date"
                                            }

                                            {" · "}

                                            {
                                              subject.time ||
                                              "No time"
                                            }

                                          </div>

                                        </div>

                                      )
                                    )}

                                  </td>


                                  {/* SECTION */}

                                  <td>

                                    {(
                                      record.sections ||
                                      []
                                    ).map(
                                      section => (

                                        <span

                                          className="exam-badge mr-1 mb-1"

                                          key={
                                            section
                                          }

                                        >

                                          {section}

                                        </span>

                                      )
                                    )}

                                  </td>


                                  {/* FACULTY */}

                                  <td>

                                    <strong>

                                      {
                                        record.facultyName ||
                                        "-"
                                      }

                                    </strong>

                                    <div

                                      className="text-muted"

                                      style={{
                                        fontSize: 11
                                      }}

                                    >

                                      {
                                        record.facultyCode ||
                                        "No code"
                                      }

                                    </div>

                                  </td>


                                  {/* ACADEMIC CONTEXT */}

                                  <td

                                    style={{
                                      minWidth: 180
                                    }}

                                  >

                                    <div>

                                      {
                                        record.branchName ||
                                        "-"
                                      }

                                    </div>


                                    <div

                                      className="text-muted"

                                      style={{
                                        fontSize: 11
                                      }}

                                    >

                                      {
                                        record.session ||
                                        "-"
                                      }

                                      {" · "}

                                      {
                                        record.schemeValue ||
                                        "-"
                                      }

                                    </div>


                                    <div

                                      className="text-muted"

                                      style={{
                                        fontSize: 10.5
                                      }}

                                    >

                                      {
                                        record.departmentName ||
                                        ""
                                      }

                                    </div>

                                  </td>


                                  {/* ROOM */}

                                  <td>

                                    {
                                      record.roomNo ||

                                      record.subjects?.[0]?.roomNo ||

                                      "-"
                                    }

                                  </td>


                                  {/* ACTION */}

                                  <td>

                                    <div className="exam-action-wrap">

                                      {canEdit && (

                                        <button

                                          type="button"

                                          className="btn btn-sm btn-outline-primary"

                                          onClick={
                                            () =>
                                              handleEdit(
                                                record
                                              )
                                          }

                                        >

                                          Edit

                                        </button>

                                      )}


                                      {canDelete && (

                                        <button

                                          type="button"

                                          className="btn btn-sm btn-outline-danger"

                                          onClick={
                                            () =>
                                              handleDelete(
                                                record
                                              )
                                          }

                                        >

                                          Delete

                                        </button>

                                      )}


                                      {!canEdit &&
                                        !canDelete && (

                                        <span className="text-muted">

                                          View Only

                                        </span>

                                      )}

                                    </div>

                                  </td>

                                </tr>

                              )
                            )

                          )}

                        </tbody>

                      </table>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

    </>

  );

};


export default AddExamSchedule;
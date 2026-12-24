import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  collection,
  getDocs,
  getDoc,
  query,
  where,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp
} from "firebase/firestore";

import {
  onAuthStateChanged
} from "firebase/auth";

import {
  auth,
  db
} from "../firebase/firebase";

import {
  usePagePermissions
} from "../hooks/usePagePermissions";


/* =========================================================
   HELPERS
========================================================= */

const normalizeRole = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


const normalize = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();


const sameValue = (a, b) =>
  normalize(a) === normalize(b);


const uniqueArray = (values = []) => [
  ...new Set(
    values.filter(Boolean)
  )
];


const sectionMatches = (
  mappingSection,
  targetSection
) => {

  if (
    !targetSection ||
    sameValue(
      targetSection,
      "All"
    )
  ) {
    return true;
  }


  if (!mappingSection) {
    return true;
  }


  if (
    Array.isArray(
      mappingSection
    )
  ) {

    return mappingSection.some(
      item =>
        sameValue(
          item,
          targetSection
        ) ||
        [
          "all",
          "both",
          "all sections"
        ].includes(
          normalize(item)
        )
    );

  }


  const value =
    normalize(
      mappingSection
    );


  if (
    value === "all" ||
    value === "both" ||
    value === "all sections"
  ) {
    return true;
  }


  return String(
    mappingSection
  )
    .split(/[,/&|]+/)
    .map(normalize)
    .includes(
      normalize(
        targetSection
      )
    );

};


/* =========================================================
   COMPONENT
========================================================= */

const AdminSubjectMappingStud = () => {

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
    canExport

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
     MASTER DATA
  ======================================================= */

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
    sessionDocuments,
    setSessionDocuments
  ] = useState([]);


  const [
    subjects,
    setSubjects
  ] = useState([]);


  const [
    students,
    setStudents
  ] = useState([]);


  /* =======================================================
     MAPPINGS
  ======================================================= */

  const [
    facultySubjectMappings,
    setFacultySubjectMappings
  ] = useState([]);


  const [
    studentMappings,
    setStudentMappings
  ] = useState([]);


  /* =======================================================
     ACADEMIC FILTERS
  ======================================================= */

  const [
    context,
    setContext
  ] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    session: "",

    schemeType: "",

    schemeValue: "",

    section: ""

  });


  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);


  /* =======================================================
     SELECTION
  ======================================================= */

  const [
    selectedStudents,
    setSelectedStudents
  ] = useState([]);


  const [
    selectedSubjects,
    setSelectedSubjects
  ] = useState([]);


  /* =======================================================
     SEARCH
  ======================================================= */

  const [
    studentSearch,
    setStudentSearch
  ] = useState("");


  const [
    subjectSearch,
    setSubjectSearch
  ] = useState("");


  const [
    assignedSearch,
    setAssignedSearch
  ] = useState("");


  const [
    assignedSectionFilter,
    setAssignedSectionFilter
  ] = useState("All");


  /* =======================================================
     ASSIGNED LIST
  ======================================================= */

  const [
    studentWiseList,
    setStudentWiseList
  ] = useState([]);


  /* =======================================================
     MANAGE SUBJECT MODAL
  ======================================================= */

  const [
    showManageModal,
    setShowManageModal
  ] = useState(false);


  const [
    manageStudent,
    setManageStudent
  ] = useState(null);


  const [
    manageSearch,
    setManageSearch
  ] = useState("");


  /* =======================================================
     ASSIGN MORE MODAL
  ======================================================= */

  const [
    showExtraModal,
    setShowExtraModal
  ] = useState(false);


  const [
    activeStudent,
    setActiveStudent
  ] = useState(null);


  const [
    extraSearch,
    setExtraSearch
  ] = useState("");


  const [
    extraSelectedSubjects,
    setExtraSelectedSubjects
  ] = useState([]);


  /* =======================================================
     LOADING
  ======================================================= */

  const [
    pageLoading,
    setPageLoading
  ] = useState(false);


  const [
    loadingStudents,
    setLoadingStudents
  ] = useState(false);


  const [
    loadingAssigned,
    setLoadingAssigned
  ] = useState(false);


  const [
    saving,
    setSaving
  ] = useState(false);


  const [
    savingExtra,
    setSavingExtra
  ] = useState(false);


  const [
    removingSubjectKey,
    setRemovingSubjectKey
  ] = useState("");


  /* =======================================================
     SUBJECT HELPERS
  ======================================================= */

  const getSubjectKey = (
    subject
  ) => {

    const facultyKey =
      normalize(
        subject?.facultyCode ||
        subject?.facultyId ||
        subject?.facultyName ||
        ""
      );


    const subjectCode =
      normalize(
        subject?.subjectCode
      );


    const subjectName =
      normalize(
        subject?.subjectName
      );


    return [
      facultyKey,
      subjectCode,
      subjectName
    ].join("|");

  };


  const isSameSubject = (
    first,
    second
  ) =>
    getSubjectKey(
      first
    ) ===
    getSubjectKey(
      second
    );


  const makeSubjectsUnique = (
    list = []
  ) => {

    const map =
      new Map();


    list.forEach(
      subject => {

        if (
          !subject?.subjectCode &&
          !subject?.subjectName
        ) {
          return;
        }


        const key =
          getSubjectKey(
            subject
          );


        if (
          !map.has(
            key
          )
        ) {

          map.set(
            key,
            subject
          );

        }

      }
    );


    return Array.from(
      map.values()
    );

  };


  const convertMappedSubject = (
    mapping,
    subject
  ) => ({

    subjectId:
      subject.subjectId ||
      subject.id ||
      "",

    subjectCode:
      subject.subjectCode ||
      "",

    subjectName:
      subject.subjectName ||
      "",

    credits:
      subject.credits ??
      "",

    type:
      subject.type ||
      "",

    facultyId:
      mapping.facultyId ||
      "",

    facultyName:
      mapping.facultyName ||
      "Faculty Not Available",

    facultyCode:
      mapping.facultyCode ||
      "",

    facultyMappingId:
      mapping.id ||
      "",

    mappingSection:
      mapping.section ||
      "",

    source:
      "FACULTY_MAPPING"

  });


  const convertRawSubject = (
    subject
  ) => ({

    subjectId:
      subject.id ||
      subject.subjectId ||
      "",

    subjectCode:
      subject.subjectCode ||
      "",

    subjectName:
      subject.subjectName ||
      "",

    credits:
      subject.credits ??
      "",

    type:
      subject.type ||
      "",

    facultyId: "",

    facultyName:
      "Faculty Not Mapped",

    facultyCode: "",

    facultyMappingId: "",

    mappingSection:
      subject.section ||
      "",

    source:
      "SUBJECT_MASTER"

  });


  /* =======================================================
     CURRENT ERP USER
  ======================================================= */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(

        auth,

        async firebaseUser => {

          setCurrentUserLoading(
            true
          );


          setScopeError("");


          if (!firebaseUser) {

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
              "Current ERP user error:",
              error
            );


            setCurrentERPUser(
              null
            );


            setScopeError(
              "Unable to determine logged-in ERP user."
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

  }, []);


  /* =======================================================
     COLLEGE RESOLUTION
  ======================================================= */

  const resolveOwnCollege =
    async () => {

      if (
        !currentUserCollegeKey
      ) {
        return null;
      }


      try {

        const direct =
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
          direct.exists()
        ) {

          return {

            id:
              direct.id,

            ...direct.data()

          };

        }

      } catch (error) {

        console.warn(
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

          const q =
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

            );


          const snapshot =
            await getDocs(q);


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
            `College ${field}:`,
            error
          );

        }

      }


      return null;

    };


  /* =======================================================
     FETCH COLLEGES
  ======================================================= */

  const fetchColleges =
    async () => {

      if (
        isSuperAdmin
      ) {

        const snapshot =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );


        const list =
          snapshot.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        setColleges(list);

        return list;

      }


      const ownCollege =
        await resolveOwnCollege();


      const list =
        ownCollege
          ? [ownCollege]
          : [];


      setColleges(list);

      return list;

    };


  /* =======================================================
     FETCH DEPARTMENTS
  ======================================================= */

  const fetchDepartments =
    async collegeId => {

      if (!collegeId) {

        setDepartments([]);

        return [];

      }


      if (
        !isSuperAdmin &&
        collegeId !==
          scopedCollegeId
      ) {

        setDepartments([]);

        return [];

      }


      const snapshot =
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


      const list =
        snapshot.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      setDepartments(list);

      return list;

    };


  /* =======================================================
     FETCH BRANCHES
  ======================================================= */

  const fetchBranches =
    async departmentId => {

      if (!departmentId) {

        setBranches([]);

        return [];

      }


      const department =
        departments.find(
          item =>
            item.id ===
            departmentId
        );


      if (!department) {

        setBranches([]);

        return [];

      }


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
              departmentId
            )

          )

        );


      let list =
        snapshot.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      if (
        !isSuperAdmin
      ) {

        list =
          list.filter(
            branch =>
              !branch.collegeId ||
              branch.collegeId ===
                scopedCollegeId
          );

      }


      setBranches(list);

      return list;

    };


  /* =======================================================
     FETCH SESSIONS
  ======================================================= */

  const fetchSessions =
    async branchId => {

      if (!branchId) {

        setSessionDocuments([]);

        return [];

      }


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
              branchId
            )

          )

        );


      const list =
        snapshot.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      setSessionDocuments(
        list
      );


      return list;

    };


  const getSessionValue = (
    data
  ) =>

    data?.session ||

    data?.sessionName ||

    data?.name ||

    data?.value ||

    "";


  const sessions =
    useMemo(
      () =>

        uniqueArray(

          sessionDocuments.map(
            item =>
              getSessionValue(
                item
              )
          )

        ),

      [
        sessionDocuments
      ]
    );


  /* =======================================================
     SECTIONS
  ======================================================= */

  const sections =
    useMemo(
      () => {

        if (
          !context.session ||
          !context.schemeValue
        ) {

          return [];

        }


        let matching =
          sessionDocuments.filter(
            item => {

              const sessionMatch =
                sameValue(

                  getSessionValue(
                    item
                  ),

                  context.session

                );


              const typeMatch =
                !item.schemeType ||

                !context.schemeType ||

                sameValue(
                  item.schemeType,
                  context.schemeType
                );


              const schemeMatch =
                !item.schemeValue ||

                sameValue(
                  item.schemeValue,
                  context.schemeValue
                );


              return (
                sessionMatch &&
                typeMatch &&
                schemeMatch
              );

            }
          );


        if (
          matching.length ===
          0
        ) {

          matching =
            sessionDocuments.filter(
              item =>
                sameValue(

                  getSessionValue(
                    item
                  ),

                  context.session

                )
            );

        }


        return uniqueArray(

          matching.flatMap(
            item => {

              if (
                Array.isArray(
                  item.sections
                )
              ) {

                return item.sections;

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

      },

      [
        sessionDocuments,
        context.session,
        context.schemeType,
        context.schemeValue
      ]
    );


  /* =======================================================
     FACULTY MAPPINGS
  ======================================================= */

  const fetchFacultyMappings =
    async collegeId => {

      if (!collegeId) {

        setFacultySubjectMappings(
          []
        );

        return [];

      }


      const snapshot =
        await getDocs(

          query(

            collection(
              db,
              "faculty_subject_mapping"
            ),

            where(
              "collegeId",
              "==",
              collegeId
            )

          )

        );


      const list =
        snapshot.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      setFacultySubjectMappings(
        list
      );


      return list;

    };


  /* =======================================================
     STUDENT MAPPINGS
  ======================================================= */

  const fetchStudentMappings =
    async collegeId => {

      if (!collegeId) {

        setStudentMappings([]);

        return [];

      }


      const snapshot =
        await getDocs(

          query(

            collection(
              db,
              "student_subject_mapping"
            ),

            where(
              "collegeId",
              "==",
              collegeId
            )

          )

        );


      const list =
        snapshot.docs.map(
          item => ({

            id:
              item.id,

            ...item.data()

          })
        );


      setStudentMappings(list);

      return list;

    };


  /* =======================================================
     COLLEGE SECURITY CHECK
  ======================================================= */

  const canAccessCollege = (
    collegeId
  ) => {

    if (
      isSuperAdmin
    ) {

      return true;

    }


    return Boolean(
      scopedCollegeId
    ) &&
      collegeId ===
        scopedCollegeId;

  };


  /* =======================================================
     INITIAL PAGE
  ======================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading
    ) {

      return;

    }


    if (!canView) {

      return;

    }


    initializePage();

  }, [

    permissionLoading,

    currentUserLoading,

    activeRole,

    canView,

    isSuperAdmin,

    currentUserCollegeKey

  ]);


  useEffect(() => {

    setShowManageModal(
      false
    );

    setShowExtraModal(
      false
    );

    setManageStudent(
      null
    );

    setActiveStudent(
      null
    );

  }, [
    activeRole
  ]);


  const initializePage =
    async () => {

      try {

        setPageLoading(
          true
        );


        setScopeError("");


        setDepartments([]);

        setBranches([]);

        setSessionDocuments([]);

        setSubjects([]);

        setStudents([]);

        setStudentWiseList([]);

        setSelectedStudents([]);

        setSelectedSubjects([]);

        setSchemeValues([]);


        const collegeList =
          await fetchColleges();


        if (
          isSuperAdmin
        ) {

          setScopedCollegeId(
            ""
          );


          setContext({

            collegeId: "",

            departmentId: "",

            branchId: "",

            session: "",

            schemeType: "",

            schemeValue: "",

            section: ""

          });


          setFacultySubjectMappings(
            []
          );


          setStudentMappings(
            []
          );


          return;

        }


        const ownCollege =
          collegeList[0];


        if (!ownCollege) {

          setScopedCollegeId(
            ""
          );


          setScopeError(
            "No valid college is assigned to this ERP user."
          );


          return;

        }


        setScopedCollegeId(
          ownCollege.id
        );


        setContext({

          collegeId:
            ownCollege.id,

          departmentId: "",

          branchId: "",

          session: "",

          schemeType: "",

          schemeValue: "",

          section: ""

        });


        await Promise.all([

          fetchDepartments(
            ownCollege.id
          ),

          fetchFacultyMappings(
            ownCollege.id
          ),

          fetchStudentMappings(
            ownCollege.id
          )

        ]);

      } catch (error) {

        console.error(
          error
        );


        setScopeError(
          error.message ||
          "Unable to load page."
        );

      } finally {

        setPageLoading(
          false
        );

      }

    };


  /* =======================================================
     COLLEGE CHANGE
  ======================================================= */

  const handleCollegeChange =
    async value => {

      if (
        !isSuperAdmin
      ) {
        return;
      }


      setContext({

        collegeId:
          value,

        departmentId: "",

        branchId: "",

        session: "",

        schemeType: "",

        schemeValue: "",

        section: ""

      });


      setDepartments([]);

      setBranches([]);

      setSessionDocuments([]);

      setSubjects([]);

      setStudents([]);

      setStudentWiseList([]);

      setSchemeValues([]);

      setSelectedStudents([]);

      setSelectedSubjects([]);


      if (value) {

        await Promise.all([

          fetchDepartments(
            value
          ),

          fetchFacultyMappings(
            value
          ),

          fetchStudentMappings(
            value
          )

        ]);

      } else {

        setFacultySubjectMappings(
          []
        );

        setStudentMappings(
          []
        );

      }

    };


  /* =======================================================
     DEPARTMENT CHANGE
  ======================================================= */

  const handleDepartmentChange =
    async value => {

      if (
        !canAccessCollege(
          context.collegeId
        )
      ) {
        return;
      }


      const department =
        departments.find(
          item =>
            item.id ===
            value
        );


      setSchemeValues(

        Array.isArray(
          department?.schemeValues
        )
          ? department.schemeValues
          : []

      );


      setContext(
        previous => ({

          ...previous,

          departmentId:
            value,

          branchId: "",

          session: "",

          schemeType:
            department?.schemeType ||
            "",

          schemeValue: "",

          section: ""

        })
      );


      setBranches([]);

      setSessionDocuments([]);

      setSubjects([]);

      setStudents([]);

      setStudentWiseList([]);

      setSelectedStudents([]);

      setSelectedSubjects([]);


      if (value) {

        await fetchBranches(
          value
        );

      }

    };


  /* =======================================================
     BRANCH CHANGE
  ======================================================= */

  const handleBranchChange =
    async value => {

      setContext(
        previous => ({

          ...previous,

          branchId:
            value,

          session: "",

          schemeValue: "",

          section: ""

        })
      );


      setSessionDocuments([]);

      setSubjects([]);

      setStudents([]);

      setStudentWiseList([]);

      setSelectedStudents([]);

      setSelectedSubjects([]);


      if (value) {

        await fetchSessions(
          value
        );

      }

    };


  /* =======================================================
     CONTEXT MATCH
  ======================================================= */

  const contextMappingMatches = (
    mapping
  ) => {

    if (
      !canAccessCollege(
        mapping.collegeId
      )
    ) {

      return false;

    }


    return (

      mapping.collegeId ===
        context.collegeId &&

      mapping.departmentId ===
        context.departmentId &&

      mapping.branchId ===
        context.branchId &&

      sameValue(
        mapping.session,
        context.session
      ) &&

      (
        !mapping.schemeType ||

        !context.schemeType ||

        sameValue(
          mapping.schemeType,
          context.schemeType
        )
      ) &&

      sameValue(
        mapping.schemeValue,
        context.schemeValue
      )

    );

  };


  /* =======================================================
     FETCH SUBJECT MASTER
  ======================================================= */

  const fetchSubjects =
    async () => {

      if (
        !context.branchId
      ) {

        setSubjects([]);

        return [];

      }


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
              context.branchId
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
            subject =>

              (
                !subject.collegeId ||
                subject.collegeId ===
                  context.collegeId
              ) &&

              (
                !subject.departmentId ||
                subject.departmentId ===
                  context.departmentId
              ) &&

              (
                !subject.schemeType ||
                !context.schemeType ||
                sameValue(
                  subject.schemeType,
                  context.schemeType
                )
              ) &&

              (
                !subject.schemeValue ||
                sameValue(
                  subject.schemeValue,
                  context.schemeValue
                )
              )

          );


      setSubjects(list);

      return list;

    };


  /* =======================================================
     AVAILABLE SUBJECTS
  ======================================================= */

  const buildAvailableSubjects = (
    targetSection
  ) => {

    let matching =
      facultySubjectMappings.filter(
        mapping =>

          contextMappingMatches(
            mapping
          ) &&

          mapping.isActive !==
            false &&

          sectionMatches(
            mapping.section,
            targetSection
          )

      );


    if (
      targetSection &&
      !sameValue(
        targetSection,
        "All"
      )
    ) {

      matching =
        [...matching].sort(
          (a, b) => {

            const aExact =
              sameValue(
                a.section,
                targetSection
              )
                ? 1
                : 0;


            const bExact =
              sameValue(
                b.section,
                targetSection
              )
                ? 1
                : 0;


            return (
              bExact -
              aExact
            );

          }
        );

    }


    const mapped = [];


    matching.forEach(
      mapping => {

        const subjectList =
          Array.isArray(
            mapping.subjects
          )
            ? mapping.subjects
            : [];


        subjectList.forEach(
          subject => {

            mapped.push(

              convertMappedSubject(
                mapping,
                subject
              )

            );

          }
        );

      }
    );


    const uniqueMapped =
      makeSubjectsUnique(
        mapped
      );


    if (
      uniqueMapped.length
    ) {

      return uniqueMapped.sort(
        (a, b) =>
          String(
            a.subjectCode ||
            ""
          ).localeCompare(
            String(
              b.subjectCode ||
              ""
            )
          )
      );

    }


    return makeSubjectsUnique(

      subjects

        .filter(
          item =>
            sectionMatches(
              item.sections ||
              item.section,
              targetSection
            )
        )

        .map(
          convertRawSubject
        )

    );

  };


  const availableSubjects =
    useMemo(

      () =>
        buildAvailableSubjects(
          context.section
        ),

      [
        facultySubjectMappings,
        subjects,
        context
      ]

    );


  /* =======================================================
     FETCH STUDENTS
  ======================================================= */

  const fetchContextStudents =
    async () => {

      if (
        !context.collegeId ||
        !canAccessCollege(
          context.collegeId
        )
      ) {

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
              "collegeId",
              "==",
              context.collegeId
            )

          )

        );


      return snapshot.docs

        .map(
          document => {

            const data =
              document.data();


            const roleValues = [

              data.role,

              ...(
                Array.isArray(
                  data.roles
                )
                  ? data.roles
                  : []
              )

            ]
              .filter(Boolean)

              .map(
                role =>
                  typeof role ===
                  "string"

                    ? role

                    : (
                        role?.value ||
                        role?.role ||
                        ""
                      )
              );


            const isStudent =
              roleValues.some(
                role =>
                  normalizeRole(
                    role
                  ) ===
                  "student"
              );


            return {

              studentId:
                document.id,

              studentName:
                data.name ||
                data.fullName ||
                "Unnamed Student",

              email:
                data.email ||
                "",

              rollNumber:
                data.rollNumber ||
                data.rollNo ||
                "",

              registrationNumber:
                data.registrationNumber ||
                data.registrationNo ||
                data.regNo ||
                "",

              section:
                data.section ||
                "",

              status:
                data.status ||
                "",

              collegeId:
                data.collegeId ||
                "",

              departmentId:
                data.departmentId ||
                "",

              branchId:
                data.branchId ||
                "",

              session:
                data.session ||
                "",

              schemeValue:
                data.semesterOrYear ||
                data.schemeValue ||
                data.semester ||
                data.year ||
                "",

              isStudent

            };

          }
        )

        .filter(
          student =>

            student.isStudent &&

            (
              !student.status ||
              sameValue(
                student.status,
                "active"
              )
            ) &&

            student.collegeId ===
              context.collegeId &&

            student.departmentId ===
              context.departmentId &&

            student.branchId ===
              context.branchId &&

            sameValue(
              student.session,
              context.session
            ) &&

            sameValue(
              student.schemeValue,
              context.schemeValue
            ) &&

            (
              sameValue(
                context.section,
                "All"
              ) ||

              sameValue(
                student.section,
                context.section
              )
            )

        )

        .map(
          ({
            isStudent,
            ...student
          }) => student
        )

        .sort(
          (a, b) =>
            String(
              a.studentName
            ).localeCompare(
              String(
                b.studentName
              )
            )
        );

    };


  /* =======================================================
     VALIDATE CONTEXT
  ======================================================= */

  const validateContext = () => {

    if (
      !canAccessCollege(
        context.collegeId
      )
    ) {

      alert(
        "You cannot manage another college's subject mapping."
      );

      return false;

    }


    if (
      !context.collegeId
    ) {

      alert(
        "Please select College."
      );

      return false;

    }


    if (
      !context.departmentId
    ) {

      alert(
        "Please select Department."
      );

      return false;

    }


    if (
      !context.branchId
    ) {

      alert(
        "Please select Branch."
      );

      return false;

    }


    if (
      !context.session
    ) {

      alert(
        "Please select Session."
      );

      return false;

    }


    if (
      !context.schemeValue
    ) {

      alert(
        `Please select ${
          normalize(
            context.schemeType
          ) === "year"
            ? "Year"
            : "Semester"
        }.`
      );

      return false;

    }


    if (
      !context.section
    ) {

      alert(
        "Please select Section."
      );

      return false;

    }


    return true;

  };


  /* =======================================================
     LOAD STUDENTS + SUBJECTS
  ======================================================= */

  const loadAssignmentData =
    async () => {

      if (!canAdd) {

        alert(
          "You do not have Add permission."
        );

        return;

      }


      if (
        !validateContext()
      ) {
        return;
      }


      try {

        setLoadingStudents(
          true
        );


        const [
          studentList
        ] =
          await Promise.all([

            fetchContextStudents(),

            fetchSubjects(),

            fetchFacultyMappings(
              context.collegeId
            ),

            fetchStudentMappings(
              context.collegeId
            )

          ]);


        setStudents(
          studentList
        );


        setSelectedStudents(
          []
        );


        setSelectedSubjects(
          []
        );

      } catch (error) {

        console.error(
          error
        );


        alert(
          "Unable to load students and subjects."
        );

      } finally {

        setLoadingStudents(
          false
        );

      }

    };


  /* =======================================================
     STUDENT SEARCH
  ======================================================= */

  const filteredStudents =
    useMemo(
      () => {

        const search =
          normalize(
            studentSearch
          );


        if (!search) {

          return students;

        }


        return students.filter(
          student =>

            [
              student.studentName,
              student.email,
              student.rollNumber,
              student.registrationNumber,
              student.section
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)

        );

      },

      [
        students,
        studentSearch
      ]
    );


  /* =======================================================
     SUBJECT SEARCH
  ======================================================= */

  const filteredSubjects =
    useMemo(
      () => {

        const search =
          normalize(
            subjectSearch
          );


        if (!search) {

          return availableSubjects;

        }


        return availableSubjects.filter(
          subject =>

            [
              subject.subjectCode,
              subject.subjectName,
              subject.facultyCode,
              subject.facultyName
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)

        );

      },

      [
        availableSubjects,
        subjectSearch
      ]
    );


  /* =======================================================
     SELECT STUDENT
  ======================================================= */

  const toggleStudent = (
    student
  ) => {

    setSelectedStudents(
      previous => {

        const exists =
          previous.some(
            item =>
              item.studentId ===
              student.studentId
          );


        if (exists) {

          return previous.filter(
            item =>
              item.studentId !==
              student.studentId
          );

        }


        return [
          ...previous,
          student
        ];

      }
    );

  };


  const allVisibleStudentsSelected =
    filteredStudents.length >
      0 &&

    filteredStudents.every(
      student =>
        selectedStudents.some(
          selected =>
            selected.studentId ===
            student.studentId
        )
    );


  const selectAllStudents = (
    checked
  ) => {

    if (!checked) {

      const visibleIds =
        new Set(
          filteredStudents.map(
            item =>
              item.studentId
          )
        );


      setSelectedStudents(
        previous =>
          previous.filter(
            item =>
              !visibleIds.has(
                item.studentId
              )
          )
      );


      return;

    }


    setSelectedStudents(
      previous => {

        const map =
          new Map();


        previous.forEach(
          student =>
            map.set(
              student.studentId,
              student
            )
        );


        filteredStudents.forEach(
          student =>
            map.set(
              student.studentId,
              student
            )
        );


        return Array.from(
          map.values()
        );

      }
    );

  };


  /* =======================================================
     SELECT SUBJECT
  ======================================================= */

  const toggleSubject = (
    subject
  ) => {

    setSelectedSubjects(
      previous => {

        const exists =
          previous.some(
            item =>
              isSameSubject(
                item,
                subject
              )
          );


        if (exists) {

          return previous.filter(
            item =>
              !isSameSubject(
                item,
                subject
              )
          );

        }


        return [
          ...previous,
          subject
        ];

      }
    );

  };


  const allVisibleSubjectsSelected =
    filteredSubjects.length >
      0 &&

    filteredSubjects.every(
      subject =>
        selectedSubjects.some(
          selected =>
            isSameSubject(
              selected,
              subject
            )
        )
    );


  const selectAllSubjects = (
    checked
  ) => {

    if (!checked) {

      const keys =
        new Set(

          filteredSubjects.map(
            getSubjectKey
          )

        );


      setSelectedSubjects(
        previous =>
          previous.filter(
            item =>
              !keys.has(
                getSubjectKey(
                  item
                )
              )
          )
      );


      return;

    }


    setSelectedSubjects(
      previous =>
        makeSubjectsUnique([
          ...previous,
          ...filteredSubjects
        ])
    );

  };


  /* =======================================================
     EXISTING SUBJECT KEYS
  ======================================================= */

  const getExistingSubjectKeys = (
    mappings,
    studentId
  ) => {

    const result =
      new Set();


    mappings

      .filter(
        contextMappingMatches
      )

      .forEach(
        mapping => {

          const student =
            (
              mapping.students ||
              []
            ).find(
              item =>
                item.studentId ===
                studentId
            );


          if (!student) {
            return;
          }


          const nested =
            Array.isArray(
              student.subjects
            )
              ? student.subjects
              : [];


          const source =
            nested.length

              ? nested

              : (
                  Array.isArray(
                    mapping.subjects
                  )
                    ? mapping.subjects
                    : []
                );


          source.forEach(
            subject =>

              result.add(
                getSubjectKey(
                  subject
                )
              )

          );

        }
      );


    return result;

  };


  /* =======================================================
     ASSIGN SUBJECTS
  ======================================================= */

  const handleAssign =
    async () => {

      if (!canAdd) {

        alert(
          "You do not have Add permission."
        );

        return;

      }


      if (
        !validateContext()
      ) {
        return;
      }


      if (
        selectedStudents.length ===
        0
      ) {

        alert(
          "Select at least one student."
        );

        return;

      }


      if (
        selectedSubjects.length ===
        0
      ) {

        alert(
          "Select at least one subject."
        );

        return;

      }


      try {

        setSaving(true);


        const latestMappings =
          await fetchStudentMappings(
            context.collegeId
          );


        const uniqueSelected =
          makeSubjectsUnique(
            selectedSubjects
          );


        const studentRecords =
          [];


        selectedStudents.forEach(
          student => {

            const existingKeys =
              getExistingSubjectKeys(

                latestMappings,

                student.studentId

              );


            const newSubjects =
              uniqueSelected.filter(
                subject =>
                  !existingKeys.has(
                    getSubjectKey(
                      subject
                    )
                  )
              );


            if (
              newSubjects.length ===
              0
            ) {
              return;
            }


            studentRecords.push({

              studentId:
                student.studentId,

              studentName:
                student.studentName,

              name:
                student.studentName,

              email:
                student.email ||
                "",

              rollNumber:
                student.rollNumber ||
                "",

              section:
                student.section ||
                "",

              subjects:
                newSubjects

            });

          }
        );


        if (
          studentRecords.length ===
          0
        ) {

          alert(
            "All selected subjects are already assigned."
          );

          return;

        }


        await addDoc(

          collection(
            db,
            "student_subject_mapping"
          ),

          {

            collegeId:
              context.collegeId,

            departmentId:
              context.departmentId,

            branchId:
              context.branchId,

            session:
              context.session,

            schemeType:
              context.schemeType,

            schemeValue:
              context.schemeValue,

            section:
              context.section,

            students:
              studentRecords,

            subjects:
              makeSubjectsUnique(

                studentRecords.flatMap(
                  item =>
                    item.subjects
                )

              ),

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp()

          }

        );


        alert(
          "Subjects assigned successfully."
        );


        setSelectedStudents(
          []
        );


        setSelectedSubjects(
          []
        );


        await fetchStudentWiseView(
          false
        );

      } catch (error) {

        console.error(
          error
        );


        alert(
          error.message ||
          "Unable to assign subjects."
        );

      } finally {

        setSaving(false);

      }

    };


  /* =======================================================
     STUDENT-WISE VIEW
  ======================================================= */

  const fetchStudentWiseView =
    async (
      showAlert = true
    ) => {

      if (
        !validateContext()
      ) {
        return;
      }


      try {

        setLoadingAssigned(
          true
        );


        const [
          contextStudents,
          latestMappings
        ] =
          await Promise.all([

            fetchContextStudents(),

            fetchStudentMappings(
              context.collegeId
            )

          ]);


        const studentMap =
          new Map();


        contextStudents.forEach(
          student => {

            studentMap.set(

              student.studentId,

              {
                ...student,
                subjects: []
              }

            );

          }
        );


        latestMappings

          .filter(
            contextMappingMatches
          )

          .forEach(
            mapping => {

              const mappedStudents =
                Array.isArray(
                  mapping.students
                )
                  ? mapping.students
                  : [];


              mappedStudents.forEach(
                mappedStudent => {

                  const student =
                    studentMap.get(
                      mappedStudent.studentId
                    );


                  if (!student) {
                    return;
                  }


                  const nested =
                    Array.isArray(
                      mappedStudent.subjects
                    )
                      ? mappedStudent.subjects
                      : [];


                  const source =
                    nested.length

                      ? nested

                      : (
                          Array.isArray(
                            mapping.subjects
                          )
                            ? mapping.subjects
                            : []
                        );


                  student.subjects =
                    makeSubjectsUnique([

                      ...student.subjects,

                      ...source

                    ]);

                }
              );

            }
          );


        const result =
          Array.from(
            studentMap.values()
          )

            .map(
              student => ({

                ...student,

                subjects:
                  makeSubjectsUnique(
                    student.subjects
                  ).sort(
                    (a, b) =>
                      String(
                        a.subjectCode ||
                        ""
                      ).localeCompare(
                        String(
                          b.subjectCode ||
                          ""
                        )
                      )
                  )

              })
            )

            .sort(
              (a, b) =>
                String(
                  a.studentName
                ).localeCompare(
                  String(
                    b.studentName
                  )
                )
            );


        setStudentWiseList(
          result
        );


        setAssignedSectionFilter(
          "All"
        );

      } catch (error) {

        console.error(
          error
        );


        if (
          showAlert
        ) {

          alert(
            "Unable to load assigned subject list."
          );

        }

      } finally {

        setLoadingAssigned(
          false
        );

      }

    };


  /* =======================================================
     FILTER ASSIGNED
  ======================================================= */

  const assignedSections =
    useMemo(
      () =>

        uniqueArray(

          studentWiseList.map(
            item =>
              item.section
          )

        ).sort(),

      [
        studentWiseList
      ]
    );


  const filteredStudentWiseList =
    useMemo(
      () => {

        const search =
          normalize(
            assignedSearch
          );


        return studentWiseList.filter(
          student => {

            const sectionMatch =
              assignedSectionFilter ===
                "All" ||

              sameValue(
                student.section,
                assignedSectionFilter
              );


            if (!sectionMatch) {
              return false;
            }


            if (!search) {
              return true;
            }


            const subjectText =
              (
                student.subjects ||
                []
              )
                .map(
                  subject =>

                    [
                      subject.subjectCode,
                      subject.subjectName,
                      subject.facultyCode,
                      subject.facultyName
                    ].join(" ")

                )
                .join(" ");


            return [

              student.studentName,

              student.email,

              student.rollNumber,

              student.section,

              subjectText

            ]
              .join(" ")
              .toLowerCase()
              .includes(
                search
              );

          }
        );

      },

      [
        studentWiseList,
        assignedSearch,
        assignedSectionFilter
      ]
    );


  /* =======================================================
     MANAGE MODAL
  ======================================================= */

  const openManageModal = (
    student
  ) => {

    setManageStudent(
      student
    );


    setManageSearch("");


    setShowManageModal(
      true
    );

  };


  const manageFilteredSubjects =
    useMemo(
      () => {

        if (
          !manageStudent
        ) {

          return [];

        }


        const search =
          normalize(
            manageSearch
          );


        if (!search) {

          return (
            manageStudent.subjects ||
            []
          );

        }


        return (
          manageStudent.subjects ||
          []
        ).filter(
          subject =>

            [
              subject.subjectCode,
              subject.subjectName,
              subject.facultyCode,
              subject.facultyName
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)

        );

      },

      [
        manageStudent,
        manageSearch
      ]
    );


  /* =======================================================
     ASSIGN MORE
  ======================================================= */

  const openExtraAssign = (
    student
  ) => {

    if (!canEdit) {

      alert(
        "You do not have Edit permission."
      );

      return;

    }


    setActiveStudent(
      student
    );


    setExtraSelectedSubjects(
      []
    );


    setExtraSearch("");


    setShowManageModal(
      false
    );


    setShowExtraModal(
      true
    );

  };


  const extraAvailableSubjects =
    useMemo(
      () => {

        if (
          !activeStudent
        ) {
          return [];
        }


        return buildAvailableSubjects(

          activeStudent.section ||
          context.section

        );

      },

      [
        activeStudent,
        facultySubjectMappings,
        subjects,
        context
      ]
    );


  const filteredExtraSubjects =
    useMemo(
      () => {

        const search =
          normalize(
            extraSearch
          );


        if (!search) {

          return extraAvailableSubjects;

        }


        return extraAvailableSubjects.filter(
          subject =>

            [
              subject.subjectCode,
              subject.subjectName,
              subject.facultyCode,
              subject.facultyName
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)

        );

      },

      [
        extraAvailableSubjects,
        extraSearch
      ]
    );


  const alreadyAssigned = (
    subject
  ) =>

    Boolean(

      activeStudent?.subjects?.some(
        assigned =>
          isSameSubject(
            assigned,
            subject
          )
      )

    );


  const toggleExtraSubject = (
    subject
  ) => {

    if (
      alreadyAssigned(
        subject
      )
    ) {
      return;
    }


    setExtraSelectedSubjects(
      previous => {

        const exists =
          previous.some(
            item =>
              isSameSubject(
                item,
                subject
              )
          );


        if (exists) {

          return previous.filter(
            item =>
              !isSameSubject(
                item,
                subject
              )
          );

        }


        return [
          ...previous,
          subject
        ];

      }
    );

  };


  const saveExtraSubjects =
    async () => {

      if (!canEdit) {

        alert(
          "You do not have Edit permission."
        );

        return;

      }


      if (
        !activeStudent ||
        extraSelectedSubjects.length ===
          0
      ) {

        alert(
          "Please select subject(s)."
        );

        return;

      }


      try {

        setSavingExtra(
          true
        );


        const latestMappings =
          await fetchStudentMappings(
            context.collegeId
          );


        const existingKeys =
          getExistingSubjectKeys(

            latestMappings,

            activeStudent.studentId

          );


        const newSubjects =
          makeSubjectsUnique(
            extraSelectedSubjects
          ).filter(
            subject =>
              !existingKeys.has(
                getSubjectKey(
                  subject
                )
              )
          );


        if (
          !newSubjects.length
        ) {

          alert(
            "Selected subjects are already assigned."
          );

          return;

        }


        await addDoc(

          collection(
            db,
            "student_subject_mapping"
          ),

          {

            collegeId:
              context.collegeId,

            departmentId:
              context.departmentId,

            branchId:
              context.branchId,

            session:
              context.session,

            schemeType:
              context.schemeType,

            schemeValue:
              context.schemeValue,

            section:
              activeStudent.section ||
              context.section,

            students: [

              {

                studentId:
                  activeStudent.studentId,

                studentName:
                  activeStudent.studentName,

                name:
                  activeStudent.studentName,

                email:
                  activeStudent.email ||
                  "",

                rollNumber:
                  activeStudent.rollNumber ||
                  "",

                section:
                  activeStudent.section ||
                  "",

                subjects:
                  newSubjects

              }

            ],

            subjects:
              newSubjects,

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp()

          }

        );


        setShowExtraModal(
          false
        );


        setActiveStudent(
          null
        );


        setExtraSelectedSubjects(
          []
        );


        await fetchStudentWiseView(
          false
        );


        alert(
          "Additional subjects assigned successfully."
        );

      } catch (error) {

        console.error(
          error
        );


        alert(
          "Unable to assign additional subjects."
        );

      } finally {

        setSavingExtra(
          false
        );

      }

    };


  /* =======================================================
     REMOVE SUBJECT
  ======================================================= */

  const removeSubject =
    async (
      student,
      subject
    ) => {

      if (!canDelete) {

        alert(
          "You do not have Delete permission."
        );

        return;

      }


      if (
        !window.confirm(
          `Remove ${subject.subjectCode} - ${subject.subjectName} from ${student.studentName}?`
        )
      ) {

        return;

      }


      const subjectKey =
        getSubjectKey(
          subject
        );


      const loadingKey =
        `${student.studentId}_${subjectKey}`;


      try {

        setRemovingSubjectKey(
          loadingKey
        );


        const snapshot =
          await getDocs(

            query(

              collection(
                db,
                "student_subject_mapping"
              ),

              where(
                "collegeId",
                "==",
                context.collegeId
              )

            )

          );


        for (
          const mappingDocument of
          snapshot.docs
        ) {

          const mapping =
            mappingDocument.data();


          if (
            !contextMappingMatches(
              mapping
            )
          ) {
            continue;
          }


          const mappedStudents =
            Array.isArray(
              mapping.students
            )
              ? mapping.students
              : [];


          let changed =
            false;


          const updatedStudents =
            mappedStudents.map(
              mappedStudent => {

                if (
                  mappedStudent.studentId !==
                  student.studentId
                ) {

                  return mappedStudent;

                }


                const nestedSubjects =
                  Array.isArray(
                    mappedStudent.subjects
                  )
                    ? mappedStudent.subjects
                    : [];


                const source =
                  nestedSubjects.length

                    ? nestedSubjects

                    : (
                        Array.isArray(
                          mapping.subjects
                        )
                          ? mapping.subjects
                          : []
                      );


                const newSubjects =
                  source.filter(
                    item =>
                      getSubjectKey(
                        item
                      ) !==
                      subjectKey
                  );


                if (
                  newSubjects.length !==
                  source.length
                ) {

                  changed =
                    true;

                }


                return {

                  ...mappedStudent,

                  subjects:
                    newSubjects

                };

              }
            );


          if (!changed) {
            continue;
          }


          const rootSubjects =
            makeSubjectsUnique(

              updatedStudents.flatMap(
                item =>
                  Array.isArray(
                    item.subjects
                  )
                    ? item.subjects
                    : []
              )

            );


          await updateDoc(

            doc(
              db,
              "student_subject_mapping",
              mappingDocument.id
            ),

            {

              students:
                updatedStudents,

              subjects:
                rootSubjects,

              updatedAt:
                serverTimestamp()

            }

          );

        }


        if (
          manageStudent?.studentId ===
          student.studentId
        ) {

          setManageStudent(
            previous => ({

              ...previous,

              subjects:
                previous.subjects.filter(
                  item =>
                    getSubjectKey(
                      item
                    ) !==
                    subjectKey
                )

            })
          );

        }


        await fetchStudentWiseView(
          false
        );

      } catch (error) {

        console.error(
          error
        );


        alert(
          "Unable to remove subject."
        );

      } finally {

        setRemovingSubjectKey(
          ""
        );

      }

    };


  /* =======================================================
     EXPORT
  ======================================================= */

  const escapeHtml = (
    value
  ) =>

    String(value ?? "")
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
      );


  const exportExcel = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission."
      );

      return;

    }


    if (
      !filteredStudentWiseList.length
    ) {

      alert(
        "No records available."
      );

      return;

    }


    let html = `

      <table border="1">

        <thead>

          <tr>

            <th>Student Name</th>
            <th>Roll Number</th>
            <th>Email</th>
            <th>Section</th>
            <th>Subject Code</th>
            <th>Subject Name</th>
            <th>Faculty Code</th>
            <th>Faculty Name</th>

          </tr>

        </thead>

        <tbody>

    `;


    filteredStudentWiseList.forEach(
      student => {

        if (
          !student.subjects?.length
        ) {

          html += `

            <tr>

              <td>${escapeHtml(student.studentName)}</td>

              <td>${escapeHtml(student.rollNumber)}</td>

              <td>${escapeHtml(student.email)}</td>

              <td>${escapeHtml(student.section)}</td>

              <td></td>

              <td>Not Assigned</td>

              <td></td>

              <td></td>

            </tr>

          `;

          return;

        }


        student.subjects.forEach(
          subject => {

            html += `

              <tr>

                <td>${escapeHtml(student.studentName)}</td>

                <td>${escapeHtml(student.rollNumber)}</td>

                <td>${escapeHtml(student.email)}</td>

                <td>${escapeHtml(student.section)}</td>

                <td>${escapeHtml(subject.subjectCode)}</td>

                <td>${escapeHtml(subject.subjectName)}</td>

                <td>${escapeHtml(subject.facultyCode)}</td>

                <td>${escapeHtml(subject.facultyName)}</td>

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
      `Student_Subject_Mapping_${context.schemeValue}.xls`;


    link.click();


    URL.revokeObjectURL(
      url
    );

  };


  /* =======================================================
     CURRENT COLLEGE NAME
  ======================================================= */

  const currentCollegeName =
    isSuperAdmin

      ? "All Colleges"

      : (

          colleges.find(
            item =>
              item.id ===
              scopedCollegeId
          )?.name ||

          colleges.find(
            item =>
              item.id ===
              scopedCollegeId
          )?.collegeName ||

          currentERPUser?.collegeName ||

          "-"

        );


  const assignedStudentCount =
    studentWiseList.filter(
      student =>
        student.subjects?.length >
        0
    ).length;


  /* =======================================================
     LOADING
  ======================================================= */

  if (
    permissionLoading ||
    currentUserLoading
  ) {

    return (

      <div className="container-fluid">

        <div className="card">

          <div className="card-body text-center p-5">

            <div
              className="spinner-border text-primary"
              role="status"
            />


            <div className="mt-2">

              Loading permissions and college scope...

            </div>

          </div>

        </div>

      </div>

    );

  }


  /* =======================================================
     VIEW DENIED
  ======================================================= */

  if (!canView) {

    return (

      <div className="container-fluid">

        <div className="card">

          <div className="card-body">

            <div className="alert alert-danger">

              You do not have View permission for this page.

            </div>


            <div>

              Active Role:{" "}

              <strong>
                {activeRole || "-"}
              </strong>

            </div>


            <div>

              Page:{" "}

              <strong>
                {pagePath || "-"}
              </strong>

            </div>


            {permissionError && (

              <div className="alert alert-warning mt-3">

                {permissionError}

              </div>

            )}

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

          .ssm-page {
            font-size: 13px;
            color: #26364a;
          }

          .ssm-card {
            border: 1px solid #dfe7f0;
            box-shadow: 0 3px 12px rgba(36,56,87,.05);
          }

          .ssm-card-header {
            padding: 14px 17px;
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
          }

          .ssm-title {
            font-size: 15px;
            font-weight: 700;
          }

          .ssm-subtitle {
            font-size: 11px;
            color: #718096;
            margin-top: 3px;
          }

          .ssm-label {
            display: block;
            font-size: 11px;
            font-weight: 600;
            margin-bottom: 5px;
          }

          .ssm-control {
            min-height: 39px;
            font-size: 12px;
          }

          .ssm-toolbar {
            padding: 11px;
            border: 1px solid #e0e8f1;
            background: #f8fbff;
          }

          .soft-blue {
            background: #edf7ff;
            border: 1px solid #c9dfef;
            color: #39617d;
          }

          .soft-green {
            background: #edf9f1;
            border: 1px solid #bfdfca;
            color: #34734b;
          }

          .soft-orange {
            background: #fff7e8;
            border: 1px solid #ead4a9;
            color: #7c5c1e;
          }

          .soft-gray {
            background: #f3f6f9;
            border: 1px solid #d5dee7;
            color: #53667c;
          }

          .soft-red {
            background: #fff1f1;
            border: 1px solid #edcccc;
            color: #974545;
          }

          .selection-box {
            border: 1px solid #dfe7ef;
          }

          .selection-header {
            padding: 9px 11px;
            border-bottom: 1px solid #dfe7ef;
            background: #f7fafc;
          }

          .selection-scroll {
            max-height: 390px;
            overflow-y: auto;
          }

          .selection-row {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 9px 11px;
            border-bottom: 1px solid #eef2f6;
          }

          .selection-row.selected {
            background: #eef8f2;
          }

          .student-title {
            font-weight: 700;
          }

          .student-small {
            font-size: 10px;
            color: #738398;
          }

          .subject-code {
            display: inline-block;
            background: #fff7e7;
            border: 1px solid #ead4a4;
            padding: 2px 6px;
            font-size: 10px;
            font-weight: 600;
          }

          .faculty-code {
            display: inline-block;
            margin-left: 4px;
            background: #eef7fd;
            border: 1px solid #cfe2f1;
            padding: 2px 6px;
            font-size: 9px;
          }

          .summary-card {
            background: #fff;
            border: 1px solid #dfe7ef;
            padding: 12px;
          }

          .summary-number {
            font-size: 20px;
            font-weight: 700;
          }

          .summary-label {
            font-size: 10px;
            color: #718096;
          }

          .assigned-table {
            min-width: 1100px;
          }

          .student-avatar {
            width: 34px;
            height: 34px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #edf5fb;
            font-weight: 700;
          }

          .subject-chip {
            display: inline-block;
            padding: 4px 7px;
            margin: 2px;
            border: 1px solid #d9e5ee;
            background: #f7fafc;
            font-size: 10px;
          }

          .subject-modal-overlay {
            position: fixed;
            inset: 0;
            z-index: 999999;
            background: rgba(21,35,53,.58);
            display: flex;
            justify-content: center;
            align-items: center;
            padding: 12px;
            overflow: hidden;
          }

          .subject-modal {
            width: 920px;
            max-width: 100%;
            height: calc(100dvh - 24px);
            background: #fff;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            box-shadow: 0 20px 50px rgba(24,39,59,.25);
          }

          .subject-modal-header {
            flex: 0 0 auto;
            padding: 14px;
            background: #f7faff;
            border-bottom: 1px solid #dfe7ef;
          }

          .subject-modal-body {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 14px;
            -webkit-overflow-scrolling: touch;
          }

          .subject-modal-footer {
            flex: 0 0 auto;
            position: sticky;
            bottom: 0;
            z-index: 5;
            background: #fff;
            border-top: 1px solid #dfe7ef;
            padding: 12px;
            padding-bottom:
              max(
                12px,
                env(safe-area-inset-bottom)
              );
          }

          .modal-close-x {
            border: none;
            background: transparent;
            font-size: 26px;
            font-weight: 700;
            line-height: 1;
          }

          .manage-row {
            display: grid;
            grid-template-columns:
              100px
              minmax(200px,1fr)
              minmax(180px,1fr)
              90px;
            gap: 10px;
            padding: 10px;
            border-bottom: 1px solid #e6edf3;
          }

          .extra-row {
            display: flex;
            gap: 10px;
            align-items: center;
            padding: 10px;
            border-bottom: 1px solid #e6edf3;
          }

          @media(max-width:767px) {

            .subject-modal-overlay {
              padding: 7px;
            }

            .subject-modal {
              width: 100%;
              height: calc(100dvh - 14px);
            }

            .subject-modal-footer .btn {
              width: 100%;
              margin:
                4px 0 !important;
            }

            .subject-modal-footer .d-flex {
              flex-direction: column;
              align-items: stretch !important;
            }

            .manage-row {
              grid-template-columns:
                1fr;
            }

            .selection-scroll {
              max-height: 320px;
            }

            .ssm-toolbar .d-flex {
              flex-wrap: wrap;
            }

          }

        `}
      </style>


      <div className="container-fluid ssm-page">

        {/* PAGE HEADER */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Subject Hub

            </li>

            <li className="breadcrumb-item active">

              Student Subject Mapping

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          {!isSuperAdmin &&
            scopedCollegeId && (

              <div className="alert alert-info">

                Showing student subject mappings only for{" "}

                <strong>

                  {currentCollegeName}

                </strong>

                .

              </div>

            )}


          {scopeError && (

            <div className="alert alert-danger">

              {scopeError}

            </div>

          )}


          {pageLoading && (

            <div className="alert alert-light">

              Loading page data...

            </div>

          )}


          {/* FILTER CARD */}

          <div className="card ssm-card mb-3">

            <div className="ssm-card-header">

              <div className="d-flex justify-content-between flex-wrap">

                <div>

                  <div className="ssm-title">

                    Student Subject Allocation

                  </div>

                  <div className="ssm-subtitle">

                    Assign faculty-mapped subjects to students.

                  </div>

                </div>


                <span className="badge badge-primary">

                  Role: {activeRole}

                </span>

              </div>

            </div>


            <div className="card-body">

              <div className="row">

                {/* COLLEGE */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="ssm-label">

                    College

                  </label>


                  {isSuperAdmin ? (

                    <select

                      className="form-control ssm-control"

                      value={
                        context.collegeId
                      }

                      onChange={
                        event =>
                          handleCollegeChange(
                            event.target.value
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
                              college.name ||
                              college.collegeName
                            }

                          </option>

                        )
                      )}

                    </select>

                  ) : (

                    <input

                      className="form-control"

                      value={
                        currentCollegeName
                      }

                      readOnly

                    />

                  )}

                </div>


                {/* DEPARTMENT */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="ssm-label">

                    Department

                  </label>


                  <select

                    className="form-control ssm-control"

                    value={
                      context.departmentId
                    }

                    disabled={
                      !context.collegeId
                    }

                    onChange={
                      event =>
                        handleDepartmentChange(
                          event.target.value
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
                            department.name ||
                            department.departmentName
                          }

                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* BRANCH */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="ssm-label">

                    Branch

                  </label>


                  <select

                    className="form-control ssm-control"

                    value={
                      context.branchId
                    }

                    disabled={
                      !context.departmentId
                    }

                    onChange={
                      event =>
                        handleBranchChange(
                          event.target.value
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
                            branch.name ||
                            branch.branchName
                          }

                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* SESSION */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="ssm-label">

                    Session

                  </label>


                  <select

                    className="form-control ssm-control"

                    value={
                      context.session
                    }

                    disabled={
                      !context.branchId
                    }

                    onChange={
                      event => {

                        setContext(
                          previous => ({

                            ...previous,

                            session:
                              event.target.value,

                            section: ""

                          })
                        );

                        setStudents([]);

                        setStudentWiseList([]);

                      }
                    }

                  >

                    <option value="">

                      Select Session

                    </option>


                    {sessions.map(
                      item => (

                        <option
                          key={item}
                          value={item}
                        >

                          {item}

                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* SEMESTER / YEAR */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="ssm-label">

                    {
                      normalize(
                        context.schemeType
                      ) === "year"
                        ? "Year"
                        : "Semester"
                    }

                  </label>


                  <select

                    className="form-control ssm-control"

                    value={
                      context.schemeValue
                    }

                    disabled={
                      !context.departmentId
                    }

                    onChange={
                      event => {

                        setContext(
                          previous => ({

                            ...previous,

                            schemeValue:
                              event.target.value,

                            section: ""

                          })
                        );

                        setStudents([]);

                        setSubjects([]);

                        setStudentWiseList([]);

                      }
                    }

                  >

                    <option value="">

                      Select{" "}

                      {
                        normalize(
                          context.schemeType
                        ) === "year"
                          ? "Year"
                          : "Semester"
                      }

                    </option>


                    {schemeValues.map(
                      item => (

                        <option
                          key={item}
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

                  <label className="ssm-label">

                    Section

                  </label>


                  <select

                    className="form-control ssm-control"

                    value={
                      context.section
                    }

                    disabled={
                      !context.session ||
                      !context.schemeValue
                    }

                    onChange={
                      event => {

                        setContext(
                          previous => ({

                            ...previous,

                            section:
                              event.target.value

                          })
                        );

                        setStudents([]);

                        setStudentWiseList([]);

                        setSelectedStudents([]);

                        setSelectedSubjects([]);

                      }
                    }

                  >

                    <option value="">

                      Select Section

                    </option>


                    <option value="All">

                      All Sections

                    </option>


                    {sections.map(
                      item => (

                        <option
                          key={item}
                          value={item}
                        >

                          {item}

                        </option>

                      )
                    )}

                  </select>

                </div>

              </div>


              <div className="ssm-toolbar">

                <div className="row align-items-center">

                  <div className="col-lg-6 mb-2 mb-lg-0">

                    <small>

                      Duplicate check:{" "}

                      <strong>

                        Faculty Code + Subject Code + Subject Name

                      </strong>

                    </small>

                  </div>


                  <div className="col-lg-6">

                    <div className="d-flex">

                      {canAdd && (

                        <button

                          type="button"

                          className="btn soft-blue flex-fill mr-2"

                          disabled={
                            loadingStudents
                          }

                          onClick={
                            loadAssignmentData
                          }

                        >

                          {loadingStudents
                            ? "Loading..."
                            : "Load Students & Subjects"
                          }

                        </button>

                      )}


                      <button

                        type="button"

                        className="btn soft-green flex-fill"

                        disabled={
                          loadingAssigned
                        }

                        onClick={() =>
                          fetchStudentWiseView()
                        }

                      >

                        {loadingAssigned
                          ? "Loading..."
                          : "Show Assigned List"
                        }

                      </button>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          </div>


          {/* SUMMARY */}

          {studentWiseList.length >
            0 && (

            <div className="row mb-2">

              <div className="col-md-4 mb-2">

                <div className="summary-card">

                  <div className="summary-label">

                    Total Students

                  </div>

                  <div className="summary-number">

                    {studentWiseList.length}

                  </div>

                </div>

              </div>


              <div className="col-md-4 mb-2">

                <div className="summary-card">

                  <div className="summary-label">

                    Students with Subject

                  </div>

                  <div className="summary-number">

                    {assignedStudentCount}

                  </div>

                </div>

              </div>


              <div className="col-md-4 mb-2">

                <div className="summary-card">

                  <div className="summary-label">

                    Available Subjects

                  </div>

                  <div className="summary-number">

                    {availableSubjects.length}

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* ADD / ASSIGN SECTION */}

          {canAdd &&
            (
              students.length >
              0 ||

              availableSubjects.length >
              0
            ) && (

            <div className="row">

              {/* STUDENTS */}

              <div className="col-xl-5 col-lg-5 mb-3">

                <div className="card ssm-card h-100">

                  <div className="ssm-card-header">

                    <div className="ssm-title">

                      Student Selection

                    </div>

                    <div className="ssm-subtitle">

                      {selectedStudents.length} selected

                    </div>

                  </div>


                  <div className="card-body">

                    <input

                      className="form-control mb-3"

                      placeholder="Search student, roll number, email..."

                      value={
                        studentSearch
                      }

                      onChange={
                        event =>
                          setStudentSearch(
                            event.target.value
                          )
                      }

                    />


                    <div className="selection-box">

                      <div className="selection-header">

                        <label className="mb-0">

                          <input

                            type="checkbox"

                            checked={
                              allVisibleStudentsSelected
                            }

                            onChange={
                              event =>
                                selectAllStudents(
                                  event.target.checked
                                )
                            }

                          />

                          {" "}

                          <strong>

                            Select All Visible

                          </strong>

                        </label>

                      </div>


                      <div className="selection-scroll">

                        {filteredStudents.map(
                          student => {

                            const selected =
                              selectedStudents.some(
                                item =>
                                  item.studentId ===
                                  student.studentId
                              );


                            return (

                              <div

                                key={
                                  student.studentId
                                }

                                className={
                                  `selection-row ${
                                    selected
                                      ? "selected"
                                      : ""
                                  }`
                                }

                              >

                                <input

                                  type="checkbox"

                                  checked={
                                    selected
                                  }

                                  onChange={() =>
                                    toggleStudent(
                                      student
                                    )
                                  }

                                />


                                <div>

                                  <div className="student-title">

                                    {student.studentName}

                                  </div>

                                  <div className="student-small">

                                    Roll:{" "}

                                    {
                                      student.rollNumber ||
                                      "-"
                                    }

                                    {" | Section: "}

                                    {
                                      student.section ||
                                      "-"
                                    }

                                  </div>

                                </div>

                              </div>

                            );

                          }
                        )}

                      </div>

                    </div>

                  </div>

                </div>

              </div>


              {/* SUBJECTS */}

              <div className="col-xl-7 col-lg-7 mb-3">

                <div className="card ssm-card h-100">

                  <div className="ssm-card-header">

                    <div className="ssm-title">

                      Subject Selection

                    </div>

                    <div className="ssm-subtitle">

                      {selectedSubjects.length} selected

                    </div>

                  </div>


                  <div className="card-body">

                    <input

                      className="form-control mb-3"

                      placeholder="Search subject or faculty..."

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


                    <div className="selection-box">

                      <div className="selection-header">

                        <label className="mb-0">

                          <input

                            type="checkbox"

                            checked={
                              allVisibleSubjectsSelected
                            }

                            onChange={
                              event =>
                                selectAllSubjects(
                                  event.target.checked
                                )
                            }

                          />

                          {" "}

                          <strong>

                            Select All Visible

                          </strong>

                        </label>

                      </div>


                      <div className="selection-scroll">

                        {filteredSubjects.map(
                          subject => {

                            const selected =
                              selectedSubjects.some(
                                item =>
                                  isSameSubject(
                                    item,
                                    subject
                                  )
                              );


                            return (

                              <div

                                key={
                                  getSubjectKey(
                                    subject
                                  )
                                }

                                className={
                                  `selection-row ${
                                    selected
                                      ? "selected"
                                      : ""
                                  }`
                                }

                              >

                                <input

                                  type="checkbox"

                                  checked={
                                    selected
                                  }

                                  onChange={() =>
                                    toggleSubject(
                                      subject
                                    )
                                  }

                                />


                                <div>

                                  <span className="subject-code">

                                    {subject.subjectCode}

                                  </span>

                                  {" "}

                                  <strong>

                                    {subject.subjectName}

                                  </strong>


                                  <div className="student-small mt-1">

                                    Faculty:{" "}

                                    {subject.facultyName}


                                    {subject.facultyCode && (

                                      <span className="faculty-code">

                                        {subject.facultyCode}

                                      </span>

                                    )}

                                  </div>

                                </div>

                              </div>

                            );

                          }
                        )}

                      </div>

                    </div>


                    <div className="text-right mt-3">

                      <button

                        type="button"

                        className="btn soft-green"

                        disabled={

                          saving ||

                          selectedStudents.length ===
                            0 ||

                          selectedSubjects.length ===
                            0

                        }

                        onClick={
                          handleAssign
                        }

                      >

                        {saving
                          ? "Assigning..."
                          : `Assign ${selectedSubjects.length} Subject(s) to ${selectedStudents.length} Student(s)`
                        }

                      </button>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* ASSIGNED LIST */}

          <div className="card ssm-card mb-3">

            <div className="ssm-card-header">

              <div className="d-flex justify-content-between flex-wrap">

                <div>

                  <div className="ssm-title">

                    Student-wise Subject Mapping

                  </div>

                  <div className="ssm-subtitle">

                    View and manage assigned subjects.

                  </div>

                </div>


                {canExport && (

                  <button

                    className="btn btn-sm soft-green"

                    disabled={
                      !filteredStudentWiseList.length
                    }

                    onClick={
                      exportExcel
                    }

                  >

                    Export Excel

                  </button>

                )}

              </div>

            </div>


            <div className="card-body">

              <div className="ssm-toolbar mb-3">

                <div className="row">

                  <div className="col-lg-7 mb-2">

                    <label className="ssm-label">

                      Search

                    </label>

                    <input

                      className="form-control"

                      placeholder="Search student, subject or faculty..."

                      value={
                        assignedSearch
                      }

                      onChange={
                        event =>
                          setAssignedSearch(
                            event.target.value
                          )
                      }

                    />

                  </div>


                  <div className="col-lg-3 mb-2">

                    <label className="ssm-label">

                      Section

                    </label>

                    <select

                      className="form-control"

                      value={
                        assignedSectionFilter
                      }

                      onChange={
                        event =>
                          setAssignedSectionFilter(
                            event.target.value
                          )
                      }

                    >

                      <option value="All">

                        All Sections

                      </option>


                      {assignedSections.map(
                        item => (

                          <option
                            key={item}
                            value={item}
                          >

                            {item}

                          </option>

                        )
                      )}

                    </select>

                  </div>


                  <div className="col-lg-2 mb-2">

                    <label className="ssm-label">

                      Refresh

                    </label>

                    <button

                      className="btn soft-blue w-100"

                      onClick={() =>
                        fetchStudentWiseView()
                      }

                    >

                      Refresh

                    </button>

                  </div>

                </div>

              </div>


              <div className="table-responsive">

                <table className="table table-bordered assigned-table">

                  <thead>

                    <tr>

                      <th>#</th>

                      <th>Student</th>

                      <th>Roll No.</th>

                      <th>Section</th>

                      <th>Subjects</th>

                      <th>Actions</th>

                    </tr>

                  </thead>


                  <tbody>

                    {loadingAssigned ? (

                      <tr>

                        <td
                          colSpan="6"
                          className="text-center"
                        >

                          Loading...

                        </td>

                      </tr>

                    ) :

                    !filteredStudentWiseList.length ? (

                      <tr>

                        <td
                          colSpan="6"
                          className="text-center"
                        >

                          No student subject mapping found.

                        </td>

                      </tr>

                    ) : (

                      filteredStudentWiseList.map(
                        (
                          student,
                          index
                        ) => {

                          const initials =
                            String(
                              student.studentName ||
                              "S"
                            )
                              .split(" ")
                              .map(
                                word =>
                                  word[0]
                              )
                              .join("")
                              .slice(
                                0,
                                2
                              )
                              .toUpperCase();


                          const preview =
                            (
                              student.subjects ||
                              []
                            ).slice(
                              0,
                              3
                            );


                          return (

                            <tr
                              key={
                                student.studentId
                              }
                            >

                              <td>

                                {index + 1}

                              </td>


                              <td>

                                <div className="d-flex align-items-center">

                                  <div className="student-avatar mr-2">

                                    {initials}

                                  </div>

                                  <div>

                                    <strong>

                                      {student.studentName}

                                    </strong>

                                    <div className="student-small">

                                      {
                                        student.email ||
                                        "No Email"
                                      }

                                    </div>

                                  </div>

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
                                  student.section ||
                                  "-"
                                }

                              </td>


                              <td>

                                {student.subjects?.length ? (

                                  <>

                                    <div className="mb-1">

                                      <strong>

                                        {student.subjects.length}

                                      </strong>{" "}

                                      subject(s)

                                    </div>


                                    {preview.map(
                                      subject => (

                                        <span

                                          className="subject-chip"

                                          key={
                                            getSubjectKey(
                                              subject
                                            )
                                          }

                                        >

                                          <strong>

                                            {subject.subjectCode}

                                          </strong>

                                          {" - "}

                                          {subject.subjectName}

                                        </span>

                                      )
                                    )}


                                    {student.subjects.length >
                                      3 && (

                                      <button

                                        type="button"

                                        className="btn btn-link btn-sm"

                                        onClick={() =>
                                          openManageModal(
                                            student
                                          )
                                        }

                                      >

                                        +{
                                          student.subjects.length -
                                          3
                                        } more

                                      </button>

                                    )}

                                  </>

                                ) : (

                                  <span className="text-muted">

                                    No Subject Assigned

                                  </span>

                                )}

                              </td>


                              <td>

                                <div className="d-flex flex-wrap">

                                  {student.subjects?.length >
                                    0 && (

                                    <button

                                      className="btn btn-sm soft-blue mr-1 mb-1"

                                      onClick={() =>
                                        openManageModal(
                                          student
                                        )
                                      }

                                    >

                                      Manage

                                    </button>

                                  )}


                                  {canEdit && (

                                    <button

                                      className="btn btn-sm soft-orange mb-1"

                                      onClick={() =>
                                        openExtraAssign(
                                          student
                                        )
                                      }

                                    >

                                      + Assign More

                                    </button>

                                  )}

                                </div>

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


      {/* =====================================================
          MANAGE SUBJECT MODAL
      ===================================================== */}

      {showManageModal &&
        manageStudent && (

        <div className="subject-modal-overlay">

          <div className="subject-modal">

            {/* HEADER */}

            <div className="subject-modal-header">

              <div className="d-flex justify-content-between align-items-center">

                <div>

                  <div className="ssm-title">

                    Manage Subjects

                  </div>

                  <div className="ssm-subtitle">

                    {manageStudent.studentName}

                    {" | Roll: "}

                    {
                      manageStudent.rollNumber ||
                      "-"
                    }

                    {" | Section: "}

                    {
                      manageStudent.section ||
                      "-"
                    }

                  </div>

                </div>


                <button

                  type="button"

                  className="modal-close-x"

                  onClick={() =>
                    setShowManageModal(
                      false
                    )
                  }

                >

                  ×

                </button>

              </div>

            </div>


            {/* BODY */}

            <div className="subject-modal-body">

              <input

                className="form-control mb-3"

                placeholder="Search assigned subject..."

                value={
                  manageSearch
                }

                onChange={
                  event =>
                    setManageSearch(
                      event.target.value
                    )
                }

              />


              <div className="border">

                <div className="manage-row font-weight-bold bg-light">

                  <div>Code</div>

                  <div>Subject</div>

                  <div>Faculty</div>

                  <div>Remove</div>

                </div>


                {!manageFilteredSubjects.length ? (

                  <div className="p-4 text-center">

                    No subject found.

                  </div>

                ) : (

                  manageFilteredSubjects.map(
                    subject => {

                      const removeKey =
                        `${manageStudent.studentId}_${getSubjectKey(subject)}`;


                      return (

                        <div

                          className="manage-row"

                          key={
                            getSubjectKey(
                              subject
                            )
                          }

                        >

                          <div>

                            <span className="subject-code">

                              {
                                subject.subjectCode ||
                                "-"
                              }

                            </span>

                          </div>


                          <div>

                            <strong>

                              {subject.subjectName}

                            </strong>

                            <div className="student-small">

                              {
                                subject.type ||
                                ""
                              }

                              {
                                subject.credits
                                  ? ` | Credit: ${subject.credits}`
                                  : ""
                              }

                            </div>

                          </div>


                          <div>

                            {
                              subject.facultyName ||
                              "Faculty Not Mapped"
                            }

                            {subject.facultyCode && (

                              <div className="student-small">

                                Code:{" "}

                                {subject.facultyCode}

                              </div>

                            )}

                          </div>


                          <div>

                            {canDelete ? (

                              <button

                                type="button"

                                className="btn btn-sm soft-red"

                                disabled={
                                  removingSubjectKey ===
                                  removeKey
                                }

                                onClick={() =>
                                  removeSubject(

                                    manageStudent,

                                    subject

                                  )
                                }

                              >

                                {removingSubjectKey ===
                                  removeKey
                                    ? "..."
                                    : "Remove"
                                }

                              </button>

                            ) : (

                              "-"

                            )}

                          </div>

                        </div>

                      );

                    }
                  )

                )}

              </div>

            </div>


            {/* FOOTER ALWAYS VISIBLE */}

            <div className="subject-modal-footer">

              <div className="d-flex justify-content-end">

                {canEdit && (

                  <button

                    type="button"

                    className="btn soft-orange mr-2"

                    onClick={() =>
                      openExtraAssign(
                        manageStudent
                      )
                    }

                  >

                    + Assign More Subjects

                  </button>

                )}


                <button

                  type="button"

                  className="btn soft-gray"

                  onClick={() =>
                    setShowManageModal(
                      false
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


      {/* =====================================================
          ASSIGN MORE MODAL
      ===================================================== */}

      {showExtraModal &&
        activeStudent && (

        <div className="subject-modal-overlay">

          <div className="subject-modal">

            {/* HEADER */}

            <div className="subject-modal-header">

              <div className="d-flex justify-content-between align-items-center">

                <div>

                  <div className="ssm-title">

                    Assign More Subjects

                  </div>

                  <div className="ssm-subtitle">

                    {activeStudent.studentName}

                    {" | Section: "}

                    {
                      activeStudent.section ||
                      "-"
                    }

                  </div>

                </div>


                <button

                  type="button"

                  className="modal-close-x"

                  onClick={() =>
                    setShowExtraModal(
                      false
                    )
                  }

                >

                  ×

                </button>

              </div>

            </div>


            {/* BODY */}

            <div className="subject-modal-body">

              <input

                className="form-control mb-3"

                placeholder="Search subject or faculty..."

                value={
                  extraSearch
                }

                onChange={
                  event =>
                    setExtraSearch(
                      event.target.value
                    )
                }

              />


              <div className="border">

                {!filteredExtraSubjects.length ? (

                  <div className="p-4 text-center">

                    No subject found.

                  </div>

                ) : (

                  filteredExtraSubjects.map(
                    subject => {

                      const assigned =
                        alreadyAssigned(
                          subject
                        );


                      const selected =
                        extraSelectedSubjects.some(
                          item =>
                            isSameSubject(
                              item,
                              subject
                            )
                        );


                      return (

                        <div

                          className="extra-row"

                          key={
                            getSubjectKey(
                              subject
                            )
                          }

                        >

                          <input

                            type="checkbox"

                            disabled={
                              assigned
                            }

                            checked={
                              assigned ||
                              selected
                            }

                            onChange={() =>
                              toggleExtraSubject(
                                subject
                              )
                            }

                          />


                          <div style={{
                            flex: 1
                          }}>

                            <span className="subject-code">

                              {subject.subjectCode}

                            </span>

                            {" "}

                            <strong>

                              {subject.subjectName}

                            </strong>


                            <div className="student-small">

                              Faculty:{" "}

                              {subject.facultyName}

                              {
                                subject.facultyCode
                                  ? ` | ${subject.facultyCode}`
                                  : ""
                              }

                            </div>

                          </div>


                          {assigned && (

                            <span className="badge badge-success">

                              Already Assigned

                            </span>

                          )}

                        </div>

                      );

                    }
                  )

                )}

              </div>

            </div>


            {/* FOOTER ALWAYS VISIBLE */}

            <div className="subject-modal-footer">

              <div className="d-flex justify-content-between align-items-center">

                <span>

                  {extraSelectedSubjects.length} subject(s) selected

                </span>


                <div>

                  <button

                    type="button"

                    className="btn soft-gray mr-2"

                    disabled={
                      savingExtra
                    }

                    onClick={() =>
                      setShowExtraModal(
                        false
                      )
                    }

                  >

                    Cancel

                  </button>


                  <button

                    type="button"

                    className="btn soft-green"

                    disabled={
                      savingExtra ||
                      !extraSelectedSubjects.length
                    }

                    onClick={
                      saveExtraSubjects
                    }

                  >

                    {savingExtra
                      ? "Assigning..."
                      : `Assign Selected (${extraSelectedSubjects.length})`
                    }

                  </button>

                </div>

              </div>

            </div>

          </div>

        </div>

      )}

    </>

  );

};


export default AdminSubjectMappingStud;
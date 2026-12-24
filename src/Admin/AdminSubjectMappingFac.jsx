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
  deleteDoc,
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


const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


const AdminSubjectMappingFac = () => {

  /* =========================================================
     PAGE PERMISSIONS

     IMPORTANT:
     Permission context follows the role currently selected
     in the ERP top navbar.
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canDelete,
    canExport
  } = usePagePermissions();

  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";


  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */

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

  const [
    pageLoading,
    setPageLoading
  ] = useState(false);


  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    (
      typeof currentERPUser?.college === "string"
        ? currentERPUser.college
        : ""
    ) ||
    currentERPUser?.collegeCode ||
    currentERPUser?.collegeName ||
    "";


  const canAccessCollege =
    targetCollegeId => {

      if (isSuperAdmin) {
        return true;
      }

      return Boolean(
        scopedCollegeId &&
        targetCollegeId === scopedCollegeId
      );

    };


  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [sessionDocuments, setSessionDocuments] = useState([]);

  const [sections, setSections] = useState([]);

  const [subjects, setSubjects] = useState([]);

  const [facultyList, setFacultyList] = useState([]);


  /* =========================================================
     ACADEMIC FILTERS
  ========================================================= */

  const [collegeId, setCollegeId] = useState("");

  const [departmentId, setDepartmentId] = useState("");

  const [branchId, setBranchId] = useState("");

  const [schemeType, setSchemeType] = useState("");

  const [schemeValues, setSchemeValues] = useState([]);

  const [selectedScheme, setSelectedScheme] = useState("");

  const [selectedSession, setSelectedSession] = useState("");

  const [selectedSection, setSelectedSection] = useState("");


  /* =========================================================
     FACULTY FILTER
  ========================================================= */

  const [facultySearch, setFacultySearch] = useState("");

  const [allocationFilter, setAllocationFilter] =
    useState("ALL");

  const [facultySort, setFacultySort] =
    useState("NAME_ASC");


  /* =========================================================
     SUBJECT ALLOCATION
  ========================================================= */

  const [
    facultySubjectSelections,
    setFacultySubjectSelections
  ] = useState({});


  const [
    dirtyFacultyMap,
    setDirtyFacultyMap
  ] = useState({});


  /* =========================================================
     SUBJECT SELECTION POPUP
  ========================================================= */

  const [
    subjectModalFaculty,
    setSubjectModalFaculty
  ] = useState(null);

  const [
    subjectModalSearch,
    setSubjectModalSearch
  ] = useState("");

  const [
    subjectModalSelection,
    setSubjectModalSelection
  ] = useState([]);


  /* =========================================================
     EXISTING MAPPINGS
  ========================================================= */

  const [
    existingMappings,
    setExistingMappings
  ] = useState([]);

  const [
    mappingSearch,
    setMappingSearch
  ] = useState("");


  /* =========================================================
     LOADING
  ========================================================= */

  const [
    loadingFaculty,
    setLoadingFaculty
  ] = useState(false);

  const [
    loadingSubjects,
    setLoadingSubjects
  ] = useState(false);

  const [
    loadingSessions,
    setLoadingSessions
  ] = useState(false);

  const [
    savingFacultyId,
    setSavingFacultyId
  ] = useState("");

  const [
    savingAll,
    setSavingAll
  ] = useState(false);


  /* =========================================================
     HELPERS
  ========================================================= */

  const normalize = value =>
    String(value || "")
      .trim()
      .toLowerCase();


  const sameValue = (a, b) =>
    normalize(a) === normalize(b);


  const uniqueArray = array =>
    [
      ...new Set(
        (array || [])
          .filter(Boolean)
      )
    ];


  const getSessionValue = data => {

    return (
      data?.session ||
      data?.sessionName ||
      data?.name ||
      data?.value ||
      ""
    );

  };


  const subjectUniqueKey = subject => {

    return `${normalize(
      subject?.subjectCode
    )}|${normalize(
      subject?.subjectName
    )}`;

  };


  /* =========================================================
     CONTEXT
  ========================================================= */

  const contextReady =

    collegeId &&
    departmentId &&
    branchId &&
    selectedScheme &&
    selectedSession &&
    selectedSection;


  const contextKey = [

    collegeId,
    departmentId,
    branchId,
    schemeType,
    selectedScheme,
    selectedSession,
    selectedSection

  ].join("|");


  /* =========================================================
     CURRENT ERP USER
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


            /* users/{uid} */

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


            /* Fallback by email */

            if (
              !userData &&
              firebaseUser.email
            ) {

              const userSnapshot =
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
                !userSnapshot.empty
              ) {

                userData = {
                  id:
                    userSnapshot.docs[0].id,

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
              "Unable to determine the logged-in user's ERP profile."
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
     INITIAL / ROLE BASED LOAD
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading
    ) {

      return;

    }


    if (!canView) {

      setColleges([]);
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSessionDocuments([]);
      setSections([]);
      setSubjects([]);
      setFacultyList([]);
      setExistingMappings([]);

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
      setSessionDocuments([]);
      setSections([]);
      setSubjects([]);
      setFacultyList([]);
      setExistingMappings([]);

      return;

    }


    initializePage();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId
  ]);


  const initializePage = async () => {

    try {

      setPageLoading(true);
      setScopeError("");

      closeSubjectModal();

      setDepartmentId("");
      setBranchId("");
      setSchemeType("");
      setSchemeValues([]);
      setSelectedScheme("");
      setSelectedSession("");
      setSelectedSection("");
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSessionDocuments([]);
      setSections([]);
      setSubjects([]);
      setFacultyList([]);
      setFacultySubjectSelections({});
      setDirtyFacultyMap({});


      const collegeList =
        await fetchColleges();


      if (isSuperAdmin) {

        setCollegeId("");

        await fetchMappings();

      } else {

        const resolvedCollegeId =
          collegeList[0]?.id ||
          "";


        if (!resolvedCollegeId) {

          setCollegeId("");
          setExistingMappings([]);

          return;

        }


        setCollegeId(
          resolvedCollegeId
        );

        await Promise.all([

          loadDepartments(
            resolvedCollegeId
          ),

          fetchMappings(
            resolvedCollegeId
          )

        ]);

      }

    } catch (error) {

      console.error(
        "Initial Load Error:",
        error
      );

      setScopeError(
        error.message ||
        "Unable to load faculty subject mapping."
      );

    } finally {

      setPageLoading(false);

    }

  };


  /* =========================================================
     COLLEGES
  ========================================================= */

  const fetchColleges = async () => {

    try {

      /* ================= SUPER ADMIN ================= */

      if (isSuperAdmin) {

        const snap =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );


        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));


        list.sort(
          (a, b) =>
            String(
              a.name ||
              a.collegeName ||
              ""
            ).localeCompare(
              String(
                b.name ||
                b.collegeName ||
                ""
              )
            )
        );


        setScopedCollegeId("");
        setColleges(list);

        return list;

      }


      /* ================= COLLEGE SCOPED USER ================= */

      if (!currentUserCollegeId) {

        setScopedCollegeId("");
        setColleges([]);

        return [];

      }


      const directSnapshot =
        await getDoc(
          doc(
            db,
            "colleges",
            currentUserCollegeId
          )
        );


      if (
        directSnapshot.exists()
      ) {

        const college = {
          id:
            directSnapshot.id,

          ...directSnapshot.data()
        };


        setScopedCollegeId(
          college.id
        );

        setColleges([
          college
        ]);


        return [
          college
        ];

      }


      const lookupCandidates = [
        ["collegeId", currentUserCollegeId],
        ["code", currentUserCollegeId],
        ["name", currentERPUser?.collegeName || currentUserCollegeId],
        ["collegeName", currentERPUser?.collegeName || currentUserCollegeId]
      ];


      for (
        const [
          field,
          value
        ] of lookupCandidates
      ) {

        if (!value) {
          continue;
        }


        const snap =
          await getDocs(
            query(
              collection(
                db,
                "colleges"
              ),
              where(
                field,
                "==",
                value
              )
            )
          );


        if (!snap.empty) {

          const college = {
            id:
              snap.docs[0].id,

            ...snap.docs[0].data()
          };


          setScopedCollegeId(
            college.id
          );

          setColleges([
            college
          ]);


          return [
            college
          ];

        }

      }


      setScopedCollegeId("");
      setColleges([]);

      setScopeError(
        "The college assigned to your ERP profile could not be matched with the Colleges master."
      );


      return [];

    } catch (error) {

      console.error(
        "College Error:",
        error
      );


      setScopedCollegeId("");
      setColleges([]);

      return [];

    }

  };


  /* =========================================================
     DEPARTMENTS
  ========================================================= */

  const loadDepartments =
    async targetCollegeId => {

      if (!targetCollegeId) {

        setDepartments([]);

        return [];

      }


      if (
        !isSuperAdmin &&
        scopedCollegeId &&
        targetCollegeId !==
          scopedCollegeId
      ) {

        setDepartments([]);

        return [];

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
            targetCollegeId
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

        return list;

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
     BRANCHES
  ========================================================= */

  const loadBranches =
    async targetDepartmentId => {

      if (!targetDepartmentId) {

        setBranches([]);

        return [];

      }


      if (!isSuperAdmin) {

        const targetDepartment =
          departments.find(
            item =>
              item.id ===
              targetDepartmentId
          );


        if (
          !targetDepartment ||
          targetDepartment.collegeId !==
            scopedCollegeId
        ) {

          setBranches([]);

          return [];

        }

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
            targetDepartmentId
          )

        );


        const snap =
          await getDocs(q);


        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));


        setBranches(list);

        return list;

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
     LOAD SESSIONS
  ========================================================= */

  const loadSessions = async (
    targetBranchId = branchId,
    targetSchemeType = schemeType,
    targetSchemeValue = selectedScheme
  ) => {

    if (!targetBranchId) {

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);

      return [];

    }


    try {

      setLoadingSessions(true);


      let docs = [];


      try {

        const q = query(

          collection(
            db,
            "sessions"
          ),

          where(
            "branchId",
            "==",
            targetBranchId
          )

        );


        const snap =
          await getDocs(q);


        docs =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

      } catch (error) {

        console.error(
          "Session Query:",
          error
        );

      }


      /* fallback */

      if (
        docs.length ===
        0
      ) {

        const allSnap =
          await getDocs(
            collection(
              db,
              "sessions"
            )
          );


        docs =
          allSnap.docs

            .map(d => ({
              id: d.id,
              ...d.data()
            }))

            .filter(item =>

              sameValue(
                item.branchId,
                targetBranchId
              ) ||

              sameValue(
                item.branchID,
                targetBranchId
              )

            );

      }


      const compatibleDocs =
        docs.filter(item => {

          const typeMatch =

            !item.schemeType ||

            !targetSchemeType ||

            sameValue(
              item.schemeType,
              targetSchemeType
            );


          const valueMatch =

            !item.schemeValue ||

            !targetSchemeValue ||

            sameValue(
              item.schemeValue,
              targetSchemeValue
            );


          return (
            typeMatch &&
            valueMatch
          );

        });


      if (
        compatibleDocs.length >
        0
      ) {

        docs =
          compatibleDocs;

      }


      setSessionDocuments(
        docs
      );


      const sessionList =
        uniqueArray(

          docs.map(
            item =>
              getSessionValue(
                item
              )
          )

        );


      setSessions(
        sessionList
      );


      return docs;

    } catch (error) {

      console.error(
        "Session Error:",
        error
      );


      setSessions([]);

      setSessionDocuments([]);

      return [];

    } finally {

      setLoadingSessions(false);

    }

  };


  /* =========================================================
     SECTIONS
  ========================================================= */

  const loadSections = async (
    targetSession,
    docs = sessionDocuments,
    targetBranchId = branchId,
    targetSchemeType = schemeType,
    targetSchemeValue = selectedScheme
  ) => {

    if (
      !targetBranchId ||
      !targetSession
    ) {

      setSections([]);

      return [];

    }


    try {

      let sourceDocs =
        docs || [];


      if (
        sourceDocs.length ===
        0
      ) {

        sourceDocs =
          await loadSessions(

            targetBranchId,

            targetSchemeType,

            targetSchemeValue

          );

      }


      let matchingDocs =
        sourceDocs.filter(
          item =>
            sameValue(
              getSessionValue(
                item
              ),
              targetSession
            )
        );


      const exactScheme =
        matchingDocs.filter(
          item => {

            const typeMatch =

              !item.schemeType ||

              !targetSchemeType ||

              sameValue(
                item.schemeType,
                targetSchemeType
              );


            const valueMatch =

              !item.schemeValue ||

              !targetSchemeValue ||

              sameValue(
                item.schemeValue,
                targetSchemeValue
              );


            return (
              typeMatch &&
              valueMatch
            );

          }
        );


      if (
        exactScheme.length >
        0
      ) {

        matchingDocs =
          exactScheme;

      }


      const sectionList =
        uniqueArray(

          matchingDocs.flatMap(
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


      setSections(
        sectionList
      );


      return sectionList;

    } catch (error) {

      console.error(
        "Section Error:",
        error
      );


      setSections([]);

      return [];

    }

  };


  /* =========================================================
     FACULTY
  ========================================================= */

  const fetchFacultyData = async (
    targetCollegeId = collegeId,
    targetDepartmentId = departmentId,
    targetBranchId = branchId
  ) => {

    if (
      !targetCollegeId ||
      !targetDepartmentId ||
      !targetBranchId
    ) {

      setFacultyList([]);

      return [];

    }


    if (
      !canAccessCollege(
        targetCollegeId
      )
    ) {

      setFacultyList([]);

      return [];

    }


    try {

      setLoadingFaculty(true);


      const q = query(

        collection(
          db,
          "users"
        ),

        where(
          "collegeId",
          "==",
          targetCollegeId
        ),

        where(
          "departmentId",
          "==",
          targetDepartmentId
        ),

        where(
          "branchId",
          "==",
          targetBranchId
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

            const roleList = [];


            if (
              Array.isArray(
                user.roles
              )
            ) {

              roleList.push(

                ...user.roles.map(
                  role =>
                    normalize(role)
                )

              );

            } else {

              roleList.push(
                normalize(
                  user.roles
                )
              );

            }


            roleList.push(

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


            const isFaculty =

              roleList.includes(
                "faculty"
              ) ||

              roleList.includes(
                "teacher"
              );


            const active =

              !user.status ||

              normalize(
                user.status
              ) ===
                "active";


            return (
              isFaculty &&
              active
            );

          })

          .map(user => ({

            id:
              user.id,

            name:
              user.name ||
              user.fullName ||
              user.facultyName ||
              "Unnamed Faculty",

            email:
              user.email ||
              "",

            mobile:
              user.mobile ||
              user.phone ||
              "",

            facultyCode:
              user.facultyCode ||
              user.employeeCode ||
              user.employeeId ||
              "NA",

            designation:
              user.designation ||
              "Faculty"

          }))

          .sort(
            (a, b) =>
              String(
                a.name
              ).localeCompare(
                String(
                  b.name
                )
              )
          );


      setFacultyList(list);

      return list;

    } catch (error) {

      console.error(
        "Faculty Error:",
        error
      );


      setFacultyList([]);

      return [];

    } finally {

      setLoadingFaculty(false);

    }

  };


  /* =========================================================
     SUBJECTS
  ========================================================= */

  const fetchSubjectData = async (
    targetCollegeId = collegeId,
    targetDepartmentId = departmentId,
    targetBranchId = branchId,
    targetSchemeType = schemeType,
    targetSchemeValue = selectedScheme
  ) => {

    if (
      !targetCollegeId ||
      !targetDepartmentId ||
      !targetBranchId ||
      !targetSchemeValue
    ) {

      setSubjects([]);

      return [];

    }


    if (
      !canAccessCollege(
        targetCollegeId
      )
    ) {

      setSubjects([]);

      return [];

    }


    try {

      setLoadingSubjects(true);


      const q = query(

        collection(
          db,
          "subjects"
        ),

        where(
          "branchId",
          "==",
          targetBranchId
        )

      );


      const snap =
        await getDocs(q);


      const rawSubjects =
        snap.docs

          .map(d => ({
            id: d.id,
            ...d.data()
          }))

          .filter(subject => {

            const collegeMatch =

              !subject.collegeId ||

              subject.collegeId ===
                targetCollegeId;


            const departmentMatch =

              !subject.departmentId ||

              subject.departmentId ===
                targetDepartmentId;


            const branchMatch =

              subject.branchId ===
              targetBranchId;


            const typeMatch =

              !subject.schemeType ||

              !targetSchemeType ||

              sameValue(
                subject.schemeType,
                targetSchemeType
              );


            const valueMatch =

              sameValue(
                subject.schemeValue,
                targetSchemeValue
              );


            const statusMatch =

              !subject.status ||

              normalize(
                subject.status
              ) ===
                "active";


            return (

              collegeMatch &&

              departmentMatch &&

              branchMatch &&

              typeMatch &&

              valueMatch &&

              statusMatch

            );

          });


      /* remove duplicate subject code + name */

      const uniqueMap =
        new Map();


      rawSubjects.forEach(
        subject => {

          const key =
            subjectUniqueKey(
              subject
            );


          if (
            !uniqueMap.has(
              key
            )
          ) {

            uniqueMap.set(
              key,
              subject
            );

          }

        }
      );


      const list =
        Array.from(
          uniqueMap.values()
        )

          .sort(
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


      setSubjects(list);

      return list;

    } catch (error) {

      console.error(
        "Subject Error:",
        error
      );


      setSubjects([]);

      return [];

    } finally {

      setLoadingSubjects(false);

    }

  };


  /* =========================================================
     MAPPINGS
  ========================================================= */

  const fetchMappings =
    async (
      targetScopeCollegeId =
        scopedCollegeId
    ) => {

    if (!canView) {

      setExistingMappings([]);

      return [];

    }


    try {

      let snap;


      if (isSuperAdmin) {

        snap =
          await getDocs(
            collection(
              db,
              "faculty_subject_mapping"
            )
          );

      } else {

        if (!targetScopeCollegeId) {

          setExistingMappings([]);

          return [];

        }


        snap =
          await getDocs(
            query(
              collection(
                db,
                "faculty_subject_mapping"
              ),
              where(
                "collegeId",
                "==",
                targetScopeCollegeId
              )
            )
          );

      }


      const list =
        snap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));


      setExistingMappings(list);

      return list;

    } catch (error) {

      console.error(
        "Mapping Error:",
        error
      );


      setExistingMappings([]);

      return [];

    }

  };


  /* =========================================================
     CURRENT CONTEXT MAPPINGS
  ========================================================= */

  const currentContextMappings =
    useMemo(() => {

      if (!contextReady) {

        return [];

      }


      return existingMappings.filter(
        row =>

          row.collegeId ===
            collegeId &&

          row.departmentId ===
            departmentId &&

          row.branchId ===
            branchId &&

          sameValue(
            row.schemeType,
            schemeType
          ) &&

          sameValue(
            row.schemeValue,
            selectedScheme
          ) &&

          sameValue(
            row.session,
            selectedSession
          ) &&

          sameValue(
            row.section,
            selectedSection
          )

      );

    }, [

      existingMappings,

      collegeId,

      departmentId,

      branchId,

      schemeType,

      selectedScheme,

      selectedSession,

      selectedSection,

      contextReady

    ]);


  /* =========================================================
     FACULTY IDENTITY MATCH

     IMPORTANT:
     Older mapping records may contain an old / different
     users document id while the faculty code or email is still
     the same. In that case the mapping must still belong to the
     same faculty.

     Matching priority:
     1. Firestore facultyId
     2. Faculty / employee code
     3. Email
     4. Name + mobile (safe fallback)
  ========================================================= */

  const hasUsableIdentityValue = value => {

    const normalized =
      normalize(value);

    return Boolean(
      normalized &&
      ![
        "na",
        "n/a",
        "-",
        "none",
        "null",
        "undefined"
      ].includes(normalized)
    );

  };


  const normalizeMobile = value =>
    String(value || "")
      .replace(/\D/g, "");


  const facultyIdentityMatches = (
    mapping,
    faculty
  ) => {

    if (
      !mapping ||
      !faculty
    ) {

      return false;

    }


    /* 1. Exact Firestore user id */

    if (
      mapping.facultyId &&
      faculty.id &&
      String(mapping.facultyId) ===
        String(faculty.id)
    ) {

      return true;

    }


    /* 2. Stable faculty / employee code */

    if (
      hasUsableIdentityValue(
        mapping.facultyCode
      ) &&
      hasUsableIdentityValue(
        faculty.facultyCode
      ) &&
      sameValue(
        mapping.facultyCode,
        faculty.facultyCode
      )
    ) {

      return true;

    }


    /* 3. Email */

    if (
      hasUsableIdentityValue(
        mapping.facultyEmail
      ) &&
      hasUsableIdentityValue(
        faculty.email
      ) &&
      sameValue(
        mapping.facultyEmail,
        faculty.email
      )
    ) {

      return true;

    }


    /* 4. Name + mobile fallback */

    const mappingMobile =
      normalizeMobile(
        mapping.facultyMobile ||
        mapping.mobile
      );

    const facultyMobile =
      normalizeMobile(
        faculty.mobile
      );


    if (
      hasUsableIdentityValue(
        mapping.facultyName
      ) &&
      hasUsableIdentityValue(
        faculty.name
      ) &&
      sameValue(
        mapping.facultyName,
        faculty.name
      ) &&
      mappingMobile &&
      facultyMobile &&
      mappingMobile ===
        facultyMobile
    ) {

      return true;

    }


    return false;

  };


  const getFacultyMappings =
    facultyOrId => {

      const faculty =
        typeof facultyOrId === "object" &&
        facultyOrId !== null
          ? facultyOrId
          : facultyList.find(
              item =>
                item.id ===
                facultyOrId
            );


      /*
       * If only an id is available and the faculty row cannot
       * be resolved, preserve the old exact-id behaviour.
       */

      if (!faculty) {

        return currentContextMappings.filter(
          row =>
            row.facultyId ===
            facultyOrId
        );

      }


      return currentContextMappings.filter(
        row =>
          facultyIdentityMatches(
            row,
            faculty
          )
      );

    };


  const getFacultyMapping =
    facultyOrId => {

      return (
        getFacultyMappings(
          facultyOrId
        )[0] ||
        null
      );

    };


  /* =========================================================
     LOAD SAVED SUBJECTS INTO FACULTY TABLE
  ========================================================= */

  useEffect(() => {

    if (
      !contextReady ||
      facultyList.length ===
      0
    ) {

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});

      return;

    }


    const next = {};


    facultyList.forEach(
      faculty => {

        const facultyMappings =
          getFacultyMappings(
            faculty
          );


        if (
          facultyMappings.length ===
          0
        ) {

          next[
            faculty.id
          ] = [];

          return;

        }


        const unique =
          new Map();


        /*
         * Merge subjects from every matching mapping record.
         * This also handles old duplicate/stale mappings where
         * facultyId changed but facultyCode/email is the same.
         */

        facultyMappings
          .flatMap(
            mapping =>
              Array.isArray(
                mapping.subjects
              )
                ? mapping.subjects
                : []
          )
          .forEach(
            savedSubject => {

            const key =
              subjectUniqueKey(
                savedSubject
              );


            if (
              unique.has(
                key
              )
            ) {

              return;

            }


            const currentSubject =
              subjects.find(
                subject =>
                  subjectUniqueKey(
                    subject
                  ) ===
                  key
              );


            unique.set(
              key,
              {
                subjectId:
                  currentSubject?.id ||
                  savedSubject.subjectId ||
                  "",

                subjectCode:
                  savedSubject.subjectCode ||
                  currentSubject?.subjectCode ||
                  "",

                subjectName:
                  savedSubject.subjectName ||
                  currentSubject?.subjectName ||
                  "",

                credits:
                  savedSubject.credits ??
                  currentSubject?.credits ??
                  "",

                type:
                  savedSubject.type ||
                  currentSubject?.type ||
                  ""
              }
            );

          }
        );


        next[
          faculty.id
        ] =
          Array.from(
            unique.values()
          );

      }
    );


    setFacultySubjectSelections(
      next
    );


    setDirtyFacultyMap({});


  }, [

    contextKey,

    facultyList,

    subjects,

    existingMappings

  ]);


  /* =========================================================
     PERMISSION CHANGE WHILE SUBJECT MODAL IS OPEN
  ========================================================= */

  useEffect(() => {

    if (!subjectModalFaculty) {

      return;

    }


    const existing =
      getFacultyMapping(
        subjectModalFaculty.id
      );


    if (
      (
        existing &&
        !canEdit
      ) ||
      (
        !existing &&
        !canAdd
      )
    ) {

      closeSubjectModal();

    }

  }, [
    activeRole,
    canAdd,
    canEdit,
    subjectModalFaculty,
    existingMappings
  ]);


  /* =========================================================
     FILTER CHANGES
  ========================================================= */

  const handleCollegeChange =
    async value => {

      if (!isSuperAdmin) {

        return;

      }


      setCollegeId(value);

      setDepartmentId("");

      setBranchId("");

      setSelectedScheme("");

      setSelectedSession("");

      setSelectedSection("");

      setDepartments([]);

      setBranches([]);

      setSchemeType("");

      setSchemeValues([]);

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);

      setSubjects([]);

      setFacultyList([]);

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});


      if (value) {

        await loadDepartments(
          value
        );

      }

    };


  const handleDepartmentChange =
    async value => {

      if (
        value &&
        !departments.some(
          item =>
            item.id === value
        )
      ) {

        alert(
          "Invalid department selected."
        );

        return;

      }


      setDepartmentId(value);

      setBranchId("");

      setSelectedScheme("");

      setSelectedSession("");

      setSelectedSection("");

      setBranches([]);

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);

      setSubjects([]);

      setFacultyList([]);

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});


      const department =
        departments.find(
          item =>
            item.id ===
            value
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


      if (value) {

        await loadBranches(
          value
        );

      }

    };


  const handleBranchChange =
    async value => {

      if (
        value &&
        !branches.some(
          item =>
            item.id === value
        )
      ) {

        alert(
          "Invalid branch selected."
        );

        return;

      }


      setBranchId(value);

      setSelectedScheme("");

      setSelectedSession("");

      setSelectedSection("");

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);

      setSubjects([]);

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});


      if (!value) {

        setFacultyList([]);

        return;

      }


      await Promise.all([

        loadSessions(
          value,
          schemeType,
          ""
        ),

        fetchFacultyData(
          collegeId,
          departmentId,
          value
        )

      ]);

    };


  const handleSchemeChange =
    async value => {

      setSelectedScheme(value);

      setSelectedSession("");

      setSelectedSection("");

      setSections([]);

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});


      if (
        !branchId ||
        !value
      ) {

        setSubjects([]);

        return;

      }


      await Promise.all([

        loadSessions(
          branchId,
          schemeType,
          value
        ),

        fetchSubjectData(
          collegeId,
          departmentId,
          branchId,
          schemeType,
          value
        ),

        fetchFacultyData(
          collegeId,
          departmentId,
          branchId
        )

      ]);

    };


  const handleSessionChange =
    async value => {

      setSelectedSession(value);

      setSelectedSection("");

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});


      await loadSections(
        value
      );

    };


  const handleSectionChange =
    value => {

      setSelectedSection(value);

      setDirtyFacultyMap({});

    };


  /* =========================================================
     FACULTY SUBJECTS
  ========================================================= */

  const getFacultySubjects =
    facultyId => {

      return (
        facultySubjectSelections[
          facultyId
        ] ||
        []
      );

    };


  const markFacultyDirty =
    facultyId => {

      setDirtyFacultyMap(
        prev => ({
          ...prev,
          [facultyId]:
            true
        })
      );

    };


  /* =========================================================
     OPEN SUBJECT POPUP
  ========================================================= */

  const openSubjectModal =
    faculty => {

      if (!contextReady) {

        alert(
          "Please select College, Department, Branch, Semester/Year, Session and Section first."
        );

        return;

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        alert(
          "You cannot manage faculty subject mappings for another college."
        );

        return;

      }


      const existing =
        getFacultyMapping(
          faculty.id
        );


      if (
        existing &&
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !existing &&
        !canAdd
      ) {

        alert(
          "You do not have Add permission for this page."
        );

        return;

      }


      setSubjectModalFaculty(
        faculty
      );


      setSubjectModalSearch("");


      setSubjectModalSelection(

        getFacultySubjects(
          faculty.id
        ).map(
          item => ({
            ...item
          })
        )

      );

    };


  /* =========================================================
     CLOSE SUBJECT POPUP
  ========================================================= */

  const closeSubjectModal = () => {

    setSubjectModalFaculty(
      null
    );

    setSubjectModalSearch("");

    setSubjectModalSelection([]);

  };


  /* =========================================================
     FILTER POPUP SUBJECTS
  ========================================================= */

  const subjectModalVisibleSubjects =
    useMemo(() => {

      const text =
        normalize(
          subjectModalSearch
        );


      if (!text) {

        return subjects;

      }


      return subjects.filter(
        subject =>

          [

            subject.subjectCode,

            subject.subjectName,

            subject.credits,

            subject.type

          ]

            .join(" ")

            .toLowerCase()

            .includes(
              text
            )

      );

    }, [

      subjects,

      subjectModalSearch

    ]);


  /* =========================================================
     POPUP SUBJECT SELECTED?
  ========================================================= */

  const isModalSubjectSelected =
    subject => {

      const key =
        subjectUniqueKey(
          subject
        );


      return subjectModalSelection.some(
        item =>
          subjectUniqueKey(
            item
          ) ===
          key
      );

    };


  /* =========================================================
     TOGGLE POPUP SUBJECT
  ========================================================= */

  const toggleModalSubject =
    subject => {

      const key =
        subjectUniqueKey(
          subject
        );


      setSubjectModalSelection(
        prev => {

          const exists =
            prev.some(
              item =>
                subjectUniqueKey(
                  item
                ) ===
                key
            );


          if (exists) {

            return prev.filter(
              item =>
                subjectUniqueKey(
                  item
                ) !==
                key
            );

          }


          return [

            ...prev,

            {
              subjectId:
                subject.id,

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
                ""
            }

          ];

        }
      );

    };


  /* =========================================================
     SELECT ALL VISIBLE IN POPUP
  ========================================================= */

  const selectAllModalSubjects =
    () => {

      setSubjectModalSelection(
        prev => {

          const map =
            new Map();


          prev.forEach(
            subject =>
              map.set(
                subjectUniqueKey(
                  subject
                ),
                subject
              )
          );


          subjectModalVisibleSubjects.forEach(
            subject => {

              const key =
                subjectUniqueKey(
                  subject
                );


              if (
                !map.has(
                  key
                )
              ) {

                map.set(
                  key,
                  {
                    subjectId:
                      subject.id,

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
                      ""
                  }
                );

              }

            }
          );


          return Array.from(
            map.values()
          );

        }
      );

    };


  /* =========================================================
     CLEAR POPUP SELECTION
  ========================================================= */

  const clearModalSubjects = () => {

    setSubjectModalSelection([]);

  };


  /* =========================================================
     APPLY POPUP SELECTION
  ========================================================= */

  const applySubjectModal =
    () => {

      if (!subjectModalFaculty) {

        return;

      }


      const existing =
        getFacultyMapping(
          subjectModalFaculty.id
        );


      if (
        existing &&
        subjectModalSelection.length === 0 &&
        !canDelete
      ) {

        alert(
          "Clearing all subjects removes the mapping and requires Delete permission."
        );

        return;

      }


      if (
        existing &&
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !existing &&
        !canAdd
      ) {

        alert(
          "You do not have Add permission for this page."
        );

        return;

      }


      setFacultySubjectSelections(
        prev => ({

          ...prev,

          [subjectModalFaculty.id]:
            subjectModalSelection

        })
      );


      markFacultyDirty(
        subjectModalFaculty.id
      );


      closeSubjectModal();

    };


  /* =========================================================
     PAYLOAD
  ========================================================= */

  const buildMappingPayload = (
    faculty,
    selected
  ) => {

    const college =
      colleges.find(
        item =>
          item.id ===
          collegeId
      );


    const department =
      departments.find(
        item =>
          item.id ===
          departmentId
      );


    const branch =
      branches.find(
        item =>
          item.id ===
          branchId
      );


    return {

      collegeId,

      collegeName:
        college?.name ||
        "",


      departmentId,

      departmentName:
        department?.name ||
        "",


      branchId,

      branchName:
        branch?.name ||
        "",


      schemeType,

      schemeValue:
        selectedScheme,


      session:
        selectedSession,

      section:
        selectedSection,


      facultyId:
        faculty.id,

      facultyName:
        faculty.name,

      facultyEmail:
        faculty.email ||
        "",

      facultyCode:
        faculty.facultyCode ||
        "",

      designation:
        faculty.designation ||
        "",


      subjects:
        selected.map(
          subject => ({

            subjectId:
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
              ""

          })
        ),


      isActive:
        true,

      updatedAt:
        serverTimestamp()

    };

  };


  /* =========================================================
     SAVE FACULTY
  ========================================================= */

  const saveFacultyAllocation =
    async faculty => {

      if (!contextReady) {

        alert(
          "Please complete all academic filters."
        );

        return;

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        alert(
          "You cannot manage faculty subject mappings for another college."
        );

        return;

      }


      const selected =
        getFacultySubjects(
          faculty.id
        );


      const existing =
        getFacultyMapping(
          faculty.id
        );


      /*
       * Removing an existing mapping is a Delete action.
       */

      if (
        selected.length ===
          0 &&
        existing
      ) {

        if (!canDelete) {

          alert(
            "You do not have Delete permission for this page."
          );

          return;

        }


        if (
          !window.confirm(
            `No subjects selected for ${faculty.name}. Remove existing mapping?`
          )
        ) {

          return;

        }


        try {

          setSavingFacultyId(
            faculty.id
          );


          await deleteDoc(

            doc(
              db,
              "faculty_subject_mapping",
              existing.id
            )

          );


          await fetchMappings();


          setDirtyFacultyMap(
            prev => ({
              ...prev,
              [faculty.id]:
                false
            })
          );


          alert(
            "Mapping removed successfully."
          );

        } catch (error) {

          console.error(error);

          alert(
            "Unable to remove mapping."
          );

        } finally {

          setSavingFacultyId("");

        }


        return;

      }


      if (
        selected.length ===
        0
      ) {

        alert(
          `Please select at least one subject for ${faculty.name}.`
        );

        return;

      }


      /*
       * Existing mapping = Edit.
       * New mapping      = Add.
       */

      if (
        existing &&
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !existing &&
        !canAdd
      ) {

        alert(
          "You do not have Add permission for this page."
        );

        return;

      }


      try {

        setSavingFacultyId(
          faculty.id
        );


        const payload =
          buildMappingPayload(
            faculty,
            selected
          );


        if (existing) {

          if (
            !canAccessCollege(
              existing.collegeId
            )
          ) {

            throw new Error(
              "You cannot update a mapping from another college."
            );

          }


          await updateDoc(

            doc(
              db,
              "faculty_subject_mapping",
              existing.id
            ),

            payload

          );

        } else {

          await addDoc(

            collection(
              db,
              "faculty_subject_mapping"
            ),

            {
              ...payload,

              createdAt:
                serverTimestamp()
            }

          );

        }


        await fetchMappings();


        setDirtyFacultyMap(
          prev => ({
            ...prev,
            [faculty.id]:
              false
          })
        );


        alert(
          `Subjects saved for ${faculty.name} ✅`
        );

      } catch (error) {

        console.error(
          "Faculty Save Error:",
          error
        );


        alert(
          error.message ||
          "Unable to save allocation."
        );

      } finally {

        setSavingFacultyId("");

      }

    };


  /* =========================================================
     SAVE ALL
  ========================================================= */

  const saveAllChanges =
    async () => {

      if (!contextReady) {

        alert(
          "Please complete all academic filters."
        );

        return;

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        alert(
          "You cannot manage faculty subject mappings for another college."
        );

        return;

      }


      const changedFaculty =
        facultyList.filter(
          faculty =>
            dirtyFacultyMap[
              faculty.id
            ]
        );


      if (
        changedFaculty.length ===
        0
      ) {

        alert(
          "No unsaved changes."
        );

        return;

      }


      const actionRequirements =
        changedFaculty.reduce(
          (requirements, faculty) => {

            const selected =
              getFacultySubjects(
                faculty.id
              );


            const existing =
              getFacultyMapping(
                faculty.id
              );


            if (
              existing &&
              selected.length === 0
            ) {

              requirements.delete =
                true;

            } else if (
              existing &&
              selected.length > 0
            ) {

              requirements.edit =
                true;

            } else if (
              !existing &&
              selected.length > 0
            ) {

              requirements.add =
                true;

            }


            return requirements;

          },
          {
            add: false,
            edit: false,
            delete: false
          }
        );


      if (
        actionRequirements.add &&
        !canAdd
      ) {

        alert(
          "Some changes require Add permission."
        );

        return;

      }


      if (
        actionRequirements.edit &&
        !canEdit
      ) {

        alert(
          "Some changes require Edit permission."
        );

        return;

      }


      if (
        actionRequirements.delete &&
        !canDelete
      ) {

        alert(
          "Some changes require Delete permission."
        );

        return;

      }


      if (
        !window.confirm(
          `Save changes for ${changedFaculty.length} faculty member(s)?`
        )
      ) {

        return;

      }


      try {

        setSavingAll(true);


        for (
          const faculty of changedFaculty
        ) {

          const selected =
            getFacultySubjects(
              faculty.id
            );


          const existing =
            getFacultyMapping(
              faculty.id
            );


          if (
            selected.length ===
              0 &&
            existing
          ) {

            if (
              !canAccessCollege(
                existing.collegeId
              )
            ) {

              throw new Error(
                "A mapping belongs to another college."
              );

            }


            await deleteDoc(

              doc(
                db,
                "faculty_subject_mapping",
                existing.id
              )

            );


            continue;

          }


          if (
            selected.length ===
            0
          ) {

            continue;

          }


          const payload =
            buildMappingPayload(
              faculty,
              selected
            );


          if (existing) {

            if (
              !canAccessCollege(
                existing.collegeId
              )
            ) {

              throw new Error(
                "A mapping belongs to another college."
              );

            }


            await updateDoc(

              doc(
                db,
                "faculty_subject_mapping",
                existing.id
              ),

              payload

            );

          } else {

            await addDoc(

              collection(
                db,
                "faculty_subject_mapping"
              ),

              {
                ...payload,

                createdAt:
                  serverTimestamp()
              }

            );

          }

        }


        await fetchMappings();


        setDirtyFacultyMap({});


        alert(
          "All allocations saved successfully ✅"
        );

      } catch (error) {

        console.error(
          "Save All Error:",
          error
        );


        alert(
          error.message ||
          "Unable to save all changes."
        );

      } finally {

        setSavingAll(false);

      }

    };


  /* =========================================================
     REMOVE MAPPING
  ========================================================= */

  const removeFacultyMapping =
    async faculty => {

      const mapping =
        getFacultyMapping(
          faculty.id
        );


      /*
       * If nothing is saved yet, clearing a local
       * unsaved selection is controlled by Add/Edit.
       */

      if (!mapping) {

        if (
          !canAdd &&
          !canEdit
        ) {

          alert(
            "You do not have permission to change this allocation."
          );

          return;

        }


        setFacultySubjectSelections(
          prev => ({
            ...prev,
            [faculty.id]:
              []
          })
        );


        markFacultyDirty(
          faculty.id
        );


        return;

      }


      if (!canDelete) {

        alert(
          "You do not have Delete permission for this page."
        );

        return;

      }


      if (
        !canAccessCollege(
          mapping.collegeId
        )
      ) {

        alert(
          "You cannot remove a mapping from another college."
        );

        return;

      }


      if (
        !window.confirm(
          `Remove all subjects from ${faculty.name}?`
        )
      ) {

        return;

      }


      try {

        setSavingFacultyId(
          faculty.id
        );


        await deleteDoc(

          doc(
            db,
            "faculty_subject_mapping",
            mapping.id
          )

        );


        setFacultySubjectSelections(
          prev => ({
            ...prev,

            [faculty.id]:
              []
          })
        );


        await fetchMappings();


        setDirtyFacultyMap(
          prev => ({
            ...prev,
            [faculty.id]:
              false
          })
        );


        alert(
          "Mapping removed successfully."
        );

      } catch (error) {

        console.error(error);

        alert(
          "Unable to remove mapping."
        );

      } finally {

        setSavingFacultyId("");

      }

    };


  /* =========================================================
     FILTER FACULTY
  ========================================================= */

  const filteredFaculty =
    useMemo(() => {

      const search =
        normalize(
          facultySearch
        );


      let list =
        facultyList.filter(
          faculty => {

            const searchMatch =

              !search ||

              [

                faculty.name,

                faculty.email,

                faculty.mobile,

                faculty.facultyCode,

                faculty.designation

              ]

                .join(" ")

                .toLowerCase()

                .includes(
                  search
                );


            const subjectCount =
              (
                facultySubjectSelections[
                  faculty.id
                ] ||
                []
              ).length;


            let filterMatch =
              true;


            if (
              allocationFilter ===
              "ASSIGNED"
            ) {

              filterMatch =
                subjectCount >
                0;

            }


            if (
              allocationFilter ===
              "UNASSIGNED"
            ) {

              filterMatch =
                subjectCount ===
                0;

            }


            if (
              allocationFilter ===
              "CHANGED"
            ) {

              filterMatch =
                Boolean(
                  dirtyFacultyMap[
                    faculty.id
                  ]
                );

            }


            return (
              searchMatch &&
              filterMatch
            );

          }
        );


      list = [...list];


      if (
        facultySort ===
        "NAME_ASC"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.name
            ).localeCompare(
              String(
                b.name
              )
            )
        );

      }


      if (
        facultySort ===
        "NAME_DESC"
      ) {

        list.sort(
          (a, b) =>
            String(
              b.name
            ).localeCompare(
              String(
                a.name
              )
            )
        );

      }


      if (
        facultySort ===
        "CODE"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.facultyCode
            ).localeCompare(
              String(
                b.facultyCode
              ),
              undefined,
              {
                numeric: true
              }
            )
        );

      }


      if (
        facultySort ===
        "MOST_SUBJECTS"
      ) {

        list.sort(
          (a, b) =>

            (
              facultySubjectSelections[
                b.id
              ] ||
              []
            ).length -

            (
              facultySubjectSelections[
                a.id
              ] ||
              []
            ).length

        );

      }


      return list;

    }, [

      facultyList,

      facultySearch,

      allocationFilter,

      facultySort,

      facultySubjectSelections,

      dirtyFacultyMap

    ]);


  /* =========================================================
     SUMMARY
  ========================================================= */

  const allocationSummary =
    useMemo(() => {

      let assignedFaculty = 0;

      let unassignedFaculty = 0;

      let totalAssignments = 0;

      let changed = 0;


      facultyList.forEach(
        faculty => {

          const count =
            (
              facultySubjectSelections[
                faculty.id
              ] ||
              []
            ).length;


          if (
            count > 0
          ) {

            assignedFaculty++;

          } else {

            unassignedFaculty++;

          }


          totalAssignments +=
            count;


          if (
            dirtyFacultyMap[
              faculty.id
            ]
          ) {

            changed++;

          }

        }
      );


      return {

        faculty:
          facultyList.length,

        assignedFaculty,

        unassignedFaculty,

        totalAssignments,

        changed

      };

    }, [

      facultyList,

      facultySubjectSelections,

      dirtyFacultyMap

    ]);


  /* =========================================================
     MAPPING FILTER
  ========================================================= */

  const filteredMappings =
    useMemo(() => {

      const search =
        normalize(
          mappingSearch
        );


      if (!search) {

        return existingMappings;

      }


      return existingMappings.filter(
        row => {

          const subjectText =
            Array.isArray(
              row.subjects
            )
              ? row.subjects
                  .map(
                    subject =>
                      `${subject.subjectCode || ""} ${subject.subjectName || ""}`
                  )
                  .join(" ")
              : "";


          return [

            row.facultyName,

            row.facultyCode,

            row.collegeName,

            row.departmentName,

            row.branchName,

            row.session,

            row.schemeValue,

            row.section,

            subjectText

          ]

            .join(" ")

            .toLowerCase()

            .includes(
              search
            );

        }
      );

    }, [

      existingMappings,

      mappingSearch

    ]);


  /* =========================================================
     EXPORT CURRENT FACULTY ALLOCATION
  ========================================================= */

  const exportFacultyAllocation =
    () => {

      if (!canExport) {

        alert(
          "You do not have Export permission for this page."
        );

        return;

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        alert(
          "You cannot export another college's allocation."
        );

        return;

      }


      if (
        filteredFaculty.length ===
        0
      ) {

        alert(
          "No faculty records available."
        );

        return;

      }


      let table = `

        <table border="1">

          <thead>

            <tr>

              <th>Faculty Code</th>
              <th>Faculty Name</th>
              <th>Designation</th>
              <th>Email</th>
              <th>Mobile</th>
              <th>College</th>
              <th>Department</th>
              <th>Branch</th>
              <th>Session</th>
              <th>Semester / Year</th>
              <th>Section</th>
              <th>Subjects</th>
              <th>Total Subjects</th>

            </tr>

          </thead>

          <tbody>

      `;


      filteredFaculty.forEach(
        faculty => {

          const selected =
            getFacultySubjects(
              faculty.id
            );


          const subjectText =
            selected

              .map(
                subject =>
                  `${subject.subjectCode || ""} - ${subject.subjectName || ""}`
              )

              .join(", ");


          table += `

            <tr>

              <td>${faculty.facultyCode || ""}</td>

              <td>${faculty.name || ""}</td>

              <td>${faculty.designation || ""}</td>

              <td>${faculty.email || ""}</td>

              <td>${faculty.mobile || ""}</td>

              <td>${
                colleges.find(
                  x => x.id === collegeId
                )?.name || ""
              }</td>

              <td>${
                departments.find(
                  x => x.id === departmentId
                )?.name || ""
              }</td>

              <td>${
                branches.find(
                  x => x.id === branchId
                )?.name || ""
              }</td>

              <td>${selectedSession || ""}</td>

              <td>${schemeType || ""} ${selectedScheme || ""}</td>

              <td>${selectedSection || ""}</td>

              <td>${subjectText}</td>

              <td>${selected.length}</td>

            </tr>

          `;

        }
      );


      table += `
          </tbody>
        </table>
      `;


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


      const link =
        document.createElement(
          "a"
        );


      link.href =
        url;


      link.download =
        "Faculty_Subject_Allocation.xls";


      link.click();


      URL.revokeObjectURL(
        url
      );

    };


  /* =========================================================
     EXPORT EXISTING MAPPINGS
  ========================================================= */

  const exportMappings =
    () => {

      if (!canExport) {

        alert(
          "You do not have Export permission for this page."
        );

        return;

      }


      if (
        filteredMappings.length ===
        0
      ) {

        alert(
          "No mapping data available."
        );

        return;

      }


      let table = `

        <table border="1">

          <thead>

            <tr>

              <th>Faculty Code</th>
              <th>Faculty</th>
              <th>College</th>
              <th>Department</th>
              <th>Branch</th>
              <th>Session</th>
              <th>Semester / Year</th>
              <th>Section</th>
              <th>Subjects</th>

            </tr>

          </thead>

          <tbody>

      `;


      filteredMappings.forEach(
        row => {

          const subjectsText =
            Array.isArray(
              row.subjects
            )
              ? row.subjects
                  .map(
                    subject =>
                      `${subject.subjectCode || ""} - ${subject.subjectName || ""}`
                  )
                  .join(", ")
              : "";


          table += `

            <tr>

              <td>${row.facultyCode || ""}</td>

              <td>${row.facultyName || ""}</td>

              <td>${row.collegeName || ""}</td>

              <td>${row.departmentName || ""}</td>

              <td>${row.branchName || ""}</td>

              <td>${row.session || ""}</td>

              <td>${row.schemeType || ""} ${row.schemeValue || ""}</td>

              <td>${row.section || ""}</td>

              <td>${subjectsText}</td>

            </tr>

          `;

        }
      );


      table += `
          </tbody>
        </table>
      `;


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


      const link =
        document.createElement(
          "a"
        );


      link.href =
        url;


      link.download =
        "Faculty_Subject_Mappings.xls";


      link.click();


      URL.revokeObjectURL(
        url
      );

    };


  /* =========================================================
     LOAD EXISTING MAPPING
  ========================================================= */

  const loadExistingMapping =
    async row => {

      if (!canView) {

        return;

      }


      if (
        !canAccessCollege(
          row.collegeId
        )
      ) {

        alert(
          "You cannot load a mapping from another college."
        );

        return;

      }


      try {

        setCollegeId(
          row.collegeId ||
          ""
        );


        const departmentList =
          await loadDepartments(
            row.collegeId
          );


        setDepartmentId(
          row.departmentId ||
          ""
        );


        const department =
          departmentList.find(
            item =>
              item.id ===
              row.departmentId
          );


        const loadedSchemeType =
          department?.schemeType ||
          row.schemeType ||
          "";


        setSchemeType(
          loadedSchemeType
        );


        setSchemeValues(

          Array.isArray(
            department?.schemeValues
          )
            ? department.schemeValues
            : []

        );


        await loadBranches(
          row.departmentId
        );


        setBranchId(
          row.branchId ||
          ""
        );


        setSelectedScheme(
          row.schemeValue ||
          ""
        );


        const docs =
          await loadSessions(

            row.branchId,

            loadedSchemeType,

            row.schemeValue

          );


        setSelectedSession(
          row.session ||
          ""
        );


        const sectionList =
          await loadSections(

            row.session,

            docs,

            row.branchId,

            loadedSchemeType,

            row.schemeValue

          );


        if (
          row.section &&
          !sectionList.includes(
            row.section
          )
        ) {

          setSections(
            prev =>
              uniqueArray([
                ...prev,
                row.section
              ])
          );

        }


        setSelectedSection(
          row.section ||
          ""
        );


        await Promise.all([

          fetchFacultyData(

            row.collegeId,

            row.departmentId,

            row.branchId

          ),

          fetchSubjectData(

            row.collegeId,

            row.departmentId,

            row.branchId,

            loadedSchemeType,

            row.schemeValue

          )

        ]);


        window.scrollTo({
          top: 0,
          behavior: "smooth"
        });

      } catch (error) {

        console.error(
          "Mapping Load Error:",
          error
        );


        alert(
          "Unable to load mapping."
        );

      }

    };


  /* =========================================================
     DELETE EXISTING
  ========================================================= */

  const deleteExistingMapping =
    async row => {

      if (!canDelete) {

        alert(
          "You do not have Delete permission for this page."
        );

        return;

      }


      if (
        !canAccessCollege(
          row.collegeId
        )
      ) {

        alert(
          "You cannot delete a mapping from another college."
        );

        return;

      }


      if (
        !window.confirm(
          `Delete mapping for ${row.facultyName}?`
        )
      ) {

        return;

      }


      try {

        await deleteDoc(

          doc(
            db,
            "faculty_subject_mapping",
            row.id
          )

        );


        await fetchMappings();


        alert(
          "Mapping deleted successfully."
        );

      } catch (error) {

        console.error(error);

        alert(
          "Unable to delete mapping."
        );

      }

    };


  /* =========================================================
     RESET PAGE
  ========================================================= */

  const resetEverything =
    async () => {

      const fixedCollegeId =
        isSuperAdmin
          ? ""
          : scopedCollegeId;


      setCollegeId(
        fixedCollegeId
      );

      setDepartmentId("");

      setBranchId("");

      setSchemeType("");

      setSchemeValues([]);

      setSelectedScheme("");

      setSelectedSession("");

      setSelectedSection("");

      setDepartments([]);

      setBranches([]);

      setSessions([]);

      setSessionDocuments([]);

      setSections([]);

      setSubjects([]);

      setFacultyList([]);

      setFacultySearch("");

      setAllocationFilter("ALL");

      setFacultySort("NAME_ASC");

      setFacultySubjectSelections({});

      setDirtyFacultyMap({});

      setMappingSearch("");

      closeSubjectModal();


      if (
        !isSuperAdmin &&
        fixedCollegeId
      ) {

        await loadDepartments(
          fixedCollegeId
        );

      }

    };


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

          scopedCollegeId ||

          "-"

        );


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
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Faculty Subject Mapping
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
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Faculty Subject Mapping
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


      <style>

        {`

          .fsm-page {
            font-size: 13px;
            color: #26364a;
          }

          .fsm-card {
            background: #ffffff;
            border: 1px solid #dfe7f1;
            border-radius: 7px;
            box-shadow: 0 3px 12px rgba(42,63,95,.05);
          }

          .fsm-card-header {
            background: #f7faff;
            border-bottom: 1px solid #e2e9f2;
            padding: 14px 17px;
          }

          .fsm-title {
            font-size: 15px;
            font-weight: 700;
            color: #17243a;
          }

          .fsm-subtitle {
            color: #728096;
            font-size: 11px;
            margin-top: 2px;
          }

          .fsm-label {
            display: block;
            font-size: 12px;
            font-weight: 600;
            color: #34445c;
            margin-bottom: 6px;
          }

          .fsm-control {
            min-height: 39px;
            border-color: #ccd7e5;
            font-size: 13px;
          }

          .fsm-toolbar {
            background: #f7faff;
            border: 1px solid #e0e8f2;
            padding: 12px;
          }

          .fsm-summary {
            background: #fff;
            border: 1px solid #e0e7f0;
            min-height: 72px;
            padding: 12px;
          }

          .fsm-summary-label {
            font-size: 11px;
            color: #718096;
          }

          .fsm-summary-number {
            font-size: 20px;
            font-weight: 700;
            margin-top: 4px;
          }

          .fsm-table thead th {
            background: #f6f9fd;
            color: #23324a;
            font-size: 12px;
            white-space: nowrap;
            vertical-align: middle;
            padding: 10px;
          }

          .fsm-table tbody td {
            font-size: 12px;
            vertical-align: middle;
            padding: 10px;
          }

          .fsm-table tbody tr:hover {
            background: #fbfdff;
          }

          .fsm-changed-row {
            background: #fffdf5 !important;
          }

          .faculty-name {
            font-weight: 700;
            color: #17243a;
          }

          .faculty-email {
            color: #8491a3;
            font-size: 11px;
          }

          .soft-code {
            display: inline-block;
            background: #fff7e8;
            color: #805d1c;
            border: 1px solid #f0d49d;
            padding: 4px 8px;
            border-radius: 4px;
            font-weight: 600;
            font-size: 11px;
          }

          .subject-chip {
            display: inline-flex;
            background: #eef7ff;
            border: 1px solid #cfe4f6;
            color: #315f82;
            border-radius: 4px;
            padding: 4px 7px;
            margin: 2px;
            font-size: 11px;
          }

          .subject-chip strong {
            margin-right: 4px;
          }

          .subject-select-button {
            width: 100%;
            min-width: 170px;
            border: 1px solid #bed7eb;
            background: #f1f8fe;
            color: #315e80;
            padding: 7px 10px;
            text-align: center;
            font-size: 12px;
            font-weight: 600;
          }

          .subject-select-button:hover {
            background: #e8f4fd;
          }

          .soft-save {
            background: #edf9f1;
            border: 1px solid #bfe2ca;
            color: #307347;
          }

          .soft-save:hover {
            background: #e2f5e8;
            color: #255d38;
          }

          .soft-remove {
            background: #fff3f3;
            border: 1px solid #eccbcb;
            color: #9b4545;
          }

          .soft-remove:hover {
            background: #fde7e7;
            color: #833737;
          }

          .soft-export {
            background: #eff9f3;
            border: 1px solid #c3e4d0;
            color: #397653;
          }

          .soft-export:hover {
            background: #e6f6ec;
          }

          .soft-reset {
            background: #f3f6f9;
            border: 1px solid #d5dee8;
            color: #53647a;
          }

          .soft-load {
            background: #fff8e9;
            border: 1px solid #ead7aa;
            color: #80601d;
          }

          .allocation-status {
            display: inline-block;
            padding: 5px 8px;
            font-size: 11px;
            font-weight: 600;
            border-radius: 4px;
          }

          .allocation-saved {
            color: #347349;
            background: #edf9f1;
            border: 1px solid #c8e6d1;
          }

          .allocation-empty {
            color: #687689;
            background: #f4f6f8;
            border: 1px solid #dde3e9;
          }

          .allocation-unsaved {
            color: #8b641a;
            background: #fff8e8;
            border: 1px solid #f0d9a8;
          }

          .selection-context {
            background: #f8fbff;
            border-left: 4px solid #b8d7ef;
            padding: 10px 12px;
          }

          /* SUBJECT MODAL */

          .subject-modal-overlay {
            position: fixed;
            inset: 0;
            background: rgba(23, 36, 58, .55);
            z-index: 99999;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 10px;
            overflow: hidden;
          }

          .subject-modal {
            background: #fff;
            width: 900px;
            max-width: 100%;
            height: calc(100vh - 20px);
            height: calc(100dvh - 20px);
            max-height: calc(100vh - 20px);
            max-height: calc(100dvh - 20px);
            display: flex;
            flex-direction: column;
            border-radius: 8px;
            box-shadow: 0 20px 60px rgba(20, 34, 52, .25);
            overflow: hidden;
          }

          .subject-modal-header {
            padding: 14px 16px;
            background: #f7faff;
            border-bottom: 1px solid #dde6f0;
            flex: 0 0 auto;
          }

          .subject-modal-title {
            font-weight: 700;
            font-size: 16px;
            color: #192a40;
          }

          .subject-modal-body {
            padding: 16px;
            overflow-y: auto;
            overflow-x: hidden;
            -webkit-overflow-scrolling: touch;
            flex: 1 1 auto;
            min-height: 0;
          }

          .subject-modal-footer {
            padding: 12px 16px;
            padding-bottom: max(12px, env(safe-area-inset-bottom));
            background: #fafcff;
            border-top: 1px solid #dde6f0;
            flex: 0 0 auto;
            position: sticky;
            bottom: 0;
            z-index: 5;
          }

          .subject-modal-close {
            border: none;
            background: transparent;
            color: #26364a;
            font-size: 28px;
            font-weight: 700;
            line-height: 1;
            padding: 0 4px;
            cursor: pointer;
          }

          @media (max-width: 576px) {
            .subject-modal-overlay {
              padding: 6px;
            }

            .subject-modal {
              height: calc(100vh - 12px);
              height: calc(100dvh - 12px);
              max-height: calc(100vh - 12px);
              max-height: calc(100dvh - 12px);
              border-radius: 6px;
            }

            .subject-modal-header {
              padding: 12px;
            }

            .subject-modal-body {
              padding: 12px;
            }

            .subject-modal-footer {
              padding: 10px 12px;
              padding-bottom: max(10px, env(safe-area-inset-bottom));
            }

            .subject-modal-footer .fsm-footer-info {
              width: 100%;
              margin-bottom: 8px;
            }

            .subject-modal-footer .fsm-footer-actions {
              display: flex;
              width: 100%;
              gap: 8px;
            }

            .subject-modal-footer .fsm-footer-actions .btn {
              flex: 1 1 0;
              margin: 0 !important;
            }
          }

          .subject-search-box {
            background: #f8fbff;
            border: 1px solid #dae5ef;
            padding: 12px;
          }

          .modal-subject-table thead th {
            background: #f5f8fc;
            position: sticky;
            top: 0;
            z-index: 2;
            font-size: 12px;
          }

          .modal-subject-table td {
            vertical-align: middle;
            font-size: 12px;
          }

          .modal-selected-row {
            background: #eff9f3 !important;
          }

          .selected-summary {
            background: #f2f8fd;
            border: 1px solid #d4e6f4;
            padding: 10px 12px;
          }

          .empty-state {
            padding: 25px !important;
            color: #78879a;
            text-align: center;
          }

        `}

      </style>


      <div className="fsm-page">


        {/* PAGE HEADER */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Faculty Subject Mapping
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {!isSuperAdmin &&
            scopedCollegeId && (

            <div className="row gutters">

              <div className="col-12">

                <div className="alert alert-info">

                  Showing faculty subject mappings only for{" "}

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


          {pageLoading && (

            <div className="row gutters">

              <div className="col-12">

                <div className="alert alert-light border">

                  <span
                    className="spinner-border spinner-border-sm mr-2"
                    role="status"
                  />

                  Loading faculty subject mapping data...

                </div>

              </div>

            </div>

          )}



          {/* =====================================================
              ACADEMIC FILTERS
          ===================================================== */}

          <div className="card fsm-card mb-3">


            <div className="fsm-card-header">

              <div className="d-flex justify-content-between align-items-center flex-wrap">

                <div>

                  <div className="fsm-title">
                    Faculty Subject Allocation
                  </div>

                  <div className="fsm-subtitle">
                    Select academic information and allot subjects faculty-wise.
                  </div>

                </div>


                <button
                  type="button"
                  className="btn btn-sm soft-reset"
                  onClick={
                    resetEverything
                  }
                >
                  Reset Page
                </button>

              </div>

            </div>


            <div className="card-body">


              <div className="row">


                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="fsm-label">
                    College
                  </label>

                  {isSuperAdmin ? (

                    <select
                      className="form-control fsm-control"
                      value={collegeId}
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
                        item => (

                          <option
                            key={item.id}
                            value={item.id}
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  ) : (

                    <input
                      type="text"
                      className="form-control fsm-control"
                      value={currentCollegeName}
                      readOnly
                    />

                  )}

                </div>


                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="fsm-label">
                    Department
                  </label>

                  <select
                    className="form-control fsm-control"
                    value={departmentId}
                    disabled={!collegeId}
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
                      item => (

                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>

                      )
                    )}

                  </select>

                </div>


                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="fsm-label">
                    Branch
                  </label>

                  <select
                    className="form-control fsm-control"
                    value={branchId}
                    disabled={!departmentId}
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
                      item => (

                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>

                      )
                    )}

                  </select>

                </div>


                <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                  <label className="fsm-label">

                    {schemeType === "year"
                      ? "Year"
                      : "Semester"
                    }

                  </label>

                  <select
                    className="form-control fsm-control"
                    value={selectedScheme}
                    disabled={!branchId}
                    onChange={e =>
                      handleSchemeChange(
                        e.target.value
                      )
                    }
                  >

                    <option value="">

                      Select{" "}

                      {schemeType === "year"
                        ? "Year"
                        : "Semester"
                      }

                    </option>

                    {schemeValues.map(
                      (
                        value,
                        index
                      ) => (

                        <option
                          key={index}
                          value={value}
                        >
                          {value}
                        </option>

                      )
                    )}

                  </select>

                </div>


                <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                  <label className="fsm-label">

                    Session

                    {loadingSessions && (
                      <span
                        style={{
                          marginLeft: "6px",
                          fontSize: "10px",
                          color: "#68849d"
                        }}
                      >
                        Loading...
                      </span>
                    )}

                  </label>

                  <select
                    className="form-control fsm-control"
                    value={selectedSession}
                    disabled={!branchId}
                    onChange={e =>
                      handleSessionChange(
                        e.target.value
                      )
                    }
                  >

                    <option value="">
                      Select Session
                    </option>

                    {sessions.map(
                      (
                        value,
                        index
                      ) => (

                        <option
                          key={index}
                          value={value}
                        >
                          {value}
                        </option>

                      )
                    )}

                  </select>

                </div>


                <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                  <label className="fsm-label">
                    Section
                  </label>

                  <select
                    className="form-control fsm-control"
                    value={selectedSection}
                    disabled={!selectedSession}
                    onChange={e =>
                      handleSectionChange(
                        e.target.value
                      )
                    }
                  >

                    <option value="">
                      Select Section
                    </option>

                    {sections.map(
                      (
                        value,
                        index
                      ) => (

                        <option
                          key={index}
                          value={value}
                        >
                          {value}
                        </option>

                      )
                    )}

                  </select>

                </div>


                <div className="col-xl-3 col-lg-3 col-md-6 mb-3">

                  <label className="fsm-label">
                    Refresh
                  </label>

                  <button
                    type="button"
                    className="btn soft-reset w-100"
                    style={{
                      minHeight: "39px"
                    }}
                    disabled={!branchId}
                    onClick={async () => {

                      await Promise.all([

                        loadSessions(),

                        fetchFacultyData(),

                        selectedScheme
                          ? fetchSubjectData()
                          : Promise.resolve(),

                        fetchMappings()

                      ]);

                    }}
                  >
                    Refresh Master Data
                  </button>

                </div>

              </div>


              {contextReady && (

                <div className="selection-context">

                  <strong>
                    Current Allocation:
                  </strong>

                  {" "}

                  {
                    colleges.find(
                      x => x.id === collegeId
                    )?.name
                  }

                  {" → "}

                  {
                    departments.find(
                      x => x.id === departmentId
                    )?.name
                  }

                  {" → "}

                  {
                    branches.find(
                      x => x.id === branchId
                    )?.name
                  }

                  {" → "}

                  {schemeType === "year"
                    ? "Year"
                    : "Semester"
                  }

                  {" "}

                  {selectedScheme}

                  {" → "}

                  {selectedSession}

                  {" → Section "}

                  {selectedSection}

                </div>

              )}

            </div>

          </div>


          {/* =====================================================
              SUMMARY CARDS
          ===================================================== */}

          {branchId && (

            <div className="row gutters mb-2">


              <div className="col-xl col-lg-4 col-md-6 mb-2">

                <div className="fsm-summary">

                  <div className="fsm-summary-label">
                    Faculty Loaded
                  </div>

                  <div className="fsm-summary-number">
                    {allocationSummary.faculty}
                  </div>

                </div>

              </div>


              <div className="col-xl col-lg-4 col-md-6 mb-2">

                <div className="fsm-summary">

                  <div className="fsm-summary-label">
                    Assigned Faculty
                  </div>

                  <div
                    className="fsm-summary-number"
                    style={{
                      color: "#47775a"
                    }}
                  >
                    {allocationSummary.assignedFaculty}
                  </div>

                </div>

              </div>


              <div className="col-xl col-lg-4 col-md-6 mb-2">

                <div className="fsm-summary">

                  <div className="fsm-summary-label">
                    Unassigned Faculty
                  </div>

                  <div className="fsm-summary-number">
                    {allocationSummary.unassignedFaculty}
                  </div>

                </div>

              </div>


              <div className="col-xl col-lg-4 col-md-6 mb-2">

                <div className="fsm-summary">

                  <div className="fsm-summary-label">
                    Subject Allotments
                  </div>

                  <div
                    className="fsm-summary-number"
                    style={{
                      color: "#557a99"
                    }}
                  >
                    {allocationSummary.totalAssignments}
                  </div>

                </div>

              </div>


              <div className="col-xl col-lg-4 col-md-6 mb-2">

                <div className="fsm-summary">

                  <div className="fsm-summary-label">
                    Unsaved Changes
                  </div>

                  <div
                    className="fsm-summary-number"
                    style={{
                      color: "#9a7027"
                    }}
                  >
                    {allocationSummary.changed}
                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              FACULTY TABLE
          ===================================================== */}

          <div className="card fsm-card mb-3">


            <div className="fsm-card-header">

              <div className="d-flex justify-content-between align-items-center flex-wrap">

                <div>

                  <div className="fsm-title">
                    Faculty & Subject Allocation
                  </div>

                  <div className="fsm-subtitle">

                    {filteredFaculty.length} faculty member(s)

                    {" | "}

                    {subjects.length} unique subject(s)

                  </div>

                </div>


                {(canAdd ||
                  canEdit ||
                  canDelete) && (

                  <button
                    type="button"
                    className="btn btn-sm soft-save"
                    disabled={
                      savingAll ||
                      allocationSummary.changed ===
                        0
                    }
                    onClick={
                      saveAllChanges
                    }
                  >

                    {savingAll
                      ? "Saving..."
                      : `Save All Changes (${allocationSummary.changed})`
                    }

                  </button>

                )}

              </div>

            </div>


            <div className="card-body">


              {/* SEARCH */}

              <div className="fsm-toolbar mb-3">

                <div className="row align-items-end">


                  <div className="col-xl-5 col-lg-5 col-md-12 mb-2">

                    <label className="fsm-label">
                      Search Faculty
                    </label>

                    <input
                      type="text"
                      className="form-control fsm-control"
                      placeholder="Search name, code, email, mobile..."
                      value={facultySearch}
                      onChange={e =>
                        setFacultySearch(
                          e.target.value
                        )
                      }
                    />

                  </div>


                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">

                    <label className="fsm-label">
                      Allocation
                    </label>

                    <select
                      className="form-control fsm-control"
                      value={allocationFilter}
                      onChange={e =>
                        setAllocationFilter(
                          e.target.value
                        )
                      }
                    >

                      <option value="ALL">
                        All Faculty
                      </option>

                      <option value="ASSIGNED">
                        Assigned
                      </option>

                      <option value="UNASSIGNED">
                        Unassigned
                      </option>

                      <option value="CHANGED">
                        Unsaved
                      </option>

                    </select>

                  </div>


                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">

                    <label className="fsm-label">
                      Sort
                    </label>

                    <select
                      className="form-control fsm-control"
                      value={facultySort}
                      onChange={e =>
                        setFacultySort(
                          e.target.value
                        )
                      }
                    >

                      <option value="NAME_ASC">
                        Name A-Z
                      </option>

                      <option value="NAME_DESC">
                        Name Z-A
                      </option>

                      <option value="CODE">
                        Faculty Code
                      </option>

                      <option value="MOST_SUBJECTS">
                        Most Subjects
                      </option>

                    </select>

                  </div>


                  <div className="col-xl-3 col-lg-3 col-md-4 mb-2">

                    <label className="fsm-label">
                      Export
                    </label>

                    {canExport && (

                      <button
                        type="button"
                        className="btn soft-export w-100"
                        style={{
                          minHeight: "39px"
                        }}
                        onClick={
                          exportFacultyAllocation
                        }
                      >
                        Export Allocation
                      </button>

                    )}

                  </div>

                </div>

              </div>


              {/* TABLE */}

              <div
                className="table-responsive"
                style={{
                  overflowX: "auto"
                }}
              >

                <table
                  className="table table-bordered fsm-table"
                  style={{
                    minWidth: "1350px"
                  }}
                >

                  <thead>

                    <tr>

                      <th>#</th>

                      <th>Faculty</th>

                      <th>Code</th>

                      <th>Designation</th>

                      <th>Contact</th>

                      <th style={{ minWidth: "190px" }}>
                        Subject Selection
                      </th>

                      <th style={{ minWidth: "320px" }}>
                        Allotted Subjects
                      </th>

                      <th>Status</th>

                      <th style={{ minWidth: "145px" }}>
                        Action
                      </th>

                    </tr>

                  </thead>


                  <tbody>


                    {loadingFaculty ? (

                      <tr>

                        <td
                          colSpan="9"
                          className="empty-state"
                        >
                          Loading faculty...
                        </td>

                      </tr>

                    ) : filteredFaculty.length ===
                      0 ? (

                      <tr>

                        <td
                          colSpan="9"
                          className="empty-state"
                        >
                          No faculty found.
                        </td>

                      </tr>

                    ) : (

                      filteredFaculty.map(
                        (
                          faculty,
                          index
                        ) => {

                          const selected =
                            getFacultySubjects(
                              faculty.id
                            );


                          const existing =
                            getFacultyMapping(
                              faculty.id
                            );


                          const dirty =
                            Boolean(
                              dirtyFacultyMap[
                                faculty.id
                              ]
                            );


                          return (

                            <tr
                              key={faculty.id}
                              className={
                                dirty
                                  ? "fsm-changed-row"
                                  : ""
                              }
                            >


                              <td>
                                {index + 1}
                              </td>


                              <td>

                                <div className="faculty-name">
                                  {faculty.name}
                                </div>

                                <div className="faculty-email">
                                  {faculty.email || "-"}
                                </div>

                              </td>


                              <td>

                                <span className="soft-code">

                                  {faculty.facultyCode}

                                </span>

                              </td>


                              <td>
                                {faculty.designation || "-"}
                              </td>


                              <td>
                                {faculty.mobile || "-"}
                              </td>


                              {/* SUBJECT BUTTON */}

                              <td>

                                {(existing
                                  ? canEdit
                                  : canAdd) ? (

                                  <button
                                    type="button"
                                    className="subject-select-button"
                                    disabled={
                                      !contextReady ||
                                      loadingSubjects
                                    }
                                    onClick={() =>
                                      openSubjectModal(
                                        faculty
                                      )
                                    }
                                  >

                                    {loadingSubjects
                                      ? "Loading..."
                                      : selected.length >
                                        0
                                        ? `Edit Subjects (${selected.length})`
                                        : "Select Subjects"
                                    }

                                  </button>

                                ) : (

                                  <span className="text-muted">

                                    No permission

                                  </span>

                                )}

                              </td>


                              {/* SUBJECTS */}

                              <td>

                                {selected.length ===
                                  0 ? (

                                  <span
                                    style={{
                                      color: "#8794a5",
                                      fontSize: "11px"
                                    }}
                                  >
                                    No subjects allotted
                                  </span>

                                ) : (

                                  selected.map(
                                    (
                                      subject,
                                      subjectIndex
                                    ) => (

                                      <span
                                        className="subject-chip"
                                        key={
                                          `${subjectUniqueKey(subject)}_${subjectIndex}`
                                        }
                                      >

                                        <strong>
                                          {subject.subjectCode}
                                        </strong>

                                        {subject.subjectName}

                                      </span>

                                    )
                                  )

                                )}

                              </td>


                              {/* STATUS */}

                              <td>

                                {dirty ? (

                                  <span className="allocation-status allocation-unsaved">

                                    Unsaved

                                  </span>

                                ) : existing ? (

                                  <span className="allocation-status allocation-saved">

                                    Saved

                                  </span>

                                ) : (

                                  <span className="allocation-status allocation-empty">

                                    Not Assigned

                                  </span>

                                )}

                              </td>


                              {/* ACTION */}

                              <td>

                                {(existing
                                  ? canEdit
                                  : canAdd) && (

                                  <button
                                    type="button"
                                    className="btn btn-sm soft-save me-1 mb-1"
                                    disabled={
                                      !contextReady ||
                                      savingFacultyId ===
                                        faculty.id
                                    }
                                    onClick={() =>
                                      saveFacultyAllocation(
                                        faculty
                                      )
                                    }
                                  >

                                    {savingFacultyId ===
                                    faculty.id
                                      ? "Saving..."
                                      : existing
                                        ? "Update"
                                        : "Save"
                                    }

                                  </button>

                                )}


                                {(
                                  (
                                    existing &&
                                    canDelete
                                  ) ||
                                  (
                                    !existing &&
                                    selected.length >
                                      0 &&
                                    (
                                      canAdd ||
                                      canEdit
                                    )
                                  )
                                ) && (

                                  <button
                                    type="button"
                                    className="btn btn-sm soft-remove mb-1"
                                    onClick={() =>
                                      removeFacultyMapping(
                                        faculty
                                      )
                                    }
                                  >
                                    Remove
                                  </button>

                                )}


                                {!(
                                  existing
                                    ? (
                                        canEdit ||
                                        canDelete
                                      )
                                    : canAdd
                                ) && (

                                  <span className="text-muted">

                                    No actions available

                                  </span>

                                )}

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


          {/* =====================================================
              EXISTING MAPPINGS
          ===================================================== */}

          <div className="card fsm-card">


            <div className="fsm-card-header">

              <div className="d-flex justify-content-between align-items-center">

                <div>

                  <div className="fsm-title">
                    Existing Faculty Subject Mappings
                  </div>

                  <div className="fsm-subtitle">
                    {filteredMappings.length} record(s)
                  </div>

                </div>


                {canExport && (

                  <button
                    type="button"
                    className="btn btn-sm soft-export"
                    onClick={
                      exportMappings
                    }
                  >
                    Export Existing Mappings
                  </button>

                )}

              </div>

            </div>


            <div className="card-body">


              <div className="fsm-toolbar mb-3">

                <div className="row align-items-end">


                  <div className="col-xl-9 col-lg-9 col-md-8 mb-2">

                    <label className="fsm-label">
                      Search Mapping
                    </label>

                    <input
                      type="text"
                      className="form-control fsm-control"
                      placeholder="Search faculty, subject, branch, session, section..."
                      value={mappingSearch}
                      onChange={e =>
                        setMappingSearch(
                          e.target.value
                        )
                      }
                    />

                  </div>


                  <div className="col-xl-3 col-lg-3 col-md-4 mb-2">

                    <label className="fsm-label">
                      Export
                    </label>

                    {canExport && (

                      <button
                        type="button"
                        className="btn soft-export w-100"
                        onClick={
                          exportMappings
                        }
                      >
                        Export Filtered
                      </button>

                    )}

                  </div>

                </div>

              </div>


              <div
                className="table-responsive"
                style={{
                  overflowX: "auto"
                }}
              >

                <table
                  className="table table-bordered fsm-table"
                  style={{
                    minWidth: "1200px"
                  }}
                >

                  <thead>

                    <tr>

                      <th>#</th>

                      <th>Faculty</th>

                      <th>Academic Details</th>

                      <th>Session</th>

                      <th>Sem / Year</th>

                      <th>Section</th>

                      <th style={{ minWidth: "320px" }}>
                        Subjects
                      </th>

                      <th>Action</th>

                    </tr>

                  </thead>


                  <tbody>


                    {filteredMappings.length ===
                      0 ? (

                      <tr>

                        <td
                          colSpan="8"
                          className="empty-state"
                        >
                          No mapping records found.
                        </td>

                      </tr>

                    ) : (

                      filteredMappings.map(
                        (
                          row,
                          index
                        ) => (

                          <tr key={row.id}>


                            <td>
                              {index + 1}
                            </td>


                            <td>

                              <div className="faculty-name">

                                {row.facultyName || "-"}

                              </div>

                              <span className="soft-code">

                                {row.facultyCode || "NA"}

                              </span>

                            </td>


                            <td>

                              <strong>
                                {row.collegeName || "-"}
                              </strong>

                              <br />

                              <span
                                style={{
                                  fontSize: "11px",
                                  color: "#738196"
                                }}
                              >
                                {row.departmentName || "-"}
                                {" / "}
                                {row.branchName || "-"}
                              </span>

                            </td>


                            <td>
                              {row.session || "-"}
                            </td>


                            <td>

                              {row.schemeType ===
                              "year"
                                ? "Year"
                                : "Semester"
                              }

                              {" "}

                              {row.schemeValue}

                            </td>


                            <td>
                              {row.section || "-"}
                            </td>


                            <td>

                              {Array.isArray(
                                row.subjects
                              )
                                ? row.subjects.map(
                                    (
                                      subject,
                                      subjectIndex
                                    ) => (

                                      <span
                                        className="subject-chip"
                                        key={subjectIndex}
                                      >
                                        <strong>
                                          {subject.subjectCode}
                                        </strong>

                                        {subject.subjectName}
                                      </span>

                                    )
                                  )
                                : "-"
                              }

                            </td>


                            <td>

                              <button
                                type="button"
                                className="btn btn-sm soft-load me-1"
                                onClick={() =>
                                  loadExistingMapping(
                                    row
                                  )
                                }
                              >
                                Load
                              </button>


                              {canDelete && (

                                <button
                                  type="button"
                                  className="btn btn-sm soft-remove"
                                  onClick={() =>
                                    deleteExistingMapping(
                                      row
                                    )
                                  }
                                >
                                  Delete
                                </button>

                              )}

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


        {/* =====================================================
            SUBJECT SELECTION POPUP
        ===================================================== */}

        {subjectModalFaculty && (

          <div
            className="subject-modal-overlay"
            onMouseDown={e => {

              if (
                e.target ===
                e.currentTarget
              ) {

                closeSubjectModal();

              }

            }}
          >

            <div className="subject-modal">


              {/* HEADER */}

              <div className="subject-modal-header">

                <div className="d-flex justify-content-between align-items-center">

                  <div>

                    <div className="subject-modal-title">

                      Select Subjects

                    </div>


                    <div
                      style={{
                        fontSize: "12px",
                        color: "#6e7d90",
                        marginTop: "3px"
                      }}
                    >

                      Faculty:{" "}

                      <strong
                        style={{
                          color: "#26384d"
                        }}
                      >
                        {subjectModalFaculty.name}
                      </strong>

                      {" | Code: "}

                      <strong>
                        {subjectModalFaculty.facultyCode}
                      </strong>

                    </div>

                  </div>


                  <button
                    type="button"
                    className="subject-modal-close"
                    aria-label="Close"
                    onClick={
                      closeSubjectModal
                    }
                  >
                    ×
                  </button>

                </div>

              </div>


              {/* BODY */}

              <div className="subject-modal-body">


                {/* SEARCH */}

                <div className="subject-search-box mb-3">

                  <div className="row align-items-end">


                    <div className="col-md-8 mb-2">

                      <label className="fsm-label">

                        Search Subject

                      </label>

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search subject code, subject name, credit or type..."
                        autoFocus
                        value={
                          subjectModalSearch
                        }
                        onChange={e =>
                          setSubjectModalSearch(
                            e.target.value
                          )
                        }
                      />

                    </div>


                    <div className="col-md-4 mb-2">

                      <label className="fsm-label">
                        Quick Action
                      </label>

                      <div className="d-flex">

                        <button
                          type="button"
                          className="btn btn-sm soft-save flex-fill me-2"
                          disabled={
                            subjectModalVisibleSubjects.length ===
                            0
                          }
                          onClick={
                            selectAllModalSubjects
                          }
                        >
                          Select All Visible
                        </button>


                        <button
                          type="button"
                          className="btn btn-sm soft-remove flex-fill"
                          disabled={
                            subjectModalSelection.length ===
                            0
                          }
                          onClick={
                            clearModalSubjects
                          }
                        >
                          Clear
                        </button>

                      </div>

                    </div>

                  </div>

                </div>


                {/* SELECTED COUNT */}

                <div className="selected-summary mb-3">

                  <strong>

                    {subjectModalSelection.length}

                  </strong>

                  {" subject(s) selected"}

                  {" | "}

                  <span
                    style={{
                      color: "#687a8f"
                    }}
                  >

                    {subjectModalVisibleSubjects.length} visible

                  </span>

                </div>


                {/* SUBJECT TABLE */}

                <div
                  className="table-responsive"
                  style={{
                    overflowX: "auto"
                  }}
                >

                  <table
                    className="table table-bordered table-hover modal-subject-table"
                    style={{
                      minWidth: "760px"
                    }}
                  >

                    <thead>

                      <tr>

                        <th width="60">
                          Select
                        </th>

                        <th>
                          Subject Code
                        </th>

                        <th>
                          Subject Name
                        </th>

                        <th width="100">
                          Credit
                        </th>

                        <th width="140">
                          Type
                        </th>

                      </tr>

                    </thead>


                    <tbody>


                      {subjectModalVisibleSubjects.length ===
                        0 ? (

                        <tr>

                          <td
                            colSpan="5"
                            className="empty-state"
                          >
                            No subjects found.
                          </td>

                        </tr>

                      ) : (

                        subjectModalVisibleSubjects.map(
                          subject => {

                            const checked =
                              isModalSubjectSelected(
                                subject
                              );


                            return (

                              <tr
                                key={
                                  subjectUniqueKey(
                                    subject
                                  )
                                }
                                className={
                                  checked
                                    ? "modal-selected-row"
                                    : ""
                                }
                                style={{
                                  cursor: "pointer"
                                }}
                                onClick={() =>
                                  toggleModalSubject(
                                    subject
                                  )
                                }
                              >


                                <td className="text-center">

                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleModalSubject(
                                        subject
                                      )
                                    }
                                    onClick={e =>
                                      e.stopPropagation()
                                    }
                                  />

                                </td>


                                <td>

                                  <strong>
                                    {subject.subjectCode || "-"}
                                  </strong>

                                </td>


                                <td>
                                  {subject.subjectName || "-"}
                                </td>


                                <td>
                                  {subject.credits ?? "-"}
                                </td>


                                <td>
                                  {subject.type || "-"}
                                </td>

                              </tr>

                            );

                          }
                        )

                      )}

                    </tbody>

                  </table>

                </div>


                {/* CURRENT SELECTION */}

                {subjectModalSelection.length >
                  0 && (

                  <div className="mt-3">

                    <label className="fsm-label">

                      Selected Subjects

                    </label>


                    <div
                      style={{
                        border: "1px solid #e0e7ef",
                        background: "#fafcff",
                        padding: "10px"
                      }}
                    >

                      {subjectModalSelection.map(
                        (
                          subject,
                          index
                        ) => (

                          <span
                            key={`${subjectUniqueKey(subject)}_${index}`}
                            className="subject-chip"
                          >

                            <strong>
                              {subject.subjectCode}
                            </strong>

                            {subject.subjectName}

                          </span>

                        )
                      )}

                    </div>

                  </div>

                )}

              </div>


              {/* FOOTER */}

              <div className="subject-modal-footer">

                <div className="d-flex justify-content-between align-items-center flex-wrap">

                  <div
                    className="fsm-footer-info"
                    style={{
                      fontSize: "12px",
                      color: "#718096"
                    }}
                  >

                    Selection will be applied to{" "}

                    <strong
                      style={{
                        color: "#26364a"
                      }}
                    >
                      {subjectModalFaculty.name}
                    </strong>

                  </div>


                  <div className="fsm-footer-actions">

                    <button
                      type="button"
                      className="btn soft-reset me-2"
                      onClick={
                        closeSubjectModal
                      }
                    >
                      Cancel
                    </button>


                    <button
                      type="button"
                      className="btn soft-save"
                      onClick={
                        applySubjectModal
                      }
                    >

                      Apply Selection

                      {" ("}

                      {subjectModalSelection.length}

                      {")"}

                    </button>

                  </div>

                </div>

              </div>

            </div>

          </div>

        )}

      </div>

    </div>

  );

};


export default AdminSubjectMappingFac;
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


export const StudentAssignmentInd = () => {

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
     PAGE LOADING
  ========================================================= */

  const [
    loading,
    setLoading
  ] = useState(false);

  const [
    error,
    setError
  ] = useState("");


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
    facultyMappings,
    setFacultyMappings
  ] = useState([]);


  /* =========================================================
     RESOURCES
  ========================================================= */

  const [
    assignments,
    setAssignments
  ] = useState([]);

  const [
    lectureNotes,
    setLectureNotes
  ] = useState([]);


  /* =========================================================
     ADMIN FILTERS
  ========================================================= */

  const [
    filters,
    setFilters
  ] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    schemeKey: "",

    subjectKey: "",

    facultyKey: ""

  });


  /* =========================================================
     SEARCH
  ========================================================= */

  const [
    searchTerm,
    setSearchTerm
  ] = useState("");


  /* =========================================================
     HELPERS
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


  const unique =
    values => {

      const map =
        new Map();


      (values || [])
        .forEach(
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


      return Array.from(
        map.values()
      );

    };


  /* =========================================================
     SEMESTER VALUE NORMALIZATION

     These will match each other:

     1
     Semester 1
     Sem 1
     1st Semester

  ========================================================= */

  const normalizeSchemeValue =
    value => {

      return lower(value)

        .replace(
          /semester/g,
          ""
        )

        .replace(
          /\bsem\b/g,
          ""
        )

        .replace(
          /\byear\b/g,
          ""
        )

        .replace(
          /(\d+)(st|nd|rd|th)/g,
          "$1"
        )

        .replace(
          /[^a-z0-9]/g,
          ""
        );

    };


  const sameSchemeValue =
    (
      first,
      second
    ) => {

      return (

        normalizeSchemeValue(
          first
        ) ===

        normalizeSchemeValue(
          second
        )

      );

    };


  /* =========================================================
     ROLE
  ========================================================= */

  const getProfileRoles =
    profile => {

      const roleValues = [];


      if (
        Array.isArray(
          profile?.roles
        )
      ) {

        roleValues.push(
          ...profile.roles
        );

      } else if (
        profile?.roles
      ) {

        roleValues.push(
          profile.roles
        );

      }


      if (
        profile?.role
      ) {

        roleValues.push(
          profile.role
        );

      }


      if (
        profile?.roleName
      ) {

        roleValues.push(
          profile.roleName
        );

      }


      if (
        profile?.userType
      ) {

        roleValues.push(
          profile.userType
        );

      }


      return roleValues.map(
        normalizeRole
      );

    };


  const checkAdminAccess =
    profile => {

      const roleValues =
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
          roleValues.includes(
            role
          )
      );

    };


  /* =========================================================
     PROFILE HELPERS
  ========================================================= */

  const getStudentSchemeValue =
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


  const getStudentSchemeType =
    profile => {

      return (

        clean(
          profile?.schemeType
        ) ||

        clean(
          profile?.academicMode
        ) ||

        ""

      );

    };


  /* =========================================================
     DATE
  ========================================================= */

  const formatDateTime =
    value => {

      if (!value) {

        return "-";

      }


      try {

        let date;


        if (
          typeof value?.toDate ===
          "function"
        ) {

          date =
            value.toDate();

        } else if (
          value?.seconds
        ) {

          date =
            new Date(
              Number(
                value.seconds
              ) * 1000
            );

        } else {

          date =
            new Date(
              value
            );

        }


        if (
          Number.isNaN(
            date.getTime()
          )
        ) {

          return "-";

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

        return "-";

      }

    };


  const formatFileSize =
    value => {

      const bytes =
        Number(
          value || 0
        );


      if (!bytes) {

        return "-";

      }


      if (
        bytes < 1024
      ) {

        return `${bytes} B`;

      }


      if (
        bytes <
        1024 * 1024
      ) {

        return `${(
          bytes / 1024
        ).toFixed(1)} KB`;

      }


      return `${(
        bytes /
        (1024 * 1024)
      ).toFixed(1)} MB`;

    };


  /* =========================================================
     AUTH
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

            setError("");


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

                setAssignments([]);

                setLectureNotes([]);

                return;

              }


              setCurrentUser(
                firebaseUser
              );


              const profile =
                await findUserProfile(
                  firebaseUser
                );


              if (!profile) {

                setError(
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
               * Load everything.
               *
               * Master collections populate the dropdowns.
               *
               * Assignments / lecture_notes populate
               * actual student resources.
               */

              await loadAllData(
                profile,
                adminAccess
              );


            } catch (error) {

              console.error(
                error
              );


              setError(

                error.message ||

                "Unable to load assignment resources."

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
     FIND USER
  ========================================================= */

  const findUserProfile =
    async firebaseUser => {

      if (!firebaseUser) {

        return null;

      }


      /* =====================================================
         1. DIRECT UID DOCUMENT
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

            uid:
              firebaseUser.uid,

            ...directSnap.data()

          };

        }


      } catch (error) {

        console.warn(
          "Direct UID:",
          error
        );

      }


      /* =====================================================
         2. UID FIELD QUERY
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
          "UID query:",
          error
        );

      }


      /* =====================================================
         3. EMAIL QUERY

         This matches your faculty resource component.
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
            "Email query:",
            error
          );

        }

      }


      return null;

    };


  /* =========================================================
     LOAD ALL MASTER DATA + RESOURCES
  ========================================================= */

  const loadAllData =
    async (
      profile,
      adminAccess
    ) => {

      try {

        setLoading(
          true
        );


        const [

          collegeSnap,

          departmentSnap,

          branchSnap,

          mappingSnap,

          assignmentSnap,

          notesSnap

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
          ),


          getDocs(
            collection(
              db,
              "faculty_subject_mapping"
            )
          ),


          getDocs(
            collection(
              db,
              "assignments"
            )
          ),


          getDocs(
            collection(
              db,
              "lecture_notes"
            )
          )


        ]);


        /* ===================================================
           COLLEGES
        =================================================== */

        const collegeList =
          collegeSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          );


        /* ===================================================
           DEPARTMENTS
        =================================================== */

        const departmentList =
          departmentSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          );


        /* ===================================================
           BRANCHES
        =================================================== */

        const branchList =
          branchSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          );


        /* ===================================================
           FACULTY SUBJECT MAPPING
        =================================================== */

        const mappingList =
          mappingSnap.docs.map(
            document => ({

              id:
                document.id,

              ...document.data()

            })
          );


        /* ===================================================
           ASSIGNMENTS
        =================================================== */

        const assignmentList =
          assignmentSnap.docs.map(
            document => ({

              id:
                document.id,

              resourceCollection:
                "assignments",

              resourceType:
                "Assignment",

              ...document.data()

            })
          );


        /* ===================================================
           NOTES
        =================================================== */

        const noteList =
          notesSnap.docs.map(
            document => ({

              id:
                document.id,

              resourceCollection:
                "lecture_notes",

              resourceType:
                "Lecture Note",

              ...document.data()

            })
          );


        setColleges(
          collegeList
        );


        setDepartments(
          departmentList
        );


        setBranches(
          branchList
        );


        setFacultyMappings(
          mappingList
        );


        /*
         * ADMIN:
         *
         * Do not restrict.
         */

        if (
          adminAccess
        ) {

          setAssignments(
            assignmentList
          );


          setLectureNotes(
            noteList
          );


          return;

        }


        /*
         * STUDENT:
         *
         * College
         * Department
         * Branch
         * Semester / Year
         *
         * NO SECTION.
         */

        setAssignments(

          assignmentList.filter(
            item =>
              resourceMatchesStudent(
                item,
                profile
              )
          )

        );


        setLectureNotes(

          noteList.filter(
            item =>
              resourceMatchesStudent(
                item,
                profile
              )
          )

        );


      } catch (error) {

        console.error(
          "Load all data:",
          error
        );


        setError(

          error.message ||

          "Unable to load assignments and notes."

        );


      } finally {

        setLoading(
          false
        );

      }

    };


  /* =========================================================
     STUDENT RESOURCE MATCHING
  ========================================================= */

  const resourceMatchesStudent =
    (
      item,
      profile
    ) => {

      if (
        !item ||
        !profile
      ) {

        return false;

      }


      /*
       * COLLEGE
       */

      const collegeMatch =

        profile.collegeId

          ? same(
              item.collegeId,
              profile.collegeId
            )

          : same(
              item.collegeName,
              profile.collegeName
            );


      /*
       * DEPARTMENT
       */

      const departmentMatch =

        profile.departmentId

          ? same(
              item.departmentId,
              profile.departmentId
            )

          : same(
              item.departmentName,
              profile.departmentName
            );


      /*
       * BRANCH
       */

      const branchMatch =

        profile.branchId

          ? same(
              item.branchId,
              profile.branchId
            )

          : same(
              item.branchName,
              profile.branchName ||
              profile.courseName
            );


      /*
       * SEMESTER / YEAR
       */

      const studentSchemeValue =
        getStudentSchemeValue(
          profile
        );


      const schemeMatch =
        sameSchemeValue(

          item.schemeValue,

          studentSchemeValue

        );


      /*
       * Scheme Type is checked only if
       * it exists in both records.
       */

      const studentSchemeType =
        getStudentSchemeType(
          profile
        );


      const schemeTypeMatch =

        !item.schemeType ||

        !studentSchemeType ||

        same(
          item.schemeType,
          studentSchemeType
        );


      return (

        collegeMatch &&

        departmentMatch &&

        branchMatch &&

        schemeMatch &&

        schemeTypeMatch

      );

    };


  /* =========================================================
     FLATTEN FACULTY SUBJECT MAPPING
  ========================================================= */

  const mappingSubjectRows =
    useMemo(
      () => {

        const result = [];


        facultyMappings.forEach(
          mapping => {

            const subjectList =
              Array.isArray(
                mapping.subjects
              )
                ? mapping.subjects
                : [];


            subjectList.forEach(
              (
                subject,
                subjectIndex
              ) => {

                result.push({

                  key:
                    `${mapping.id}_${subjectIndex}`,

                  mappingId:
                    mapping.id,

                  collegeId:
                    clean(
                      mapping.collegeId
                    ),

                  collegeName:
                    clean(
                      mapping.collegeName
                    ),

                  departmentId:
                    clean(
                      mapping.departmentId
                    ),

                  departmentName:
                    clean(
                      mapping.departmentName
                    ),

                  branchId:
                    clean(
                      mapping.branchId
                    ),

                  branchName:
                    clean(
                      mapping.branchName
                    ),

                  schemeType:
                    clean(
                      mapping.schemeType
                    ),

                  schemeValue:
                    clean(
                      mapping.schemeValue
                    ),

                  facultyId:
                    clean(
                      mapping.facultyId
                    ),

                  facultyCode:
                    clean(
                      mapping.facultyCode
                    ),

                  facultyName:
                    clean(
                      mapping.facultyName
                    ),

                  subjectId:
                    clean(
                      subject.subjectId ||
                      subject.id
                    ),

                  subjectCode:
                    clean(
                      subject.subjectCode ||
                      subject.code
                    ),

                  subjectName:
                    clean(
                      subject.subjectName ||
                      subject.name
                    ),

                  isActive:
                    mapping.isActive !==
                    false

                });

              }
            );

          }
        );


        return result;

      },
      [
        facultyMappings
      ]
    );


  /* =========================================================
     ADMIN - DEPARTMENT OPTIONS
  ========================================================= */

  const filteredDepartments =
    useMemo(
      () => {

        if (
          !filters.collegeId
        ) {

          return [
            ...departments
          ].sort(
            (a, b) =>
              clean(
                a.name
              ).localeCompare(
                clean(
                  b.name
                )
              )
          );

        }


        return departments

          .filter(
            item =>
              same(
                item.collegeId,
                filters.collegeId
              )
          )

          .sort(
            (a, b) =>
              clean(
                a.name
              ).localeCompare(
                clean(
                  b.name
                )
              )
          );

      },
      [
        departments,
        filters.collegeId
      ]
    );


  /* =========================================================
     ADMIN - BRANCH OPTIONS
  ========================================================= */

  const filteredBranches =
    useMemo(
      () => {

        let result =
          [...branches];


        if (
          filters.departmentId
        ) {

          result =
            result.filter(
              item =>
                same(
                  item.departmentId,
                  filters.departmentId
                )
            );

        } else if (
          filters.collegeId
        ) {

          const departmentIds =
            new Set(

              departments

                .filter(
                  department =>
                    same(
                      department.collegeId,
                      filters.collegeId
                    )
                )

                .map(
                  department =>
                    department.id
                )

            );


          result =
            result.filter(
              branch =>
                departmentIds.has(
                  branch.departmentId
                )
            );

        }


        return result.sort(
          (a, b) =>
            clean(
              a.name
            ).localeCompare(
              clean(
                b.name
              )
            )
        );

      },
      [
        branches,
        departments,
        filters.collegeId,
        filters.departmentId
      ]
    );


  /* =========================================================
     MAPPING ROWS MATCHING CURRENT ADMIN CONTEXT
  ========================================================= */

  const academicMappingRows =
    useMemo(
      () => {

        return mappingSubjectRows.filter(
          row => {

            if (
              filters.collegeId &&
              !same(
                row.collegeId,
                filters.collegeId
              )
            ) {

              return false;

            }


            if (
              filters.departmentId &&
              !same(
                row.departmentId,
                filters.departmentId
              )
            ) {

              return false;

            }


            if (
              filters.branchId &&
              !same(
                row.branchId,
                filters.branchId
              )
            ) {

              return false;

            }


            if (
              filters.schemeKey
            ) {

              const [
                selectedType,
                selectedValue
              ] =
                filters.schemeKey.split(
                  "||"
                );


              if (
                selectedType &&
                row.schemeType &&
                !same(
                  selectedType,
                  row.schemeType
                )
              ) {

                return false;

              }


              if (
                !sameSchemeValue(
                  selectedValue,
                  row.schemeValue
                )
              ) {

                return false;

              }

            }


            return true;

          }
        );

      },
      [
        mappingSubjectRows,
        filters.collegeId,
        filters.departmentId,
        filters.branchId,
        filters.schemeKey
      ]
    );


  /* =========================================================
     SCHEME OPTIONS

     Primary source:
     Department.schemeValues

     Fallback/additional source:
     faculty_subject_mapping
  ========================================================= */

  const schemeOptions =
    useMemo(
      () => {

        const map =
          new Map();


        let relevantDepartments =
          departments;


        if (
          filters.departmentId
        ) {

          relevantDepartments =
            departments.filter(
              item =>
                item.id ===
                filters.departmentId
            );

        } else if (
          filters.collegeId
        ) {

          relevantDepartments =
            departments.filter(
              item =>
                same(
                  item.collegeId,
                  filters.collegeId
                )
            );

        }


        relevantDepartments.forEach(
          department => {

            const type =
              clean(
                department.schemeType
              ) ||
              "semester";


            const values =
              Array.isArray(
                department.schemeValues
              )
                ? department.schemeValues
                : [];


            values.forEach(
              value => {

                const text =
                  clean(value);


                if (!text) {

                  return;

                }


                const key =
                  `${type}||${text}`;


                map.set(
                  lower(key),
                  {
                    key,
                    schemeType:
                      type,
                    schemeValue:
                      text
                  }
                );

              }
            );

          }
        );


        /*
         * Add mappings too.
         */

        mappingSubjectRows

          .filter(
            row => {

              if (
                filters.collegeId &&
                !same(
                  row.collegeId,
                  filters.collegeId
                )
              ) {

                return false;

              }


              if (
                filters.departmentId &&
                !same(
                  row.departmentId,
                  filters.departmentId
                )
              ) {

                return false;

              }


              if (
                filters.branchId &&
                !same(
                  row.branchId,
                  filters.branchId
                )
              ) {

                return false;

              }


              return true;

            }
          )

          .forEach(
            row => {

              if (
                !row.schemeValue
              ) {

                return;

              }


              const type =
                row.schemeType ||
                "semester";


              const key =
                `${type}||${row.schemeValue}`;


              map.set(
                lower(key),
                {
                  key,
                  schemeType:
                    type,
                  schemeValue:
                    row.schemeValue
                }
              );

            }
          );


        return Array.from(
          map.values()
        ).sort(
          (a, b) => {

            return clean(
              a.schemeValue
            ).localeCompare(
              clean(
                b.schemeValue
              ),
              undefined,
              {
                numeric: true
              }
            );

          }
        );

      },
      [
        departments,
        mappingSubjectRows,
        filters.collegeId,
        filters.departmentId,
        filters.branchId
      ]
    );


  /* =========================================================
     SUBJECT OPTIONS
  ========================================================= */

  const subjectOptions =
    useMemo(
      () => {

        const map =
          new Map();


        academicMappingRows.forEach(
          row => {

            if (
              !row.subjectCode &&
              !row.subjectName
            ) {

              return;

            }


            const key = [

              lower(
                row.subjectCode
              ),

              lower(
                row.subjectName
              )

            ].join(
              "||"
            );


            if (
              !map.has(key)
            ) {

              map.set(
                key,
                {

                  key,

                  subjectCode:
                    row.subjectCode,

                  subjectName:
                    row.subjectName

                }
              );

            }

          }
        );


        return Array.from(
          map.values()
        ).sort(
          (a, b) => {

            const codeCompare =
              clean(
                a.subjectCode
              ).localeCompare(
                clean(
                  b.subjectCode
                ),
                undefined,
                {
                  numeric: true
                }
              );


            if (
              codeCompare !== 0
            ) {

              return codeCompare;

            }


            return clean(
              a.subjectName
            ).localeCompare(
              clean(
                b.subjectName
              )
            );

          }
        );

      },
      [
        academicMappingRows
      ]
    );


  /* =========================================================
     FACULTY OPTIONS
  ========================================================= */

  const facultyOptions =
    useMemo(
      () => {

        const map =
          new Map();


        academicMappingRows.forEach(
          row => {

            if (
              !row.facultyCode &&
              !row.facultyName
            ) {

              return;

            }


            const key = [

              lower(
                row.facultyCode
              ),

              lower(
                row.facultyName
              )

            ].join(
              "||"
            );


            if (
              !map.has(key)
            ) {

              map.set(
                key,
                {

                  key,

                  facultyCode:
                    row.facultyCode,

                  facultyName:
                    row.facultyName

                }
              );

            }

          }
        );


        return Array.from(
          map.values()
        ).sort(
          (a, b) =>
            clean(
              a.facultyName
            ).localeCompare(
              clean(
                b.facultyName
              )
            )
        );

      },
      [
        academicMappingRows
      ]
    );


  /* =========================================================
     FILTER CHANGE
  ========================================================= */

  const handleFilterChange =
    event => {

      const {
        name,
        value
      } = event.target;


      /* COLLEGE */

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

          schemeKey:
            "",

          subjectKey:
            "",

          facultyKey:
            ""

        });


        return;

      }


      /* DEPARTMENT */

      if (
        name ===
        "departmentId"
      ) {

        setFilters(
          prev => ({

            ...prev,

            departmentId:
              value,

            branchId:
              "",

            schemeKey:
              "",

            subjectKey:
              "",

            facultyKey:
              ""

          })
        );


        return;

      }


      /* BRANCH */

      if (
        name ===
        "branchId"
      ) {

        setFilters(
          prev => ({

            ...prev,

            branchId:
              value,

            schemeKey:
              "",

            subjectKey:
              "",

            facultyKey:
              ""

          })
        );


        return;

      }


      /* SCHEME */

      if (
        name ===
        "schemeKey"
      ) {

        setFilters(
          prev => ({

            ...prev,

            schemeKey:
              value,

            subjectKey:
              "",

            facultyKey:
              ""

          })
        );


        return;

      }


      /* SUBJECT */

      if (
        name ===
        "subjectKey"
      ) {

        setFilters(
          prev => ({

            ...prev,

            subjectKey:
              value

          })
        );


        return;

      }


      /* FACULTY */

      if (
        name ===
        "facultyKey"
      ) {

        setFilters(
          prev => ({

            ...prev,

            facultyKey:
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

      schemeKey: "",

      subjectKey: "",

      facultyKey: ""

    });


    setSearchTerm("");

  };


  /* =========================================================
     CHECK RESOURCE AGAINST ADMIN FILTER
  ========================================================= */

  const adminResourceMatch =
    item => {

      if (
        filters.collegeId &&
        !same(
          item.collegeId,
          filters.collegeId
        )
      ) {

        return false;

      }


      if (
        filters.departmentId &&
        !same(
          item.departmentId,
          filters.departmentId
        )
      ) {

        return false;

      }


      if (
        filters.branchId &&
        !same(
          item.branchId,
          filters.branchId
        )
      ) {

        return false;

      }


      /* =====================================================
         SEMESTER
      ===================================================== */

      if (
        filters.schemeKey
      ) {

        const [
          selectedType,
          selectedValue
        ] =
          filters.schemeKey.split(
            "||"
          );


        if (
          selectedType &&
          item.schemeType &&
          !same(
            item.schemeType,
            selectedType
          )
        ) {

          return false;

        }


        if (
          !sameSchemeValue(
            item.schemeValue,
            selectedValue
          )
        ) {

          return false;

        }

      }


      /* =====================================================
         SUBJECT
      ===================================================== */

      if (
        filters.subjectKey
      ) {

        const [
          code,
          name
        ] =
          filters.subjectKey.split(
            "||"
          );


        const codeMatches =

          !code ||

          same(
            item.subjectCode,
            code
          );


        const nameMatches =

          !name ||

          same(
            item.subjectName,
            name
          );


        if (
          !codeMatches ||
          !nameMatches
        ) {

          return false;

        }

      }


      /* =====================================================
         FACULTY
      ===================================================== */

      if (
        filters.facultyKey
      ) {

        const [
          facultyCode,
          facultyName
        ] =
          filters.facultyKey.split(
            "||"
          );


        if (
          facultyCode &&
          !same(
            item.facultyCode,
            facultyCode
          )
        ) {

          return false;

        }


        if (
          facultyName &&
          !same(
            item.facultyName,
            facultyName
          )
        ) {

          return false;

        }

      }


      return true;

    };


  /* =========================================================
     SEARCH MATCH
  ========================================================= */

  const searchMatch =
    item => {

      const term =
        lower(
          searchTerm
        );


      if (!term) {

        return true;

      }


      const haystack = [

        item.fileName,

        item.subjectCode,

        item.subjectName,

        item.facultyName,

        item.facultyCode,

        item.collegeName,

        item.departmentName,

        item.branchName,

        item.schemeType,

        item.schemeValue

      ]
        .join(" ")
        .toLowerCase();


      return haystack.includes(
        term
      );

    };


  /* =========================================================
     TIMESTAMP
  ========================================================= */

  const timestampToMillis =
    value => {

      if (!value) {

        return 0;

      }


      if (
        typeof value?.toMillis ===
        "function"
      ) {

        return value.toMillis();

      }


      if (
        value?.seconds
      ) {

        return (
          Number(
            value.seconds
          ) * 1000
        );

      }


      const date =
        new Date(
          value
        );


      return Number.isNaN(
        date.getTime()
      )
        ? 0
        : date.getTime();

    };


  /* =========================================================
     FILTER ASSIGNMENTS
  ========================================================= */

  const filteredAssignments =
    useMemo(
      () => {

        return assignments

          .filter(
            item => {

              if (
                isAdmin &&
                !adminResourceMatch(
                  item
                )
              ) {

                return false;

              }


              return searchMatch(
                item
              );

            }
          )

          .sort(
            (a, b) =>

              timestampToMillis(
                b.createdAt
              ) -

              timestampToMillis(
                a.createdAt
              )

          );

      },
      [
        assignments,
        isAdmin,
        filters,
        searchTerm
      ]
    );


  /* =========================================================
     FILTER NOTES
  ========================================================= */

  const filteredLectureNotes =
    useMemo(
      () => {

        return lectureNotes

          .filter(
            item => {

              if (
                isAdmin &&
                !adminResourceMatch(
                  item
                )
              ) {

                return false;

              }


              return searchMatch(
                item
              );

            }
          )

          .sort(
            (a, b) =>

              timestampToMillis(
                b.createdAt
              ) -

              timestampToMillis(
                a.createdAt
              )

          );

      },
      [
        lectureNotes,
        isAdmin,
        filters,
        searchTerm
      ]
    );


  /* =========================================================
     SUMMARY
  ========================================================= */

  const summary =
    useMemo(
      () => {

        const assignmentSubjects =
          unique(

            filteredAssignments.map(
              item =>
                item.subjectCode ||
                item.subjectName
            )

          ).length;


        const noteSubjects =
          unique(

            filteredLectureNotes.map(
              item =>
                item.subjectCode ||
                item.subjectName
            )

          ).length;


        return {

          assignments:
            filteredAssignments.length,

          notes:
            filteredLectureNotes.length,

          assignmentSubjects,

          noteSubjects

        };

      },
      [
        filteredAssignments,
        filteredLectureNotes
      ]
    );


  /* =========================================================
     EXPORT
  ========================================================= */

  const exportCSV =
    (
      list,
      filename
    ) => {

      if (!list.length) {

        alert(
          "No data available to export."
        );

        return;

      }


      const rows = [

        [

          "College",

          "Department",

          "Branch",

          "Scheme Type",

          "Semester / Year",

          "Subject Code",

          "Subject Name",

          "Faculty",

          "Faculty Code",

          "File",

          "Uploaded On",

          "URL"

        ]

      ];


      list.forEach(
        item => {

          rows.push([

            item.collegeName ||
            "",

            item.departmentName ||
            "",

            item.branchName ||
            "",

            item.schemeType ||
            "",

            item.schemeValue ||
            "",

            item.subjectCode ||
            "",

            item.subjectName ||
            "",

            item.facultyName ||
            "",

            item.facultyCode ||
            "",

            item.fileName ||
            "",

            formatDateTime(
              item.createdAt
            ),

            item.url ||
            ""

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
        filename;


      link.click();


      URL.revokeObjectURL(
        url
      );

    };


  /* =========================================================
     RESOURCE TABLE
  ========================================================= */

  const ResourceTable = ({
    title,
    type,
    resources,
    subtitle
  }) => {

    const isAssignment =
      type ===
      "assignment";


    return (

      <div className="card student-resource-card mb-4">

        <div className="student-resource-card-header">

          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

            <div>

              <div className="student-resource-title">
                {title}
              </div>

              <div className="student-resource-subtitle">
                {subtitle}
              </div>

            </div>


            <div className="d-flex align-items-center no-print">

              <span
                className={`resource-counter ${
                  isAssignment
                    ? "assignment-counter"
                    : "notes-counter"
                }`}
              >
                {resources.length}
              </span>


              <button
                type="button"
                className="btn btn-sm btn-outline-success"
                disabled={
                  !resources.length
                }
                onClick={() =>
                  exportCSV(

                    resources,

                    isAssignment
                      ? "Assignments.csv"
                      : "Lecture_Notes.csv"

                  )
                }
              >
                Export CSV
              </button>

            </div>

          </div>

        </div>


        <div className="card-body p-0">

          {loading ? (

            <div className="text-center py-5">

              <div className="spinner-border spinner-border-sm text-primary" />

              <div className="mt-2 text-muted">
                Loading...
              </div>

            </div>

          ) : !resources.length ? (

            <div className="resource-empty">

              <div className="resource-empty-icon">

                {isAssignment
                  ? "📝"
                  : "📚"
                }

              </div>


              <strong>

                No {title} Found

              </strong>


              <div className="small text-muted mt-1">

                {isAdmin

                  ? "No uploaded resource matches the selected filters."

                  : `No ${title.toLowerCase()} have been uploaded for your current semester/year.`

                }

              </div>

            </div>

          ) : (

            <div className="table-responsive">

              <table className="table table-bordered table-hover student-resource-table mb-0">

                <thead>

                  <tr>

                    <th
                      style={{
                        width: "55px"
                      }}
                    >
                      #
                    </th>


                    {isAdmin && (

                      <th>
                        Academic Context
                      </th>

                    )}


                    <th>
                      Subject
                    </th>


                    <th>
                      Faculty
                    </th>


                    <th>
                      File
                    </th>


                    <th>
                      Uploaded On
                    </th>


                    <th
                      style={{
                        width: "120px"
                      }}
                    >
                      Action
                    </th>

                  </tr>

                </thead>


                <tbody>

                  {resources.map(
                    (
                      item,
                      index
                    ) => (

                      <tr
                        key={
                          `${item.resourceCollection}_${item.id}`
                        }
                      >

                        <td>
                          {index + 1}
                        </td>


                        {isAdmin && (

                          <td
                            style={{
                              minWidth: "230px"
                            }}
                          >

                            <strong>

                              {item.collegeName ||
                               "-"}

                            </strong>


                            <div className="resource-small-text">

                              {item.departmentName ||
                               "-"}

                            </div>


                            <div className="resource-small-text">

                              {item.branchName ||
                               "-"}

                            </div>


                            <div className="mt-1">

                              <span className="resource-scheme-badge">

                                {item.schemeType ||
                                 "Semester"}

                                {" "}

                                {item.schemeValue ||
                                 "-"}

                              </span>

                            </div>

                          </td>

                        )}


                        <td
                          style={{
                            minWidth: "210px"
                          }}
                        >

                          <span className="resource-subject-code">

                            {item.subjectCode ||
                             "NO CODE"}

                          </span>


                          <div className="resource-subject-name">

                            {item.subjectName ||
                             "-"}

                          </div>

                        </td>


                        <td
                          style={{
                            minWidth: "160px"
                          }}
                        >

                          <strong>

                            {item.facultyName ||
                             "-"}

                          </strong>


                          {item.facultyCode && (

                            <div className="resource-small-text">

                              {item.facultyCode}

                            </div>

                          )}

                        </td>


                        <td
                          style={{
                            minWidth: "240px"
                          }}
                        >

                          <div
                            className="resource-file-name"
                            title={
                              item.fileName ||
                              ""
                            }
                          >

                            {item.fileName ||
                             "Uploaded File"}

                          </div>


                          <div className="resource-small-text">

                            {formatFileSize(
                              item.fileSize
                            )}

                          </div>

                        </td>


                        <td
                          style={{
                            minWidth: "155px"
                          }}
                        >

                          {formatDateTime(
                            item.createdAt
                          )}

                        </td>


                        <td>

                          {item.url ? (

                            <a
                              href={
                                item.url
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-primary"
                            >
                              Open
                            </a>

                          ) : (

                            <span className="text-muted">
                              -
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

      </div>

    );

  };


  /* =========================================================
     INITIAL LOADER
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
            Loading resources...
          </div>

        </div>

      </div>

    );

  }


  /* =========================================================
     NOT LOGGED IN
  ========================================================= */

  if (
    !currentUser
  ) {

    return (

      <div className="container-fluid py-3">

        <div className="alert alert-warning">
          Please login to view assignments and lecture notes.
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

          .student-resource-page {
            font-size: 13px;
            color: #26364a;
          }


          .student-resource-card,
          .student-resource-filter-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #ffffff;
            box-shadow: 0 3px 12px rgba(36, 56, 87, .05);
            overflow: hidden;
          }


          .student-resource-card-header,
          .student-resource-filter-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }


          .student-resource-title,
          .resource-filter-title {
            color: #18283e;
            font-size: 15px;
            font-weight: 700;
          }


          .student-resource-subtitle,
          .resource-filter-subtitle {
            color: #718096;
            font-size: 11px;
            margin-top: 3px;
          }


          .resource-label {
            display: block;
            font-size: 12px;
            color: #34455d;
            font-weight: 600;
            margin-bottom: 5px;
          }


          .resource-control {
            min-height: 39px;
            border-color: #ccd8e6;
            font-size: 13px;
          }


          .student-profile-strip {
            background: #f7faff;
            border: 1px solid #dfe7f0;
            padding: 14px;
            border-radius: 8px;
          }


          .profile-label {
            color: #718096;
            text-transform: uppercase;
            letter-spacing: .3px;
            font-weight: 600;
            font-size: 10px;
          }


          .profile-value {
            margin-top: 3px;
            color: #24364e;
            font-weight: 700;
            font-size: 12px;
          }


          .resource-summary {
            border: 1px solid #e1e8f0;
            border-radius: 7px;
            background: #fff;
            padding: 15px;
            height: 100%;
          }


          .resource-summary small {
            color: #718096;
            font-size: 11px;
            font-weight: 600;
          }


          .resource-summary-value {
            font-size: 23px;
            color: #263b53;
            font-weight: 700;
            margin-top: 4px;
          }


          .summary-assignment {
            border-left: 4px solid #d98a2b;
          }


          .summary-notes {
            border-left: 4px solid #2563eb;
          }


          .summary-subject {
            border-left: 4px solid #16a34a;
          }


          .student-resource-table thead th {
            background: #f5f8fc;
            color: #273a51;
            font-size: 12px;
            vertical-align: middle;
            white-space: nowrap;
          }


          .student-resource-table tbody td {
            vertical-align: middle;
            font-size: 12px;
          }


          .resource-subject-code {
            display: inline-block;
            background: #eef2f7;
            border: 1px solid #dce2ea;
            color: #34495e;
            font-size: 10px;
            font-weight: 700;
            padding: 4px 7px;
            margin-bottom: 5px;
          }


          .resource-subject-name {
            color: #24364e;
            font-weight: 700;
          }


          .resource-small-text {
            color: #718096;
            font-size: 10px;
            margin-top: 2px;
          }


          .resource-scheme-badge {
            display: inline-block;
            background: #eef7ff;
            border: 1px solid #cfe1ef;
            color: #3b6887;
            padding: 3px 7px;
            font-size: 10px;
          }


          .resource-file-name {
            max-width: 260px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #263b53;
            font-weight: 600;
          }


          .resource-counter {
            display: inline-block;
            min-width: 31px;
            text-align: center;
            margin-right: 8px;
            padding: 4px 8px;
            font-size: 11px;
            font-weight: 700;
            border-radius: 4px;
          }


          .assignment-counter {
            color: #806020;
            background: #fff5e7;
            border: 1px solid #ead3ad;
          }


          .notes-counter {
            color: #365f7d;
            background: #edf7ff;
            border: 1px solid #cfe1ef;
          }


          .resource-empty {
            padding: 45px 20px;
            text-align: center;
            color: #738196;
          }


          .resource-empty-icon {
            font-size: 30px;
            margin-bottom: 7px;
          }


          @media print {

            .no-print {
              display: none !important;
            }


            .student-resource-card,
            .student-resource-filter-card,
            .resource-summary {
              box-shadow: none !important;
            }

          }

        `}

      </style>


      <div className="student-resource-page">


        {/* =====================================================
            HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Academics
            </li>

            <li className="breadcrumb-item active">
              Assignments & Lecture Notes
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              ERROR
          ===================================================== */}

          {error && (

            <div className="alert alert-danger">
              {error}
            </div>

          )}


          {/* =====================================================
              STUDENT DETAILS
          ===================================================== */}

          {!isAdmin &&
            userProfile && (

            <div className="student-profile-strip mb-3">

              <div className="row">


                <div className="col-xl-3 col-md-6 mb-2">

                  <div className="profile-label">
                    Student
                  </div>

                  <div className="profile-value">

                    {userProfile.name ||

                     userProfile.studentName ||

                     userProfile.fullName ||

                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="profile-label">
                    Roll Number
                  </div>

                  <div className="profile-value">

                    {userProfile.rollNumber ||
                     userProfile.rollNo ||
                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="profile-label">
                    Course / Branch
                  </div>

                  <div className="profile-value">

                    {userProfile.branchName ||

                     userProfile.courseName ||

                     "-"}

                  </div>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <div className="profile-label">
                    Semester / Year
                  </div>

                  <div className="profile-value">

                    {getStudentSchemeValue(
                      userProfile
                    ) || "-"}

                  </div>

                </div>


                <div className="col-xl-3 col-md-6 mb-2">

                  <div className="profile-label">
                    Department
                  </div>

                  <div className="profile-value">

                    {userProfile.departmentName ||
                     "-"}

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              ADMIN FILTERS
          ===================================================== */}

          {isAdmin && (

            <div className="student-resource-filter-card mb-3 no-print">


              <div className="student-resource-filter-header">

                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

                  <div>

                    <div className="resource-filter-title">
                      Search & Filter Resources
                    </div>

                    <div className="resource-filter-subtitle">

                      Assignment and lecture-note resources by academic hierarchy.

                    </div>

                  </div>


                  <div>

                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary me-2"
                      disabled={
                        loading
                      }
                      onClick={() =>
                        loadAllData(
                          userProfile,
                          true
                        )
                      }
                    >

                      {loading
                        ? "Refreshing..."
                        : "Refresh"
                      }

                    </button>


                    <button
                      type="button"
                      className="btn btn-sm btn-light border"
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


                  {/* SEARCH */}

                  <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                    <label className="resource-label">
                      Search
                    </label>

                    <input
                      type="text"
                      className="form-control resource-control"
                      placeholder="Search subject, file, faculty, branch..."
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


                  {/* COLLEGE */}

                  <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                    <label className="resource-label">
                      College
                    </label>

                    <select
                      className="form-control resource-control"
                      name="collegeId"
                      value={
                        filters.collegeId
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Colleges
                      </option>


                      {colleges

                        .slice()

                        .sort(
                          (a, b) =>
                            clean(
                              a.name
                            ).localeCompare(
                              clean(
                                b.name
                              )
                            )
                        )

                        .map(
                          item => (

                            <option
                              key={
                                item.id
                              }
                              value={
                                item.id
                              }
                            >
                              {item.name ||
                               item.collegeName ||
                               item.id}
                            </option>

                          )
                        )}

                    </select>

                  </div>


                  {/* DEPARTMENT */}

                  <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                    <label className="resource-label">
                      Department
                    </label>

                    <select
                      className="form-control resource-control"
                      name="departmentId"
                      value={
                        filters.departmentId
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Departments
                      </option>


                      {filteredDepartments.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >

                            {item.name ||
                             item.departmentName ||
                             item.id}

                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* BRANCH */}

                  <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                    <label className="resource-label">
                      Branch / Course
                    </label>

                    <select
                      className="form-control resource-control"
                      name="branchId"
                      value={
                        filters.branchId
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Branches
                      </option>


                      {filteredBranches.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >

                            {item.name ||
                             item.branchName ||
                             item.id}

                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* SEMESTER */}

                  <div className="col-xl-2 col-lg-2 col-md-6 mb-3">

                    <label className="resource-label">
                      Semester / Year
                    </label>

                    <select
                      className="form-control resource-control"
                      name="schemeKey"
                      value={
                        filters.schemeKey
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Semester / Year
                      </option>


                      {schemeOptions.map(
                        item => (

                          <option
                            key={
                              item.key
                            }
                            value={
                              item.key
                            }
                          >

                            {same(
                              item.schemeType,
                              "year"
                            )
                              ? "Year"
                              : "Semester"
                            }

                            {" "}

                            {item.schemeValue}

                          </option>

                        )
                      )}

                    </select>

                  </div>

                </div>


                <div className="row">


                  {/* SUBJECT */}

                  <div className="col-xl-6 col-lg-6 col-md-6 mb-2">

                    <label className="resource-label">
                      Subject
                    </label>

                    <select
                      className="form-control resource-control"
                      name="subjectKey"
                      value={
                        filters.subjectKey
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Subjects
                      </option>


                      {subjectOptions.map(
                        item => (

                          <option
                            key={
                              item.key
                            }
                            value={
                              item.key
                            }
                          >

                            {item.subjectCode
                              ? `${item.subjectCode} - `
                              : ""
                            }

                            {item.subjectName}

                          </option>

                        )
                      )}

                    </select>

                  </div>


                  {/* FACULTY */}

                  <div className="col-xl-6 col-lg-6 col-md-6 mb-2">

                    <label className="resource-label">
                      Faculty
                    </label>

                    <select
                      className="form-control resource-control"
                      name="facultyKey"
                      value={
                        filters.facultyKey
                      }
                      onChange={
                        handleFilterChange
                      }
                    >

                      <option value="">
                        All Faculty
                      </option>


                      {facultyOptions.map(
                        item => (

                          <option
                            key={
                              item.key
                            }
                            value={
                              item.key
                            }
                          >

                            {item.facultyName ||
                             "Faculty"}

                            {item.facultyCode
                              ? ` (${item.facultyCode})`
                              : ""
                            }

                          </option>

                        )
                      )}

                    </select>

                  </div>

                </div>


                {/* DEBUG / COUNTS */}

                <div className="small text-muted mt-2">

                  Colleges:{" "}
                  <strong>
                    {colleges.length}
                  </strong>

                  {" | "}

                  Departments:{" "}
                  <strong>
                    {filteredDepartments.length}
                  </strong>

                  {" | "}

                  Branches:{" "}
                  <strong>
                    {filteredBranches.length}
                  </strong>

                  {" | "}

                  Semester/Year:{" "}
                  <strong>
                    {schemeOptions.length}
                  </strong>

                  {" | "}

                  Subjects:{" "}
                  <strong>
                    {subjectOptions.length}
                  </strong>

                  {" | "}

                  Faculty:{" "}
                  <strong>
                    {facultyOptions.length}
                  </strong>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              STUDENT SEARCH
          ===================================================== */}

          {!isAdmin && (

            <div className="card student-resource-card mb-3 no-print">

              <div className="card-body">

                <div className="row align-items-end">

                  <div className="col-xl-9 col-lg-9 col-md-8 mb-2">

                    <label className="resource-label">
                      Search My Resources
                    </label>

                    <input
                      type="text"
                      className="form-control resource-control"
                      placeholder="Search subject, file or faculty..."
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


                  <div className="col-xl-3 col-lg-3 col-md-4 mb-2">

                    <button
                      type="button"
                      className="btn btn-outline-primary w-100"
                      style={{
                        minHeight:
                          "39px"
                      }}
                      onClick={() =>
                        loadAllData(
                          userProfile,
                          false
                        )
                      }
                      disabled={
                        loading
                      }
                    >
                      Refresh Resources
                    </button>

                  </div>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              SUMMARY
          ===================================================== */}

          <div className="row">


            <div className="col-xl-3 col-md-6 mb-3">

              <div className="resource-summary summary-assignment">

                <small>
                  Assignments
                </small>

                <div className="resource-summary-value">

                  {summary.assignments}

                </div>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-3">

              <div className="resource-summary summary-notes">

                <small>
                  Lecture Notes
                </small>

                <div className="resource-summary-value">

                  {summary.notes}

                </div>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-3">

              <div className="resource-summary summary-subject">

                <small>
                  Assignment Subjects
                </small>

                <div className="resource-summary-value">

                  {summary.assignmentSubjects}

                </div>

              </div>

            </div>


            <div className="col-xl-3 col-md-6 mb-3">

              <div className="resource-summary summary-subject">

                <small>
                  Notes Subjects
                </small>

                <div className="resource-summary-value">

                  {summary.noteSubjects}

                </div>

              </div>

            </div>

          </div>


          {/* =====================================================
              ASSIGNMENTS
          ===================================================== */}

          <ResourceTable

            title="Assignments"

            type="assignment"

            resources={
              filteredAssignments
            }

            subtitle={

              isAdmin

                ? "Uploaded assignments matching the selected academic filters."

                : `Assignments available for your ${
                    getStudentSchemeType(
                      userProfile
                    ) ||
                    "Semester"
                  } ${
                    getStudentSchemeValue(
                      userProfile
                    )
                  }.`

            }

          />


          {/* =====================================================
              LECTURE NOTES
          ===================================================== */}

          <ResourceTable

            title="Lecture Notes"

            type="notes"

            resources={
              filteredLectureNotes
            }

            subtitle={

              isAdmin

                ? "Uploaded lecture notes matching the selected academic filters."

                : `Lecture notes available for your ${
                    getStudentSchemeType(
                      userProfile
                    ) ||
                    "Semester"
                  } ${
                    getStudentSchemeValue(
                      userProfile
                    )
                  }.`

            }

          />


        </div>

      </div>

    </div>

  );

};


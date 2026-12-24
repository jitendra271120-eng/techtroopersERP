import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  collection,
  getDoc,
  getDocs,
  query,
  where,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
} from "../firebase/firebase";

/* Excel */
import * as XLSX from "xlsx";

/* PDF */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import {
  usePagePermissions,
} from "../hooks/usePagePermissions";


/* ============================================================
   NORMALIZE ROLE
============================================================ */

const normalizeRole = (
  value
) => {

  return String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      /[\s_-]/g,
      ""
    );

};


/* ============================================================
   COMPONENT
============================================================ */

const AdminAddBranchPage = () => {


  /* ============================================================
     PERMISSIONS

     activeRole is the role currently selected
     from the top ERP navbar.
  ============================================================ */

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

    canExport,

  } = usePagePermissions();


  /* ============================================================
     SUPER ADMIN

     Only selected activeRole matters.
  ============================================================ */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) ===
    "superadmin";


  /* ============================================================
     CURRENT ERP USER
  ============================================================ */

  const [
    currentERPUser,
    setCurrentERPUser,
  ] = useState(null);


  const [
    currentUserLoading,
    setCurrentUserLoading,
  ] = useState(true);


  const [
    scopeError,
    setScopeError,
  ] = useState("");


  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";


  /* ============================================================
     STATES
  ============================================================ */

  const [
    colleges,
    setColleges,
  ] = useState([]);


  const [
    allDepartments,
    setAllDepartments,
  ] = useState([]);


  const [
    filteredDepartments,
    setFilteredDepartments,
  ] = useState([]);


  const [
    branches,
    setBranches,
  ] = useState([]);


  const [
    sessionsMap,
    setSessionsMap,
  ] = useState({});


  /* ============================================================
     SCHEME
  ============================================================ */

  const [
    schemeType,
    setSchemeType,
  ] = useState("");


  const [
    schemeValues,
    setSchemeValues,
  ] = useState([]);


  const [
    selectedScheme,
    setSelectedScheme,
  ] = useState("");


  /* ============================================================
     FORM
  ============================================================ */

  const [
    collegeId,
    setCollegeId,
  ] = useState("");


  const [
    departmentId,
    setDepartmentId,
  ] = useState("");


  const [
    branchName,
    setBranchName,
  ] = useState("");


  const [
    branchCode,
    setBranchCode,
  ] = useState("");


  const [
    session,
    setSession,
  ] = useState("");


  const [
    sections,
    setSections,
  ] = useState([
    "A",
  ]);


  /* ============================================================
     EDIT
  ============================================================ */

  const [
    editId,
    setEditId,
  ] = useState(null);


  const [
    editSessionId,
    setEditSessionId,
  ] = useState(null);


  const [
    showModal,
    setShowModal,
  ] = useState(false);


  /* ============================================================
     SORT / SEARCH
  ============================================================ */

  const [
    sortOrder,
    setSortOrder,
  ] = useState("");


  const [
    searchTerm,
    setSearchTerm,
  ] = useState("");


  const [
    dataLoading,
    setDataLoading,
  ] = useState(false);


  const [
    saving,
    setSaving,
  ] = useState(false);


  /* ============================================================
     LOAD CURRENT ERP USER
  ============================================================ */

  useEffect(() => {


    const unsubscribe =
      onAuthStateChanged(

        auth,

        async (
          firebaseUser
        ) => {


          setCurrentUserLoading(
            true
          );


          setScopeError(
            ""
          );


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


            /* ==================================================
               users/{uid}
            ================================================== */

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

                ...directSnapshot.data(),

              };

            }


            /* ==================================================
               EMAIL FALLBACK
            ================================================== */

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


              const userSnapshot =
                await getDocs(
                  userQuery
                );


              if (
                !userSnapshot.empty
              ) {

                userData = {

                  id:
                    userSnapshot.docs[
                      0
                    ].id,

                  ...userSnapshot.docs[
                    0
                  ].data(),

                };

              }

            }


            setCurrentERPUser(
              userData
            );


          } catch (error) {


            console.error(
              "Current ERP user:",
              error
            );


            setCurrentERPUser(
              null
            );


            setScopeError(
              "Unable to determine logged-in user's college."
            );


          } finally {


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


  /* ============================================================
     INITIAL DATA

     Reload whenever active role changes because
     college scope may change.
  ============================================================ */

  useEffect(() => {


    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {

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

      setAllDepartments([]);

      setBranches([]);

      setSessionsMap({});


      return;

    }


    loadPageData();


  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     FORCE OWN COLLEGE FOR NON SUPER ADMIN
  ============================================================ */

  useEffect(() => {


    if (
      currentUserLoading
    ) {

      return;

    }


    if (
      isSuperAdmin
    ) {

      setScopeError(
        ""
      );


      return;

    }


    if (
      !currentUserCollegeId
    ) {


      setCollegeId(
        ""
      );


      return;

    }


    setCollegeId(
      currentUserCollegeId
    );


    setScopeError(
      ""
    );


  }, [
    isSuperAdmin,
    currentUserCollegeId,
    currentUserLoading,
  ]);


  /* ============================================================
     LOAD PAGE DATA
  ============================================================ */

  const loadPageData =
    async () => {


      try {


        setDataLoading(
          true
        );


        await Promise.all([

          fetchColleges(),

          fetchDepartments(),

          fetchBranches(),

        ]);


      } catch (error) {


        console.error(
          "Branch page loading:",
          error
        );


      } finally {


        setDataLoading(
          false
        );


      }

    };


  /* ============================================================
     FETCH COLLEGES

     SUPER ADMIN:
     all

     OTHER:
     own college only
  ============================================================ */

  const fetchColleges =
    async () => {


      try {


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


          setColleges(

            snapshot.docs.map(
              (
                item
              ) => ({

                id:
                  item.id,

                ...item.data(),

              })
            )

          );


          return;

        }


        if (
          !currentUserCollegeId
        ) {


          setColleges([]);

          return;

        }


        const collegeSnapshot =
          await getDoc(

            doc(
              db,
              "colleges",
              currentUserCollegeId
            )

          );


        if (
          collegeSnapshot.exists()
        ) {


          setColleges([

            {

              id:
                collegeSnapshot.id,

              ...collegeSnapshot.data(),

            },

          ]);


          return;

        }


        /* Fallback */

        const allSnapshot =
          await getDocs(

            collection(
              db,
              "colleges"
            )

          );


        const match =
          allSnapshot.docs

            .map(
              (
                item
              ) => ({

                id:
                  item.id,

                ...item.data(),

              })
            )

            .find(
              (
                college
              ) =>

                college.id ===
                  currentUserCollegeId ||

                college.code ===
                  currentUserCollegeId ||

                college.collegeId ===
                  currentUserCollegeId

            );


        setColleges(
          match
            ? [match]
            : []
        );


      } catch (error) {


        console.error(
          "Fetch colleges:",
          error
        );


        setColleges([]);


      }

    };


  /* ============================================================
     FETCH DEPARTMENTS

     SUPER ADMIN:
     all

     OTHER:
     own college only
  ============================================================ */

  const fetchDepartments =
    async () => {


      try {


        let snapshot;


        if (
          isSuperAdmin
        ) {


          snapshot =
            await getDocs(

              collection(
                db,
                "departments"
              )

            );


        } else {


          if (
            !currentUserCollegeId
          ) {


            setAllDepartments([]);

            return;

          }


          const departmentQuery =
            query(

              collection(
                db,
                "departments"
              ),

              where(
                "collegeId",
                "==",
                currentUserCollegeId
              )

            );


          snapshot =
            await getDocs(
              departmentQuery
            );


        }


        setAllDepartments(

          snapshot.docs.map(
            (
              item
            ) => ({

              id:
                item.id,

              ...item.data(),

            })
          )

        );


      } catch (error) {


        console.error(
          "Fetch departments:",
          error
        );


        setAllDepartments([]);


      }

    };


  /* ============================================================
     FILTER DEPARTMENTS BY SELECTED COLLEGE
  ============================================================ */

  useEffect(() => {


    if (
      !collegeId
    ) {


      setFilteredDepartments([]);

      return;

    }


    if (
      !isSuperAdmin &&
      collegeId !==
      currentUserCollegeId
    ) {


      setFilteredDepartments([]);

      return;

    }


    const list =
      allDepartments.filter(
        (
          department
        ) =>
          department.collegeId ===
          collegeId
      );


    setFilteredDepartments(
      list
    );


  }, [
    collegeId,
    allDepartments,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     FETCH BRANCHES + SESSIONS

     Non-superAdmin gets own college branches only.
  ============================================================ */

  const fetchBranches =
    async () => {


      if (
        !canView
      ) {

        setBranches([]);

        setSessionsMap({});

        return;

      }


      try {


        let branchSnapshot;


        /* ======================================================
           SUPER ADMIN
        ====================================================== */

        if (
          isSuperAdmin
        ) {


          branchSnapshot =
            await getDocs(

              collection(
                db,
                "branches"
              )

            );


        }


        /* ======================================================
           COLLEGE SCOPED USER
        ====================================================== */

        else {


          if (
            !currentUserCollegeId
          ) {


            setBranches([]);

            setSessionsMap({});

            return;

          }


          const branchQuery =
            query(

              collection(
                db,
                "branches"
              ),

              where(
                "collegeId",
                "==",
                currentUserCollegeId
              )

            );


          branchSnapshot =
            await getDocs(
              branchQuery
            );


        }


        const branchList =
          branchSnapshot.docs.map(
            (
              item
            ) => ({

              id:
                item.id,

              ...item.data(),

            })
          );


        setBranches(
          branchList
        );


        /* ======================================================
           SESSIONS

           Map sessions only for branches this user can see.
        ====================================================== */

        const visibleBranchIds =
          new Set(

            branchList.map(
              (
                branch
              ) =>
                branch.id
            )

          );


        const sessionSnapshot =
          await getDocs(

            collection(
              db,
              "sessions"
            )

          );


        const map = {};


        sessionSnapshot.docs.forEach(
          (
            sessionDocument
          ) => {


            const data =
              sessionDocument.data();


            if (
              !data.branchId ||
              !visibleBranchIds.has(
                data.branchId
              )
            ) {

              return;

            }


            map[
              data.branchId
            ] = {

              id:
                sessionDocument.id,

              session:
                data.session ||
                "",

              schemeType:
                data.schemeType ||
                "",

              schemeValue:
                data.schemeValue ||
                "",

              sections:
                Array.isArray(
                  data.sections
                )
                  ? data.sections
                  : [],

            };


          }
        );


        setSessionsMap(
          map
        );


      } catch (error) {


        console.error(
          "Fetch branches:",
          error
        );


        setBranches([]);

        setSessionsMap({});


      }

    };


  /* ============================================================
     CURRENT USER COLLEGE NAME
  ============================================================ */

  const currentCollegeName =
    useMemo(
      () => {


        if (
          isSuperAdmin
        ) {

          return "All Colleges";

        }


        return (

          colleges.find(
            (
              college
            ) =>
              college.id ===
              currentUserCollegeId
          )?.name ||

          currentERPUser?.collegeName ||

          "-"

        );


      },
      [
        colleges,
        currentUserCollegeId,
        currentERPUser,
        isSuperAdmin,
      ]
    );


  /* ============================================================
     ACCESS CHECK
  ============================================================ */

  const canAccessCollege = (
    targetCollegeId
  ) => {


    if (
      isSuperAdmin
    ) {

      return true;

    }


    return (

      Boolean(
        currentUserCollegeId
      ) &&

      targetCollegeId ===
        currentUserCollegeId

    );

  };


  /* ============================================================
     RESET FORM

     Non-superAdmin keeps their own college.
  ============================================================ */

  const resetForm = () => {


    setEditId(
      null
    );


    setEditSessionId(
      null
    );


    setCollegeId(

      isSuperAdmin

        ? ""

        : currentUserCollegeId

    );


    setDepartmentId(
      ""
    );


    setSchemeType(
      ""
    );


    setSchemeValues(
      []
    );


    setSelectedScheme(
      ""
    );


    setBranchName(
      ""
    );


    setBranchCode(
      ""
    );


    setSession(
      ""
    );


    setSections([
      "A",
    ]);


  };


  /* ============================================================
     OPEN ADD MODAL
  ============================================================ */

  const openAddModal = () => {


    if (
      !canAdd
    ) {


      alert(
        "You do not have Add permission."
      );


      return;

    }


    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {


      alert(
        "No college is assigned to your ERP account."
      );


      return;

    }


    resetForm();


    if (
      !isSuperAdmin
    ) {

      setCollegeId(
        currentUserCollegeId
      );

    }


    setShowModal(
      true
    );


  };


  /* ============================================================
     OPEN EDIT
  ============================================================ */

  const openEditModal = (
    branch
  ) => {


    if (
      !canEdit
    ) {


      alert(
        "You do not have Edit permission."
      );


      return;

    }


    if (
      !canAccessCollege(
        branch.collegeId
      )
    ) {


      alert(
        "You cannot edit another college's branch."
      );


      return;

    }


    setEditId(
      branch.id
    );


    setCollegeId(
      branch.collegeId ||
      ""
    );


    setDepartmentId(
      branch.departmentId ||
      ""
    );


    setBranchName(
      branch.name ||
      ""
    );


    setBranchCode(
      branch.code ||
      ""
    );


    /* ======================================================
       DEPARTMENT SCHEME
    ====================================================== */

    const department =
      allDepartments.find(
        (
          item
        ) =>
          item.id ===
          branch.departmentId
      );


    if (
      department
    ) {


      setSchemeType(
        department.schemeType ||
        ""
      );


      setSchemeValues(
        department.schemeValues ||
        []
      );


    } else {


      setSchemeType(
        ""
      );


      setSchemeValues(
        []
      );


    }


    /* ======================================================
       SESSION
    ====================================================== */

    const branchSession =
      sessionsMap[
        branch.id
      ];


    if (
      branchSession
    ) {


      setSession(
        branchSession.session ||
        ""
      );


      setSelectedScheme(
        branchSession.schemeValue ||
        ""
      );


      setSections(

        branchSession.sections?.length

          ? branchSession.sections

          : [
              "A",
            ]

      );


      setEditSessionId(
        branchSession.id
      );


    } else {


      setSession(
        ""
      );


      setSelectedScheme(
        ""
      );


      setSections([
        "A",
      ]);


      setEditSessionId(
        null
      );


    }


    setShowModal(
      true
    );


  };


  /* ============================================================
     CLOSE MODAL IF PERMISSION CHANGES
  ============================================================ */

  useEffect(() => {


    if (
      showModal &&
      editId &&
      !canEdit
    ) {


      setShowModal(
        false
      );


      resetForm();

    }


    if (
      showModal &&
      !editId &&
      !canAdd
    ) {


      setShowModal(
        false
      );


      resetForm();

    }


  }, [
    canAdd,
    canEdit,
    activeRole,
  ]);


  /* ============================================================
     SECTIONS
  ============================================================ */

  const addSection = () => {


    const allowed =
      editId
        ? canEdit
        : canAdd;


    if (
      !allowed
    ) {

      return;

    }


    const nextSection =
      String.fromCharCode(
        65 +
        sections.length
      );


    setSections([

      ...sections,

      nextSection,

    ]);


  };


  const updateSection = (
    index,
    value
  ) => {


    const allowed =
      editId
        ? canEdit
        : canAdd;


    if (
      !allowed
    ) {

      return;

    }


    const updatedSections =
      [
        ...sections,
      ];


    updatedSections[
      index
    ] =
      value.toUpperCase();


    setSections(
      updatedSections
    );


  };


  const removeSection = (
    index
  ) => {


    const allowed =
      editId
        ? canEdit
        : canAdd;


    if (
      !allowed
    ) {

      return;

    }


    if (
      sections.length ===
      1
    ) {


      alert(
        "At least one section is required."
      );


      return;

    }


    setSections(

      sections.filter(
        (
          _,
          currentIndex
        ) =>
          currentIndex !==
          index
      )

    );


  };


  /* ============================================================
     SAVE / UPDATE
  ============================================================ */

  const handleSubmit =
    async (
      event
    ) => {


      event.preventDefault();


      const editing =
        Boolean(
          editId
        );


      /* ========================================================
         PERMISSION
      ======================================================== */

      if (
        editing &&
        !canEdit
      ) {


        alert(
          "You do not have Edit permission."
        );


        return;

      }


      if (
        !editing &&
        !canAdd
      ) {


        alert(
          "You do not have Add permission."
        );


        return;

      }


      /* ========================================================
         COLLEGE SCOPE
      ======================================================== */

      if (
        !canAccessCollege(
          collegeId
        )
      ) {


        alert(
          "You cannot manage a branch for another college."
        );


        return;

      }


      /* ========================================================
         VALIDATION
      ======================================================== */

      if (
        !collegeId ||
        !departmentId ||
        !branchName.trim() ||
        !branchCode.trim() ||
        !session.trim()
      ) {


        alert(
          "All fields are required."
        );


        return;

      }


      const selectedDepartment =
        allDepartments.find(
          (
            department
          ) =>
            department.id ===
            departmentId
        );


      if (
        !selectedDepartment ||
        selectedDepartment.collegeId !==
        collegeId
      ) {


        alert(
          "Invalid department selected."
        );


        return;

      }


      const cleanSections =
        sections

          .map(
            (
              section
            ) =>
              section
                .trim()
                .toUpperCase()
          )

          .filter(
            Boolean
          );


      if (
        !cleanSections.length
      ) {


        alert(
          "At least one section is required."
        );


        return;

      }


      if (
        new Set(
          cleanSections
        ).size !==
        cleanSections.length
      ) {


        alert(
          "Duplicate sections are not allowed."
        );


        return;

      }


      try {


        setSaving(
          true
        );


        /* ======================================================
           UPDATE
        ====================================================== */

        if (
          editing
        ) {


          await updateDoc(

            doc(
              db,
              "branches",
              editId
            ),

            {

              collegeId,

              departmentId,

              name:
                branchName.trim(),

              code:
                branchCode
                  .trim()
                  .toUpperCase(),

              updatedAt:
                serverTimestamp(),

            }

          );


          /* ====================================================
             UPDATE SESSION
          ==================================================== */

          if (
            editSessionId
          ) {


            const sessionUpdateData = {

              session:
                session.trim(),

              sections:
                cleanSections,

              updatedAt:
                serverTimestamp(),

            };


            if (
              schemeType
            ) {

              sessionUpdateData.schemeType =
                schemeType;

            }


            if (
              selectedScheme
            ) {

              sessionUpdateData.schemeValue =
                selectedScheme;

            }


            await updateDoc(

              doc(
                db,
                "sessions",
                editSessionId
              ),

              sessionUpdateData

            );


          }


          /* ====================================================
             CREATE SESSION IF MISSING
          ==================================================== */

          else {


            const sessionData = {

              branchId:
                editId,

              session:
                session.trim(),

              sections:
                cleanSections,

              createdAt:
                serverTimestamp(),

            };


            if (
              schemeType
            ) {

              sessionData.schemeType =
                schemeType;

            }


            if (
              selectedScheme
            ) {

              sessionData.schemeValue =
                selectedScheme;

            }


            await addDoc(

              collection(
                db,
                "sessions"
              ),

              sessionData

            );


          }


        }


        /* ======================================================
           CREATE
        ====================================================== */

        else {


          /* ====================================================
             DUPLICATE BRANCH CODE IN SAME COLLEGE/DEPARTMENT
          ==================================================== */

          const duplicateQuery =
            query(

              collection(
                db,
                "branches"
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
                "code",
                "==",
                branchCode
                  .trim()
                  .toUpperCase()
              )

            );


          const duplicateSnapshot =
            await getDocs(
              duplicateQuery
            );


          if (
            !duplicateSnapshot.empty
          ) {


            alert(
              "Branch code already exists in this department."
            );


            return;

          }


          const branchRef =
            await addDoc(

              collection(
                db,
                "branches"
              ),

              {

                collegeId,

                departmentId,

                name:
                  branchName.trim(),

                code:
                  branchCode
                    .trim()
                    .toUpperCase(),

                createdBy:
                  auth.currentUser?.uid ||
                  "",

                createdAt:
                  serverTimestamp(),

              }

            );


          const sessionData = {

            branchId:
              branchRef.id,

            session:
              session.trim(),

            sections:
              cleanSections,

            createdAt:
              serverTimestamp(),

          };


          if (
            schemeType
          ) {

            sessionData.schemeType =
              schemeType;

          }


          if (
            selectedScheme
          ) {

            sessionData.schemeValue =
              selectedScheme;

          }


          await addDoc(

            collection(
              db,
              "sessions"
            ),

            sessionData

          );


        }


        setShowModal(
          false
        );


        resetForm();


        await fetchBranches();


        alert(

          editing

            ? "Branch updated successfully."

            : "Branch created successfully."

        );


      } catch (error) {


        console.error(
          "Branch operation failed:",
          error
        );


        alert(
          error.message ||
          "Operation failed."
        );


      } finally {


        setSaving(
          false
        );


      }

    };


  /* ============================================================
     DELETE BRANCH
  ============================================================ */

  const handleDelete =
    async (
      branch
    ) => {


      if (
        !canDelete
      ) {


        alert(
          "You do not have Delete permission."
        );


        return;

      }


      if (
        !canAccessCollege(
          branch.collegeId
        )
      ) {


        alert(
          "You cannot delete another college's branch."
        );


        return;

      }


      if (
        !window.confirm(
          `Delete branch "${branch.name}" permanently?`
        )
      ) {

        return;

      }


      try {


        /* ======================================================
           DELETE SESSION DOCUMENTS
        ====================================================== */

        const sessionQuery =
          query(

            collection(
              db,
              "sessions"
            ),

            where(
              "branchId",
              "==",
              branch.id
            )

          );


        const snapshot =
          await getDocs(
            sessionQuery
          );


        for (
          const sessionDocument
          of snapshot.docs
        ) {


          await deleteDoc(

            doc(
              db,
              "sessions",
              sessionDocument.id
            )

          );


        }


        /* ======================================================
           DELETE BRANCH
        ====================================================== */

        await deleteDoc(

          doc(
            db,
            "branches",
            branch.id
          )

        );


        await fetchBranches();


        alert(
          "Branch deleted successfully."
        );


      } catch (error) {


        console.error(
          "Delete failed:",
          error
        );


        alert(
          error.message ||
          "Delete operation failed."
        );


      }

    };


  /* ============================================================
     HELPERS
  ============================================================ */

  const getCollegeName = (
    id
  ) => {


    return (

      colleges.find(
        (
          college
        ) =>
          college.id ===
          id
      )?.name ||

      (
        !isSuperAdmin &&
        id ===
        currentUserCollegeId

          ? currentERPUser
              ?.collegeName

          : null
      ) ||

      "-"

    );


  };


  const getDeptName = (
    id
  ) => {


    return (

      allDepartments.find(
        (
          department
        ) =>
          department.id ===
          id
      )?.name ||

      "-"

    );


  };


  /* ============================================================
     VISIBLE BRANCHES

     Extra college safety filter.
  ============================================================ */

  const visibleBranches =
    useMemo(
      () => {


        return branches.filter(
          (
            branch
          ) =>

            isSuperAdmin ||

            (
              currentUserCollegeId &&
              branch.collegeId ===
              currentUserCollegeId
            )

        );


      },
      [
        branches,
        isSuperAdmin,
        currentUserCollegeId,
      ]
    );


  /* ============================================================
     SEARCH
  ============================================================ */

  const searchedBranches =
    useMemo(
      () => {


        const keyword =
          searchTerm
            .toLowerCase()
            .trim();


        if (
          !keyword
        ) {

          return visibleBranches;

        }


        return visibleBranches.filter(
          (
            branch
          ) => {


            const college =
              getCollegeName(
                branch.collegeId
              )
                .toLowerCase();


            const department =
              getDeptName(
                branch.departmentId
              )
                .toLowerCase();


            const branchNameValue =
              (
                branch.name ||
                ""
              )
                .toLowerCase();


            const branchCodeValue =
              (
                branch.code ||
                ""
              )
                .toLowerCase();


            const sessionValue =
              (
                sessionsMap[
                  branch.id
                ]?.session ||
                ""
              )
                .toLowerCase();


            const sectionsValue =
              (
                sessionsMap[
                  branch.id
                ]?.sections?.join(
                  " "
                ) ||
                ""
              )
                .toLowerCase();


            return (

              college.includes(
                keyword
              ) ||

              department.includes(
                keyword
              ) ||

              branchNameValue.includes(
                keyword
              ) ||

              branchCodeValue.includes(
                keyword
              ) ||

              sessionValue.includes(
                keyword
              ) ||

              sectionsValue.includes(
                keyword
              )

            );


          }
        );


      },
      [
        visibleBranches,
        searchTerm,
        colleges,
        allDepartments,
        sessionsMap,
      ]
    );


  /* ============================================================
     SORT
  ============================================================ */

  const sortedBranches =
    useMemo(
      () => {


        const list =
          [
            ...searchedBranches,
          ];


        if (
          sortOrder ===
          "asc"
        ) {


          list.sort(
            (
              a,
              b
            ) =>

              (
                a.name ||
                ""
              ).localeCompare(

                b.name ||
                "",

                undefined,

                {
                  sensitivity:
                    "base",
                }

              )
          );


        }


        if (
          sortOrder ===
          "desc"
        ) {


          list.sort(
            (
              a,
              b
            ) =>

              (
                b.name ||
                ""
              ).localeCompare(

                a.name ||
                "",

                undefined,

                {
                  sensitivity:
                    "base",
                }

              )
          );


        }


        return list;


      },
      [
        searchedBranches,
        sortOrder,
      ]
    );


  /* ============================================================
     EXPORT DATA
  ============================================================ */

  const getExportData = () => {


    return sortedBranches.map(
      (
        branch,
        index
      ) => ({

        "S.No":
          index + 1,

        College:
          getCollegeName(
            branch.collegeId
          ),

        Department:
          getDeptName(
            branch.departmentId
          ),

        Branch:
          branch.name ||
          "-",

        Code:
          branch.code ||
          "-",

        Session:
          sessionsMap[
            branch.id
          ]?.session ||
          "-",

        Sections:
          sessionsMap[
            branch.id
          ]?.sections?.join(
            ", "
          ) ||
          "-",

      })
    );


  };


  /* ============================================================
     EXPORT EXCEL
  ============================================================ */

  const exportExcel = () => {


    if (
      !canExport
    ) {


      alert(
        "You do not have Export permission."
      );


      return;

    }


    if (
      !sortedBranches.length
    ) {


      alert(
        "No branch data available to export."
      );


      return;

    }


    const exportData =
      getExportData();


    const worksheet =
      XLSX.utils.json_to_sheet(
        exportData
      );


    worksheet[
      "!cols"
    ] = [

      {
        wch: 8,
      },

      {
        wch: 30,
      },

      {
        wch: 30,
      },

      {
        wch: 35,
      },

      {
        wch: 15,
      },

      {
        wch: 15,
      },

      {
        wch: 20,
      },

    ];


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(

      workbook,

      worksheet,

      "Branches"

    );


    XLSX.writeFile(

      workbook,

      isSuperAdmin

        ? "Branch_List.xlsx"

        : `Branch_List_${currentCollegeName.replace(
            /\s+/g,
            "_"
          )}.xlsx`

    );


  };


  /* ============================================================
     EXPORT PDF
  ============================================================ */

  const exportPDF = () => {


    if (
      !canExport
    ) {


      alert(
        "You do not have Export permission."
      );


      return;

    }


    if (
      !sortedBranches.length
    ) {


      alert(
        "No branch data available to export."
      );


      return;

    }


    const pdf =
      new jsPDF({

        orientation:
          "landscape",

        unit:
          "mm",

        format:
          "a4",

      });


    pdf.setFontSize(
      16
    );


    pdf.text(

      isSuperAdmin

        ? "Branch List"

        : `Branch List - ${currentCollegeName}`,

      14,

      15

    );


    pdf.setFontSize(
      9
    );


    pdf.text(

      `Generated: ${new Date().toLocaleDateString()}`,

      14,

      21

    );


    const tableData =
      sortedBranches.map(
        (
          branch,
          index
        ) => [

          index + 1,

          getCollegeName(
            branch.collegeId
          ),

          getDeptName(
            branch.departmentId
          ),

          branch.name ||
            "-",

          branch.code ||
            "-",

          sessionsMap[
            branch.id
          ]?.session ||
            "-",

          sessionsMap[
            branch.id
          ]?.sections?.join(
            ", "
          ) ||
            "-",

        ]
      );


    autoTable(
      pdf,
      {

        startY:
          27,

        head: [[

          "S.No",

          "College",

          "Department",

          "Branch",

          "Code",

          "Session",

          "Sections",

        ]],

        body:
          tableData,

        styles: {

          fontSize:
            8,

          cellPadding:
            2,

        },

        headStyles: {

          fontStyle:
            "bold",

        },

        columnStyles: {

          0: {
            cellWidth:
              12,
          },

          4: {
            cellWidth:
              20,
          },

          5: {
            cellWidth:
              25,
          },

          6: {
            cellWidth:
              25,
          },

        },

      }
    );


    pdf.save(

      isSuperAdmin

        ? "Branch_List.pdf"

        : `Branch_List_${currentCollegeName.replace(
            /\s+/g,
            "_"
          )}.pdf`

    );


  };


  /* ============================================================
     SORT / EXPORT
  ============================================================ */

  const handleAction = (
    event
  ) => {


    const value =
      event.target.value;


    if (
      value ===
      "sort-asc"
    ) {


      setSortOrder(
        "asc"
      );


    } else if (
      value ===
      "sort-desc"
    ) {


      setSortOrder(
        "desc"
      );


    } else if (
      value ===
      "sort-reset"
    ) {


      setSortOrder(
        ""
      );


    } else if (
      value ===
      "excel"
    ) {


      exportExcel();


    } else if (
      value ===
      "pdf"
    ) {


      exportPDF();


    }


    event.target.value =
      "";


  };


  /* ============================================================
     PERMISSION / USER LOADING
  ============================================================ */

  if (
    permissionLoading ||
    currentUserLoading
  ) {


    return (

      <div className="container-fluid">


        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Register
            </li>

            <li className="breadcrumb-item active">
              Add Branch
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


  /* ============================================================
     VIEW DENIED
  ============================================================ */

  if (
    !canView
  ) {


    return (

      <div className="container-fluid">


        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Register
            </li>

            <li className="breadcrumb-item active">
              Add Branch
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


  /* ============================================================
     UI
  ============================================================ */

  return (

    <div className="container-fluid">


      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">

            Register

          </li>


          <li className="breadcrumb-item active">

            Add Branch

          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {/* ======================================================
            COLLEGE SCOPE
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Showing branch data only for{" "}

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


        <div className="row gutters">


          <div className="col-12">


            <div className="card">


              {/* =================================================
                  HEADER
              ================================================= */}

              <div className="card-header">


                <div className="row align-items-center w-100">


                  <div className="col-xl-4 col-lg-4 col-md-12 col-sm-12 col-12 mb-2 mb-lg-0">


                    <div className="card-title">

                      <u>
                        Branch Manager
                      </u>

                    </div>


                  </div>


                  <div className="col-xl-8 col-lg-8 col-md-12 col-sm-12 col-12">


                    <div className="row">


                      {/* SEARCH */}

                      <div className="col-xl-5 col-lg-5 col-md-5 col-sm-12 col-12 mb-2">


                        <div
                          className="position-relative"
                        >


                          <input

                            type="text"

                            className="form-control"

                            placeholder="Search branch..."

                            value={
                              searchTerm
                            }

                            onChange={(
                              event
                            ) =>
                              setSearchTerm(
                                event.target.value
                              )
                            }

                            style={{
                              paddingRight:
                                searchTerm
                                  ? "35px"
                                  : "12px",
                            }}

                          />


                          {searchTerm && (

                            <button

                              type="button"

                              onClick={() =>
                                setSearchTerm(
                                  ""
                                )
                              }

                              style={{

                                position:
                                  "absolute",

                                right:
                                  "8px",

                                top:
                                  "50%",

                                transform:
                                  "translateY(-50%)",

                                border:
                                  "none",

                                background:
                                  "transparent",

                                fontSize:
                                  "18px",

                                cursor:
                                  "pointer",

                                padding:
                                  "0",

                                lineHeight:
                                  "1",

                              }}

                              title="Clear Search"

                            >

                              ×

                            </button>

                          )}


                        </div>


                      </div>


                      {/* SORT / EXPORT */}

                      <div className="col-xl-4 col-lg-4 col-md-4 col-sm-12 col-12 mb-2">


                        <select

                          className="form-control"

                          defaultValue=""

                          onChange={
                            handleAction
                          }

                        >


                          <option
                            value=""
                            disabled
                          >

                            Sort / Export

                          </option>


                          <optgroup label="Sort by Branch">


                            <option value="sort-asc">

                              Branch A → Z

                            </option>


                            <option value="sort-desc">

                              Branch Z → A

                            </option>


                            <option value="sort-reset">

                              Reset Sorting

                            </option>


                          </optgroup>


                          {canExport && (

                            <optgroup label="Export">


                              <option value="excel">

                                Export Excel

                              </option>


                              <option value="pdf">

                                Export PDF

                              </option>


                            </optgroup>

                          )}


                        </select>


                      </div>


                      {/* ADD */}

                      <div className="col-xl-3 col-lg-3 col-md-3 col-sm-12 col-12 mb-2">


                        {canAdd && (

                          <button

                            type="button"

                            className="btn btn-primary btn-block"

                            onClick={
                              openAddModal
                            }

                            style={{
                              whiteSpace:
                                "nowrap",
                            }}

                          >

                            + Add Branch

                          </button>

                        )}


                      </div>


                    </div>


                  </div>


                </div>


              </div>


              {/* =================================================
                  TABLE
              ================================================= */}

              <div className="card-body">


                {searchTerm && (

                  <div className="mb-2">

                    <small className="text-muted">

                      Showing{" "}

                      <strong>
                        {sortedBranches.length}
                      </strong>

                      {" "}result

                      {
                        sortedBranches.length !==
                        1
                          ? "s"
                          : ""
                      }

                      {" "}for{" "}

                      <strong>
                        "{searchTerm}"
                      </strong>

                    </small>

                  </div>

                )}


                {dataLoading ? (


                  <div className="text-center p-5">

                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="text-muted mt-2">

                      Loading branches...

                    </div>

                  </div>


                ) : (


                  <div
                    className="table-responsive"
                    style={{
                      overflowX:
                        "auto",
                    }}
                  >


                    <table

                      className="table table-bordered table-hover mb-0"

                      style={{
                        minWidth:
                          "900px",
                      }}

                    >


                      <thead className="table-primary">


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
                            Code
                          </th>


                          <th>
                            Session
                          </th>


                          <th>
                            Sections
                          </th>


                          <th
                            style={{
                              minWidth:
                                "160px",
                            }}
                          >

                            Action

                          </th>


                        </tr>


                      </thead>


                      <tbody>


                        {sortedBranches.map(
                          (
                            branch
                          ) => (

                            <tr
                              key={
                                branch.id
                              }
                            >


                              <td>

                                {
                                  getCollegeName(
                                    branch.collegeId
                                  )
                                }

                              </td>


                              <td>

                                {
                                  getDeptName(
                                    branch.departmentId
                                  )
                                }

                              </td>


                              <td>

                                {branch.name}

                              </td>


                              <td>

                                {branch.code}

                              </td>


                              <td>

                                {
                                  sessionsMap[
                                    branch.id
                                  ]?.session ||
                                  "-"
                                }

                              </td>


                              <td>

                                {
                                  sessionsMap[
                                    branch.id
                                  ]?.sections?.join(
                                    ", "
                                  ) ||
                                  "-"
                                }

                              </td>


                              <td>


                                <div className="d-flex flex-wrap">


                                  {canEdit && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-warning mr-2 mb-1"

                                      onClick={() =>
                                        openEditModal(
                                          branch
                                        )
                                      }

                                    >

                                      Edit

                                    </button>

                                  )}


                                  {canDelete && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-danger mb-1"

                                      onClick={() =>
                                        handleDelete(
                                          branch
                                        )
                                      }

                                    >

                                      Delete

                                    </button>

                                  )}


                                  {!canEdit &&
                                    !canDelete && (

                                    <span className="text-muted">

                                      No actions

                                    </span>

                                  )}


                                </div>


                              </td>


                            </tr>

                          )
                        )}


                        {!sortedBranches.length && (

                          <tr>

                            <td
                              colSpan="7"
                              className="text-center p-4"
                            >

                              {
                                searchTerm

                                  ? "No matching branch found"

                                  : "No branches found"
                              }

                            </td>

                          </tr>

                        )}


                      </tbody>


                    </table>


                  </div>


                )}


              </div>


            </div>


          </div>


        </div>


      </div>


      {/* ========================================================
          ADD / EDIT MODAL
      ======================================================== */}

      {showModal && (

        <div

          className="modal fade show d-block"

          style={{

            background:
              "rgba(0,0,0,0.5)",

            overflowY:
              "auto",

          }}

        >


          <div className="modal-dialog modal-lg">


            <form

              className="modal-content"

              onSubmit={
                handleSubmit
              }

            >


              {/* HEADER */}

              <div className="modal-header">


                <h5 className="modal-title">

                  {
                    editId
                      ? "Edit Branch"
                      : "Add Branch"
                  }

                </h5>


                <button

                  type="button"

                  className="close"

                  onClick={() => {

                    setShowModal(
                      false
                    );

                    resetForm();

                  }}

                >

                  <span>
                    ×
                  </span>

                </button>


              </div>


              {/* BODY */}

              <div className="modal-body">


                <div className="row gutters">


                  {/* =================================================
                      COLLEGE

                      SuperAdmin:
                      selectable

                      Others:
                      automatic/read-only
                  ================================================= */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label className="fw-bold">

                        College

                      </label>


                      {isSuperAdmin ? (


                        <select

                          className="form-control"

                          value={
                            collegeId
                          }

                          onChange={(
                            event
                          ) => {


                            setCollegeId(
                              event.target.value
                            );


                            setDepartmentId(
                              ""
                            );


                            setSchemeType(
                              ""
                            );


                            setSchemeValues(
                              []
                            );


                            setSelectedScheme(
                              ""
                            );


                          }}

                        >


                          <option value="">

                            Select College

                          </option>


                          {colleges.map(
                            (
                              college
                            ) => (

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


                      ) : (


                        <input

                          type="text"

                          className="form-control"

                          value={
                            currentCollegeName
                          }

                          readOnly

                        />


                      )}


                    </div>


                  </div>


                  {/* DEPARTMENT */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label className="fw-bold">

                        Department

                      </label>


                      <select

                        className="form-control"

                        value={
                          departmentId
                        }

                        disabled={
                          !collegeId
                        }

                        onChange={(
                          event
                        ) => {


                          const depId =
                            event.target.value;


                          setDepartmentId(
                            depId
                          );


                          setSelectedScheme(
                            ""
                          );


                          const department =
                            filteredDepartments.find(
                              (
                                item
                              ) =>
                                item.id ===
                                depId
                            );


                          if (
                            department
                          ) {


                            setSchemeType(
                              department.schemeType ||
                              ""
                            );


                            setSchemeValues(
                              department.schemeValues ||
                              []
                            );


                          } else {


                            setSchemeType(
                              ""
                            );


                            setSchemeValues(
                              []
                            );


                          }


                        }}

                      >


                        <option value="">

                          Select Department

                        </option>


                        {filteredDepartments.map(
                          (
                            department
                          ) => (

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


                  </div>


                  {/* BRANCH NAME */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label className="fw-bold">

                        Branch Name

                      </label>


                      <input

                        type="text"

                        className="form-control"

                        placeholder="Branch Name"

                        value={
                          branchName
                        }

                        onChange={(
                          event
                        ) =>
                          setBranchName(
                            event.target.value
                          )
                        }

                      />


                    </div>


                  </div>


                  {/* BRANCH CODE */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label className="fw-bold">

                        Branch Code

                      </label>


                      <input

                        type="text"

                        className="form-control"

                        placeholder="Branch Code"

                        value={
                          branchCode
                        }

                        onChange={(
                          event
                        ) =>
                          setBranchCode(

                            event.target.value
                              .toUpperCase()

                          )
                        }

                      />


                    </div>


                  </div>


                  {/* SESSION */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label className="fw-bold">

                        Session

                      </label>


                      <input

                        type="text"

                        className="form-control"

                        placeholder="Session (2024-28)"

                        value={
                          session
                        }

                        onChange={(
                          event
                        ) =>
                          setSession(
                            event.target.value
                          )
                        }

                      />


                    </div>


                  </div>


                </div>


                {/* =================================================
                    SECTIONS
                ================================================= */}

                <div className="form-group">


                  <label className="fw-bold">

                    Sections

                  </label>


                  {sections.map(
                    (
                      section,
                      index
                    ) => (

                      <div

                        key={
                          index
                        }

                        className="row mb-2"

                      >


                        <div className="col-9 col-sm-10">


                          <input

                            type="text"

                            className="form-control"

                            value={
                              section
                            }

                            onChange={(
                              event
                            ) =>
                              updateSection(

                                index,

                                event.target.value

                              )
                            }

                          />


                        </div>


                        <div className="col-3 col-sm-2">


                          <button

                            type="button"

                            className="btn btn-danger btn-block"

                            onClick={() =>
                              removeSection(
                                index
                              )
                            }

                          >

                            ×

                          </button>


                        </div>


                      </div>

                    )
                  )}


                  <button

                    type="button"

                    className="btn btn-sm btn-outline-primary mt-2"

                    onClick={
                      addSection
                    }

                  >

                    + Add Section

                  </button>


                </div>


              </div>


              {/* FOOTER */}

              <div className="modal-footer">


                <div className="d-flex flex-wrap justify-content-end w-100">


                  <button

                    type="button"

                    className="btn btn-secondary mr-2 mb-1"

                    onClick={() => {

                      setShowModal(
                        false
                      );

                      resetForm();

                    }}

                  >

                    Cancel

                  </button>


                  <button

                    type="submit"

                    className="btn btn-primary mb-1"

                    disabled={
                      saving
                    }

                  >

                    {
                      saving

                        ? "Saving..."

                        : editId

                        ? "Update"

                        : "Save"
                    }

                  </button>


                </div>


              </div>


            </form>


          </div>


        </div>

      )}


    </div>

  );

};


export default AdminAddBranchPage;
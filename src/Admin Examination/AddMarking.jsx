import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  query,
  where,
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

const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


const AddMarking = () => {

  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */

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
    canDelete

  } = usePagePermissions();


  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) === "superadmin";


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


  /* =========================================================
     FILTER / FORM
  ========================================================= */

  const [
    collegeId,
    setCollegeId
  ] = useState("");


  const [
    departmentId,
    setDepartmentId
  ] = useState("");


  const [
    branchId,
    setBranchId
  ] = useState("");


  const [
    sessionId,
    setSessionId
  ] = useState("");


  const [
    semesterId,
    setSemesterId
  ] = useState("");


  const [
    schemeType,
    setSchemeType
  ] = useState("");


  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);


  /* =========================================================
     EXAM FIELDS
  ========================================================= */

  const [
    examType,
    setExamType
  ] = useState("");


  const [
    examName,
    setExamName
  ] = useState("");


  const [
    totalMarks,
    setTotalMarks
  ] = useState("");


  /* =========================================================
     EXAM TYPES LIST
  ========================================================= */

  const [
    examTypes,
    setExamTypes
  ] = useState([]);


  const [
    editId,
    setEditId
  ] = useState(null);


  const [
    loading,
    setLoading
  ] = useState(false);


  const [
    saving,
    setSaving
  ] = useState(false);


  /* =========================================================
     CURRENT ERP USER
  ========================================================= */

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


            /*
             * First:
             * users/{uid}
             */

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


            /*
             * Fallback:
             * search by email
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


              const userSnapshot =
                await getDocs(
                  userQuery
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
              "ERP User Error:",
              error
            );


            setCurrentERPUser(
              null
            );


            setScopeError(
              "Unable to determine the logged-in user's ERP profile."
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


  /* =========================================================
     FIND LOGGED-IN USER COLLEGE
  ========================================================= */

  const resolveOwnCollege =
    async () => {

      if (
        !currentUserCollegeKey
      ) {

        return null;

      }


      /*
       * First:
       * treat saved college value as document ID
       */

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
          "Direct College Lookup:",
          error
        );

      }


      /*
       * Fallback:
       * code / collegeCode / name etc.
       */

      const lookupFields = [

        "collegeId",

        "collegeCode",

        "code",

        "name",

        "collegeName"

      ];


      for (
        const field of lookupFields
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
            `College Lookup ${field}:`,
            error
          );

        }

      }


      return null;

    };


  /* =========================================================
     INITIAL PAGE LOAD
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

      setExamTypes([]);

      return;

    }


    if (
      !isSuperAdmin &&
      !currentUserCollegeKey
    ) {

      setScopeError(
        "No college is assigned to your ERP account."
      );


      setColleges([]);

      setDepartments([]);

      setBranches([]);

      setSessions([]);

      setExamTypes([]);


      return;

    }


    initializePage();

  }, [

    permissionLoading,

    currentUserLoading,

    activeRole,

    isSuperAdmin,

    canView,

    currentUserCollegeKey

  ]);


  /* =========================================================
     ROLE CHANGE / EDIT PERMISSION CHANGE
  ========================================================= */

  useEffect(() => {

    if (
      editId &&
      !canEdit
    ) {

      resetExamForm();

    }

  }, [
    activeRole,
    canEdit
  ]);


  /* =========================================================
     INITIALIZE
  ========================================================= */

  const initializePage =
    async () => {

      try {

        setLoading(true);

        setScopeError("");


        /*
         * Reset old role/filter data first.
         */

        resetFullForm();


        /*
         * SUPER ADMIN:
         * load all colleges.
         */

        if (
          isSuperAdmin
        ) {

          const collegeSnapshot =
            await getDocs(

              collection(
                db,
                "colleges"
              )

            );


          const list =
            collegeSnapshot.docs.map(
              item => ({

                id:
                  item.id,

                ...item.data()

              })
            );


          setColleges(
            list
          );


          setScopedCollegeId(
            ""
          );


          return;

        }


        /*
         * ALL OTHER ROLES:
         * resolve only their assigned college.
         */

        const ownCollege =
          await resolveOwnCollege();


        if (!ownCollege) {

          setScopeError(
            "Your assigned college could not be matched with the Colleges master."
          );


          setScopedCollegeId(
            ""
          );


          return;

        }


        setColleges([
          ownCollege
        ]);


        setScopedCollegeId(
          ownCollege.id
        );


        setCollegeId(
          ownCollege.id
        );


        await fetchDepartments(
          ownCollege.id
        );

      } catch (error) {

        console.error(
          "Initialization Error:",
          error
        );


        setScopeError(
          error.message ||
          "Unable to load marking system."
        );

      } finally {

        setLoading(false);

      }

    };


  /* =========================================================
     COLLEGE SECURITY
  ========================================================= */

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


  /* =========================================================
     FETCH DEPARTMENTS
  ========================================================= */

  const fetchDepartments =
    async targetCollegeId => {

      if (
        !targetCollegeId
      ) {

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

        const q =
          query(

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


        const snapshot =
          await getDocs(q);


        const list =
          snapshot.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        setDepartments(
          list
        );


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
     FETCH BRANCHES
  ========================================================= */

  const fetchBranches =
    async targetDepartmentId => {

      if (
        !targetDepartmentId
      ) {

        setBranches([]);

        return [];

      }


      try {

        const selectedDepartment =
          departments.find(
            item =>
              item.id ===
              targetDepartmentId
          );


        if (
          !selectedDepartment
        ) {

          setBranches([]);

          return [];

        }


        setSchemeType(
          selectedDepartment.schemeType ||
          ""
        );


        setSchemeValues(

          Array.isArray(
            selectedDepartment.schemeValues
          )

            ? selectedDepartment.schemeValues

            : []

        );


        const q =
          query(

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


        const snapshot =
          await getDocs(q);


        let list =
          snapshot.docs.map(
            item => ({

              id:
                item.id,

              ...item.data()

            })
          );


        /*
         * Extra college protection.
         */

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


        setBranches(
          list
        );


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
     FETCH SESSIONS
  ========================================================= */

  const loadSessions =
    async targetBranchId => {

      if (
        !targetBranchId
      ) {

        setSessions([]);

        return [];

      }


      try {

        const q =
          query(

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


        const snapshot =
          await getDocs(q);


        const uniqueSessions = [

          ...new Set(

            snapshot.docs

              .map(
                item =>
                  item.data().session
              )

              .filter(Boolean)

          )

        ];


        setSessions(
          uniqueSessions
        );


        return uniqueSessions;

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
     COLLEGE CHANGE
  ========================================================= */

  const handleCollegeChange =
    async value => {

      /*
       * Only current active SuperAdmin
       * can change college.
       */

      if (
        !isSuperAdmin
      ) {

        return;

      }


      setCollegeId(
        value
      );


      setDepartmentId("");

      setBranchId("");

      setSessionId("");

      setSemesterId("");

      setSchemeType("");

      setSchemeValues([]);

      setDepartments([]);

      setBranches([]);

      setSessions([]);

      setExamTypes([]);

      resetExamForm();


      if (value) {

        await fetchDepartments(
          value
        );

      }

    };


  /* =========================================================
     DEPARTMENT CHANGE
  ========================================================= */

  const handleDepartmentChange =
    async value => {

      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        return;

      }


      setDepartmentId(
        value
      );


      setBranchId("");

      setSessionId("");

      setSemesterId("");

      setBranches([]);

      setSessions([]);

      setExamTypes([]);

      resetExamForm();


      if (value) {

        await fetchBranches(
          value
        );

      } else {

        setSchemeType("");

        setSchemeValues([]);

      }

    };


  /* =========================================================
     BRANCH CHANGE
  ========================================================= */

  const handleBranchChange =
    async value => {

      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        return;

      }


      setBranchId(
        value
      );


      setSessionId("");

      setSemesterId("");

      setSessions([]);

      setExamTypes([]);

      resetExamForm();


      if (value) {

        await loadSessions(
          value
        );

      }

    };


  /* =========================================================
     SESSION CHANGE
  ========================================================= */

  const handleSessionChange =
    value => {

      setSessionId(
        value
      );


      setSemesterId("");

      setExamTypes([]);

      resetExamForm();

    };


  /* =========================================================
     SEMESTER / YEAR CHANGE
  ========================================================= */

  const handleSemesterChange =
    value => {

      setSemesterId(
        value
      );


      setExamTypes([]);

      resetExamForm();

    };


  /* =========================================================
     LOAD EXAM TYPES WHEN CONTEXT READY
  ========================================================= */

  useEffect(() => {

    if (
      !canView
    ) {

      return;

    }


    if (
      collegeId &&
      branchId &&
      sessionId &&
      semesterId
    ) {

      fetchExamTypes();

    } else {

      setExamTypes([]);

    }

  }, [

    collegeId,

    branchId,

    sessionId,

    semesterId,

    activeRole,

    canView

  ]);


  /* =========================================================
     FETCH EXAM TYPES
  ========================================================= */

  const fetchExamTypes =
    async () => {

      if (
        !collegeId ||
        !branchId ||
        !sessionId ||
        !semesterId
      ) {

        setExamTypes([]);

        return [];

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        setExamTypes([]);

        return [];

      }


      try {

        const q =
          query(

            collection(
              db,
              "exam_types"
            ),

            where(
              "branchId",
              "==",
              branchId
            ),

            where(
              "session",
              "==",
              sessionId
            ),

            where(
              "semesterId",
              "==",
              semesterId
            )

          );


        const snapshot =
          await getDocs(q);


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
              item =>

                item.collegeId ===
                  collegeId &&

                (
                  !departmentId ||

                  !item.departmentId ||

                  item.departmentId ===
                    departmentId
                )

            );


        setExamTypes(
          list
        );


        return list;

      } catch (error) {

        console.error(
          "Exam Type Error:",
          error
        );


        setExamTypes([]);


        return [];

      }

    };


  /* =========================================================
     RESET EXAM FIELDS
  ========================================================= */

  function resetExamForm() {

    setEditId(
      null
    );


    setExamType(
      ""
    );


    setExamName(
      ""
    );


    setTotalMarks(
      ""
    );

  }


  /* =========================================================
     RESET FULL PAGE FILTERS
  ========================================================= */

  function resetFullForm() {

    setCollegeId("");

    setDepartmentId("");

    setBranchId("");

    setSessionId("");

    setSemesterId("");

    setSchemeType("");

    setSchemeValues([]);

    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setExamTypes([]);

    resetExamForm();

  }


  /* =========================================================
     VALIDATE CONTEXT
  ========================================================= */

  const validateCollegeScope =
    () => {

      if (
        !collegeId
      ) {

        alert(
          "Please select College."
        );


        return false;

      }


      if (
        !canAccessCollege(
          collegeId
        )
      ) {

        alert(
          "You cannot manage the marking system of another college."
        );


        return false;

      }


      return true;

    };


  /* =========================================================
     SAVE / UPDATE
  ========================================================= */

  const handleSave =
    async () => {

      const editing =
        Boolean(
          editId
        );


      /*
       * PERMISSION
       */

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


      /*
       * COLLEGE SECURITY
       */

      if (
        !validateCollegeScope()
      ) {

        return;

      }


      /*
       * FORM VALIDATION
       */

      if (
        !departmentId ||
        !branchId ||
        !sessionId ||
        !semesterId ||
        !examType ||
        !examName.trim() ||
        !totalMarks
      ) {

        alert(
          "Please fill all fields."
        );


        return;

      }


      if (
        Number(totalMarks) <=
        0
      ) {

        alert(
          "Total Marks must be greater than 0."
        );


        return;

      }


      try {

        setSaving(
          true
        );


        /*
         * Prevent exact duplicate
         * when creating new record.
         */

        if (!editing) {

          const latestRecords =
            await fetchExamTypes();


          const duplicate =
            latestRecords.some(
              item =>

                String(
                  item.examType ||
                  ""
                )
                  .trim()
                  .toLowerCase() ===
                String(
                  examType
                )
                  .trim()
                  .toLowerCase() &&

                String(
                  item.examName ||
                  ""
                )
                  .trim()
                  .toLowerCase() ===
                String(
                  examName
                )
                  .trim()
                  .toLowerCase()

            );


          if (
            duplicate
          ) {

            alert(
              "This Exam Type and Exam Name already exists for the selected academic context."
            );


            return;

          }

        }


        const data = {

          collegeId,

          departmentId,

          branchId,

          session:
            sessionId,

          semesterId,

          schemeType,

          examType,

          examName:
            examName.trim(),

          totalMarks:
            Number(
              totalMarks
            ),

          updatedAt:
            serverTimestamp()

        };


        if (
          editing
        ) {

          await updateDoc(

            doc(
              db,
              "exam_types",
              editId
            ),

            data

          );


          alert(
            "Exam updated successfully."
          );

        } else {

          await addDoc(

            collection(
              db,
              "exam_types"
            ),

            {

              ...data,

              createdAt:
                serverTimestamp()

            }

          );


          alert(
            "Exam added successfully."
          );

        }


        resetExamForm();


        await fetchExamTypes();

      } catch (error) {

        console.error(
          "Save Exam Type:",
          error
        );


        alert(
          error.message ||
          "Unable to save exam type."
        );

      } finally {

        setSaving(
          false
        );

      }

    };


  /* =========================================================
     EDIT
  ========================================================= */

  const handleEdit =
    item => {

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
          item.collegeId
        )
      ) {

        alert(
          "You cannot edit another college's record."
        );


        return;

      }


      /*
       * We are already inside the currently
       * selected academic context.
       *
       * Do not rebuild all dependent dropdowns.
       */

      setEditId(
        item.id
      );


      setExamType(
        item.examType ||
        ""
      );


      setExamName(
        item.examName ||
        ""
      );


      setTotalMarks(
        item.totalMarks ??
        ""
      );


      window.scrollTo({

        top: 0,

        behavior:
          "smooth"

      });

    };


  /* =========================================================
     CANCEL EDIT
  ========================================================= */

  const cancelEdit =
    () => {

      resetExamForm();

    };


  /* =========================================================
     DELETE
  ========================================================= */

  const handleDelete =
    async item => {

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
          item.collegeId
        )
      ) {

        alert(
          "You cannot delete another college's record."
        );


        return;

      }


      if (
        !window.confirm(
          `Delete ${item.examName || "this exam"}?`
        )
      ) {

        return;

      }


      try {

        await deleteDoc(

          doc(
            db,
            "exam_types",
            item.id
          )

        );


        if (
          editId ===
          item.id
        ) {

          resetExamForm();

        }


        await fetchExamTypes();

      } catch (error) {

        console.error(
          "Delete Exam:",
          error
        );


        alert(
          "Unable to delete exam."
        );

      }

    };


  /* =========================================================
     NAMES
  ========================================================= */

  const getCollegeName =
    id => {

      const college =
        colleges.find(
          item =>
            item.id ===
            id
        );


      return (

        college?.name ||

        college?.collegeName ||

        "-"

      );

    };


  const getDepartmentName =
    id => {

      const department =
        departments.find(
          item =>
            item.id ===
            id
        );


      return (

        department?.name ||

        department?.departmentName ||

        "-"

      );

    };


  const getBranchName =
    id => {

      const branch =
        branches.find(
          item =>
            item.id ===
            id
        );


      return (

        branch?.name ||

        branch?.branchName ||

        "-"

      );

    };


  /* =========================================================
     CURRENT COLLEGE NAME
  ========================================================= */

  const currentCollegeName =
    useMemo(
      () => {

        if (
          isSuperAdmin
        ) {

          return "All Colleges";

        }


        const college =
          colleges.find(
            item =>
              item.id ===
              scopedCollegeId
          );


        return (

          college?.name ||

          college?.collegeName ||

          currentERPUser?.collegeName ||

          "-"

        );

      },

      [
        colleges,
        scopedCollegeId,
        currentERPUser,
        isSuperAdmin
      ]
    );


  /* =========================================================
     PAGE LOADING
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
              Examination
            </li>

            <li className="breadcrumb-item active">
              Marking System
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


              <div className="mt-2">

                Loading permissions and college scope...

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
              Marking System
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


  /* =========================================================
     UI
  ========================================================= */

  return (

    <>

      <style>
        {`

          .marking-page {
            font-size: 13px;
          }

          .marking-card {
            border: 1px solid #dfe7ef;
            box-shadow:
              0 3px 12px
              rgba(36,56,87,.05);
          }

          .marking-title {
            font-size: 15px;
            font-weight: 700;
          }

          .marking-subtitle {
            font-size: 11px;
            color: #718096;
            margin-top: 3px;
          }

          .marking-label {
            font-size: 11px;
            font-weight: 600;
            margin-bottom: 5px;
            display: block;
          }

          .marking-control {
            min-height: 39px;
            font-size: 12px;
          }

          .marking-table {
            min-width: 1050px;
          }

          .marking-table th {
            white-space: nowrap;
            font-size: 11px;
          }

          .marking-table td {
            font-size: 11px;
            vertical-align: middle;
          }

          .action-buttons {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
          }

          .active-role-badge {
            font-size: 10px;
          }


          @media (
            max-width: 767.98px
          ) {

            .marking-header {
              flex-direction: column;
              align-items: flex-start !important;
              gap: 7px;
            }

            .save-action-wrap {
              display: flex;
              flex-direction: column;
              gap: 8px;
            }

            .save-action-wrap .btn {
              width: 100%;
            }

            .action-buttons .btn {
              flex: 1;
            }

          }

        `}
      </style>


      <div className="container-fluid marking-page">

        {/* ===================================================
            HEADER
        =================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Examination

            </li>


            <li className="breadcrumb-item active">

              Marking System

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          {/* =================================================
              COLLEGE SCOPE MESSAGE
          ================================================= */}

          {!isSuperAdmin &&
            scopedCollegeId && (

            <div className="alert alert-info">

              Showing marking configuration only for{" "}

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


          {/* =================================================
              MAIN CARD
          ================================================= */}

          <div className="row gutters">

            <div className="col-12">

              <div className="card marking-card">

                {/* HEADER */}

                <div className="card-header">

                  <div className="d-flex justify-content-between align-items-center marking-header">

                    <div>

                      <div className="marking-title">

                        <u>

                          Marking System Manager

                        </u>

                      </div>


                      <div className="marking-subtitle">

                        Create and manage exam types and total marks.

                      </div>

                    </div>


                    <span className="badge badge-primary active-role-badge">

                      Active Role:{" "}

                      {activeRole || "-"}

                    </span>

                  </div>

                </div>


                {/* BODY */}

                <div className="card-body">

                  {loading && (

                    <div className="alert alert-light">

                      Loading marking data...

                    </div>

                  )}


                  {!canAdd &&
                    !canEdit &&
                    !canDelete && (

                    <div className="alert alert-info">

                      This role has view-only access to the Marking System.

                    </div>

                  )}


                  {/* ==========================================
                      FORM
                  ========================================== */}

                  <div className="row">

                    {/* COLLEGE */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        College

                      </label>


                      {isSuperAdmin ? (

                        <select

                          className="form-control marking-control"

                          value={
                            collegeId
                          }

                          disabled={
                            Boolean(
                              editId
                            )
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

                          type="text"

                          className="form-control marking-control"

                          value={
                            currentCollegeName
                          }

                          readOnly

                        />

                      )}

                    </div>


                    {/* DEPARTMENT */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Department

                      </label>


                      <select

                        className="form-control marking-control"

                        value={
                          departmentId
                        }

                        disabled={
                          !collegeId ||
                          Boolean(
                            editId
                          )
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

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Branch

                      </label>


                      <select

                        className="form-control marking-control"

                        value={
                          branchId
                        }

                        disabled={
                          !departmentId ||
                          Boolean(
                            editId
                          )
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

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Session

                      </label>


                      <select

                        className="form-control marking-control"

                        value={
                          sessionId
                        }

                        disabled={
                          !branchId ||
                          Boolean(
                            editId
                          )
                        }

                        onChange={
                          event =>
                            handleSessionChange(
                              event.target.value
                            )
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


                    {/* SEMESTER / YEAR */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        {schemeType ===
                          "year"
                            ? "Year"
                            : "Semester"
                        }

                      </label>


                      <select

                        className="form-control marking-control"

                        value={
                          semesterId
                        }

                        disabled={
                          !departmentId ||
                          Boolean(
                            editId
                          )
                        }

                        onChange={
                          event =>
                            handleSemesterChange(
                              event.target.value
                            )
                        }

                      >

                        <option value="">

                          {schemeType ===
                          "year"
                            ? "Select Year"
                            : schemeType ===
                              "semester"
                              ? "Select Semester"
                              : "Select"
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


                    {/* EXAM TYPE */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Exam Type

                      </label>


                      <select

                        className="form-control marking-control"

                        value={
                          examType
                        }

                        disabled={
                          editId
                            ? !canEdit
                            : !canAdd
                        }

                        onChange={
                          event =>
                            setExamType(
                              event.target.value
                            )
                        }

                      >

                        <option value="">

                          Select Exam Type

                        </option>

                        <option value="Internal">

                          Internal

                        </option>

                        <option value="External">

                          External

                        </option>

                        <option value="Practical">

                          Practical

                        </option>

                        <option value="Theory">

                          Theory

                        </option>

                      </select>

                    </div>


                    {/* EXAM NAME */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Exam Name

                      </label>


                      <input

                        type="text"

                        className="form-control marking-control"

                        placeholder="PUT, FA, SA..."

                        value={
                          examName
                        }

                        disabled={
                          editId
                            ? !canEdit
                            : !canAdd
                        }

                        onChange={
                          event =>
                            setExamName(
                              event.target.value
                            )
                        }

                      />

                    </div>


                    {/* TOTAL MARKS */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Total Marks

                      </label>


                      <input

                        type="number"

                        min="1"

                        className="form-control marking-control"

                        placeholder="Total Marks"

                        value={
                          totalMarks
                        }

                        disabled={
                          editId
                            ? !canEdit
                            : !canAdd
                        }

                        onChange={
                          event =>
                            setTotalMarks(
                              event.target.value
                            )
                        }

                      />

                    </div>


                    {/* SAVE */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                      <label className="marking-label">

                        Action

                      </label>


                      <div className="save-action-wrap">

                        {(
                          (
                            !editId &&
                            canAdd
                          ) ||

                          (
                            editId &&
                            canEdit
                          )
                        ) && (

                          <button

                            type="button"

                            className="btn btn-primary w-100"

                            disabled={
                              saving
                            }

                            onClick={
                              handleSave
                            }

                          >

                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update Exam Type"
                                : "Save Exam Type"
                            }

                          </button>

                        )}


                        {editId && (

                          <button

                            type="button"

                            className="btn btn-secondary w-100 mt-2"

                            onClick={
                              cancelEdit
                            }

                          >

                            Cancel Edit

                          </button>

                        )}

                      </div>

                    </div>

                  </div>


                  {/* ==========================================
                      LIST HEADING
                  ========================================== */}

                  <div className="d-flex justify-content-between align-items-center flex-wrap mt-3 mb-2">

                    <div>

                      <strong>

                        Saved Marking Configuration

                      </strong>

                    </div>


                    <span className="badge badge-info">

                      {examTypes.length} Record(s)

                    </span>

                  </div>


                  {/* ==========================================
                      TABLE
                  ========================================== */}

                  <div className="table-responsive">

                    <table className="table table-bordered table-hover marking-table">

                      <thead>

                        <tr>

                          <th>
                            #
                          </th>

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

                            {schemeType ===
                              "year"
                                ? "Year"
                                : "Semester"
                            }

                          </th>

                          <th>
                            Exam Type
                          </th>

                          <th>
                            Exam Name
                          </th>

                          <th>
                            Total Marks
                          </th>

                          <th>
                            Actions
                          </th>

                        </tr>

                      </thead>


                      <tbody>

                        {examTypes.length >
                        0 ? (

                          examTypes.map(
                            (
                              item,
                              index
                            ) => (

                              <tr
                                key={
                                  item.id
                                }
                              >

                                <td>

                                  {index + 1}

                                </td>


                                <td>

                                  {getCollegeName(
                                    item.collegeId
                                  )}

                                </td>


                                <td>

                                  {getDepartmentName(
                                    item.departmentId
                                  )}

                                </td>


                                <td>

                                  {getBranchName(
                                    item.branchId
                                  )}

                                </td>


                                <td>

                                  {
                                    item.session ||
                                    "-"
                                  }

                                </td>


                                <td>

                                  {(
                                    item.schemeType ||
                                    schemeType
                                  ) ===
                                  "year"

                                    ? `Year ${item.semesterId}`

                                    : `Semester ${item.semesterId}`
                                  }

                                </td>


                                <td>

                                  {
                                    item.examType ||
                                    "-"
                                  }

                                </td>


                                <td>

                                  {
                                    item.examName ||
                                    "-"
                                  }

                                </td>


                                <td>

                                  <strong>

                                    {item.totalMarks}

                                  </strong>

                                </td>


                                <td>

                                  <div className="action-buttons">

                                    {canEdit && (

                                      <button

                                        type="button"

                                        className="btn btn-sm btn-warning"

                                        title="Edit"

                                        onClick={() =>
                                          handleEdit(
                                            item
                                          )
                                        }

                                      >

                                        Edit

                                      </button>

                                    )}


                                    {canDelete && (

                                      <button

                                        type="button"

                                        className="btn btn-sm btn-danger"

                                        title="Delete"

                                        onClick={() =>
                                          handleDelete(
                                            item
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

                        ) : (

                          <tr>

                            <td
                              colSpan="10"
                              className="text-center p-4"
                            >

                              {branchId &&
                              sessionId &&
                              semesterId
                                ? "No Exam Types Found"
                                : "Select Branch, Session and Semester/Year to view records"
                              }

                            </td>

                          </tr>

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

    </>

  );

};


export default AddMarking;
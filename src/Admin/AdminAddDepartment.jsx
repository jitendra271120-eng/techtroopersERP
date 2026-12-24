import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  addDoc,
  collection,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
} from "../firebase/firebase";

import {
  usePagePermissions,
} from "../hooks/usePagePermissions";


/* ============================================================
   EMPTY FORM
============================================================ */

const EMPTY_FORM = {
  name: "",
  code: "",
  shortName: "",
  type: "Academic",
  sortOrder: 1,
  schemeType: "semester",
  schemeValues: [],
};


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

const AdminAddDepartmentPage = () => {


  /* ============================================================
     PAGE PERMISSIONS

     activeRole comes from the role selected
     in the top ERP navbar.

     Example:

     User roles:
     superAdmin + faculty

     Top role:
     faculty

     activeRole = faculty

     Faculty permissions will apply.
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
     DATA
  ============================================================ */

  const [
    colleges,
    setColleges,
  ] = useState([]);


  const [
    selectedCollege,
    setSelectedCollege,
  ] = useState("");


  const [
    form,
    setForm,
  ] = useState(
    EMPTY_FORM
  );


  const [
    departments,
    setDepartments,
  ] = useState([]);


  const [
    editDept,
    setEditDept,
  ] = useState(null);


  const [
    tempValue,
    setTempValue,
  ] = useState("");


  const [
    editTempValue,
    setEditTempValue,
  ] = useState("");


  const [
    loading,
    setLoading,
  ] = useState(false);


  const [
    dataLoading,
    setDataLoading,
  ] = useState(false);


  const [
    success,
    setSuccess,
  ] = useState("");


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


  /* ============================================================
     USER COLLEGE
  ============================================================ */

  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";


  /* ============================================================
     LOAD CURRENT LOGGED-IN ERP USER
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
               TRY users/{uid}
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
               FALLBACK BY EMAIL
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
              "Unable to determine the logged-in user's college."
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
     FETCH COLLEGES WHEN ROLE/SCOPE CHANGES
  ============================================================ */

  useEffect(() => {


    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {

      return;

    }


    fetchColleges();


  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     AUTO SELECT COLLEGE

     NON SUPER ADMIN:
     User's college only.

     SUPER ADMIN:
     User selects college manually.
  ============================================================ */

  useEffect(() => {


    if (
      currentUserLoading
    ) {

      return;

    }


    /* ==========================================================
       SUPER ADMIN

       Do not force a college.
    ========================================================== */

    if (
      isSuperAdmin
    ) {

      setScopeError(
        ""
      );


      return;

    }


    /* ==========================================================
       NON SUPER ADMIN
    ========================================================== */

    if (
      !currentUserCollegeId
    ) {


      setSelectedCollege(
        ""
      );


      setDepartments(
        []
      );


      setScopeError(
        "No college is assigned to your ERP user account."
      );


      return;

    }


    setScopeError(
      ""
    );


    setSelectedCollege(
      currentUserCollegeId
    );


  }, [
    isSuperAdmin,
    currentUserCollegeId,
    currentUserLoading,
  ]);


  /* ============================================================
     FETCH DEPARTMENTS WHEN COLLEGE CHANGES
  ============================================================ */

  useEffect(() => {


    if (
      !canView ||
      !selectedCollege
    ) {

      setDepartments([]);

      return;

    }


    /*
     * College security check.
     */

    if (
      !isSuperAdmin &&
      selectedCollege !==
      currentUserCollegeId
    ) {

      setDepartments([]);

      return;

    }


    fetchDepartments(
      selectedCollege
    );


  }, [
    selectedCollege,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     ROLE CHANGE WHILE EDITING
  ============================================================ */

  useEffect(() => {


    if (
      !canEdit
    ) {

      setEditDept(
        null
      );


      setEditTempValue(
        ""
      );

    }


  }, [
    canEdit,
    activeRole,
  ]);


  /* ============================================================
     FETCH COLLEGES

     SUPER ADMIN:
     ALL

     OTHER:
     OWN COLLEGE ONLY
  ============================================================ */

  const fetchColleges =
    async () => {


      if (
        !canView
      ) {

        setColleges([]);

        return;

      }


      try {


        /* ======================================================
           SUPER ADMIN
        ====================================================== */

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


        /* ======================================================
           NON SUPER ADMIN
        ====================================================== */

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


        /*
         * Fallback in case collegeId
         * is stored as code/custom identifier.
         */

        const snapshot =
          await getDocs(

            collection(
              db,
              "colleges"
            )

          );


        const match =
          snapshot.docs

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
  ============================================================ */

  const fetchDepartments =
    async (
      collegeId
    ) => {


      if (
        !collegeId ||
        !canView
      ) {

        setDepartments([]);

        return;

      }


      /* ========================================================
         COLLEGE SECURITY
      ======================================================== */

      if (
        !isSuperAdmin &&
        collegeId !==
        currentUserCollegeId
      ) {


        setDepartments([]);

        return;

      }


      try {


        setDataLoading(
          true
        );


        const departmentQuery =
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

          );


        const snapshot =
          await getDocs(
            departmentQuery
          );


        const list =
          snapshot.docs.map(
            (
              item
            ) => ({

              id:
                item.id,

              ...item.data(),

            })
          );


        /*
         * Sort by sortOrder.
         */

        list.sort(
          (
            a,
            b
          ) =>

            Number(
              a.sortOrder ||
              0
            ) -

            Number(
              b.sortOrder ||
              0
            )

        );


        setDepartments(
          list
        );


      } catch (error) {


        console.error(
          "Fetch departments:",
          error
        );


        setDepartments([]);


      } finally {


        setDataLoading(
          false
        );


      }

    };


  /* ============================================================
     CURRENT COLLEGE
  ============================================================ */

  const currentCollege =
    useMemo(
      () => {

        return colleges.find(
          (
            college
          ) =>
            college.id ===
            selectedCollege
        ) || null;

      },
      [
        colleges,
        selectedCollege,
      ]
    );


  /* ============================================================
     CURRENT COLLEGE NAME
  ============================================================ */

  const currentCollegeName =
    currentCollege?.name ||
    currentERPUser?.collegeName ||
    "-";


  /* ============================================================
     COLLEGE ACCESS CHECK
  ============================================================ */

  const canAccessCollege = (
    collegeId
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

      collegeId ===
        currentUserCollegeId

    );

  };


  /* ============================================================
     HANDLE COLLEGE CHANGE

     SUPER ADMIN ONLY
  ============================================================ */

  const handleCollegeChange = (
    event
  ) => {


    if (
      !isSuperAdmin
    ) {

      return;

    }


    const value =
      event.target.value;


    setSelectedCollege(
      value
    );


    setForm(
      EMPTY_FORM
    );


    setTempValue(
      ""
    );


    setEditDept(
      null
    );


    if (
      !value
    ) {

      setDepartments([]);

    }


  };


  /* ============================================================
     FORM CHANGE
  ============================================================ */

  const handleChange = (
    event
  ) => {


    if (
      !canAdd
    ) {

      return;

    }


    const {
      name,
      value,
    } =
      event.target;


    setForm(
      (
        previous
      ) => ({

        ...previous,

        [name]:
          name ===
          "sortOrder"

            ? value

            : value,

      })
    );


  };


  /* ============================================================
     ADD SCHEME VALUE - CREATE
  ============================================================ */

  const addSchemeValue = () => {


    if (
      !canAdd
    ) {

      return;

    }


    const value =
      tempValue.trim();


    if (!value) {

      return;

    }


    if (
      form.schemeValues.includes(
        value
      )
    ) {


      alert(
        "This value is already added."
      );


      return;

    }


    setForm(
      (
        previous
      ) => ({

        ...previous,

        schemeValues: [

          ...previous.schemeValues,

          value,

        ],

      })
    );


    setTempValue(
      ""
    );


  };


  /* ============================================================
     DELETE SCHEME VALUE - CREATE

     This is part of ADD form,
     therefore uses Add permission.
  ============================================================ */

  const deleteSchemeValue = (
    index
  ) => {


    if (
      !canAdd
    ) {

      return;

    }


    setForm(
      (
        previous
      ) => ({

        ...previous,

        schemeValues:
          previous.schemeValues.filter(
            (
              _,
              currentIndex
            ) =>
              currentIndex !==
              index
          ),

      })
    );


  };


  /* ============================================================
     ADD SCHEME VALUE - EDIT
  ============================================================ */

  const addEditSchemeValue = () => {


    if (
      !canEdit ||
      !editDept
    ) {

      return;

    }


    const value =
      editTempValue.trim();


    if (!value) {

      return;

    }


    const existing =
      Array.isArray(
        editDept.schemeValues
      )
        ? editDept.schemeValues
        : [];


    if (
      existing.includes(
        value
      )
    ) {


      alert(
        "This value is already added."
      );


      return;

    }


    setEditDept(
      (
        previous
      ) => ({

        ...previous,

        schemeValues: [

          ...(
            previous.schemeValues ||
            []
          ),

          value,

        ],

      })
    );


    setEditTempValue(
      ""
    );


  };


  /* ============================================================
     DELETE SCHEME VALUE - EDIT

     This is form editing,
     so Edit permission is used.
  ============================================================ */

  const deleteEditSchemeValue = (
    index
  ) => {


    if (
      !canEdit ||
      !editDept
    ) {

      return;

    }


    const updated =
      [
        ...(
          editDept.schemeValues ||
          []
        ),
      ];


    updated.splice(
      index,
      1
    );


    setEditDept({

      ...editDept,

      schemeValues:
        updated,

    });


  };


  /* ============================================================
     CREATE DEPARTMENT
  ============================================================ */

  const createDepartment =
    async (
      event
    ) => {


      event.preventDefault();


      if (
        !canAdd
      ) {


        alert(
          "You do not have Add permission."
        );


        return;

      }


      if (
        !selectedCollege
      ) {


        alert(
          "College is required."
        );


        return;

      }


      if (
        !canAccessCollege(
          selectedCollege
        )
      ) {


        alert(
          "You cannot add a department to another college."
        );


        return;

      }


      if (
        !form.name.trim() ||
        !form.code.trim()
      ) {


        alert(
          "Department Name and Code are required."
        );


        return;

      }


      const college =
        colleges.find(
          (
            item
          ) =>
            item.id ===
            selectedCollege
        );


      if (!college) {


        alert(
          "Selected college could not be found."
        );


        return;

      }


      try {


        setLoading(
          true
        );


        setSuccess(
          ""
        );


        /* ======================================================
           DUPLICATE DEPARTMENT CODE
        ====================================================== */

        const duplicateQuery =
          query(

            collection(
              db,
              "departments"
            ),

            where(
              "collegeId",
              "==",
              selectedCollege
            ),

            where(
              "code",
              "==",
              form.code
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
            "Department code already exists in this college."
          );


          return;

        }


        await addDoc(

          collection(
            db,
            "departments"
          ),

          {

            name:
              form.name.trim(),

            code:
              form.code
                .trim()
                .toUpperCase(),

            shortName:
              form.shortName.trim(),

            type:
              form.type ||
              "Academic",

            sortOrder:
              Number(
                form.sortOrder ||
                1
              ),

            schemeType:
              form.schemeType,

            schemeValues:
              form.schemeValues,

            collegeId:
              college.id,

            collegeName:
              college.name,

            status:
              "active",

            createdBy:
              auth.currentUser?.uid ||
              "",

            createdAt:
              serverTimestamp(),

          }

        );


        setForm(
          EMPTY_FORM
        );


        setTempValue(
          ""
        );


        setSuccess(
          "Department created successfully."
        );


        await fetchDepartments(
          selectedCollege
        );


      } catch (error) {


        console.error(
          "Create department:",
          error
        );


        alert(
          error.message ||
          "Unable to create department."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     TOGGLE STATUS

     Status change uses EDIT permission.
  ============================================================ */

  const toggleStatus =
    async (
      department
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
          department.collegeId
        )
      ) {


        alert(
          "You cannot modify another college's department."
        );


        return;

      }


      try {


        await updateDoc(

          doc(
            db,
            "departments",
            department.id
          ),

          {

            status:
              department.status ===
              "active"

                ? "inactive"

                : "active",

            updatedAt:
              serverTimestamp(),

          }

        );


        await fetchDepartments(
          selectedCollege
        );


      } catch (error) {


        console.error(
          "Department status:",
          error
        );


        alert(
          error.message ||
          "Unable to update department status."
        );


      }

    };


  /* ============================================================
     OPEN EDIT
  ============================================================ */

  const openEditDepartment = (
    department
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
        department.collegeId
      )
    ) {


      alert(
        "You cannot edit another college's department."
      );


      return;

    }


    setEditDept({

      ...department,

      name:
        department.name ||
        "",

      code:
        department.code ||
        "",

      shortName:
        department.shortName ||
        "",

      type:
        department.type ||
        "Academic",

      sortOrder:
        department.sortOrder ||
        1,

      schemeType:
        department.schemeType ||
        "semester",

      schemeValues:
        Array.isArray(
          department.schemeValues
        )
          ? [
              ...department.schemeValues,
            ]
          : [],

    });


    setEditTempValue(
      ""
    );


  };


  /* ============================================================
     UPDATE DEPARTMENT
  ============================================================ */

  const updateDepartment =
    async () => {


      if (
        !canEdit
      ) {


        alert(
          "You do not have Edit permission."
        );


        return;

      }


      if (
        !editDept
      ) {

        return;

      }


      if (
        !canAccessCollege(
          editDept.collegeId
        )
      ) {


        alert(
          "You cannot edit another college's department."
        );


        return;

      }


      if (
        !editDept.name.trim() ||
        !editDept.code.trim()
      ) {


        alert(
          "Department Name and Code are required."
        );


        return;

      }


      try {


        setLoading(
          true
        );


        await updateDoc(

          doc(
            db,
            "departments",
            editDept.id
          ),

          {

            name:
              editDept.name.trim(),

            code:
              editDept.code
                .trim()
                .toUpperCase(),

            shortName:
              editDept.shortName
                ?.trim() ||
              "",

            type:
              editDept.type ||
              "Academic",

            sortOrder:
              Number(
                editDept.sortOrder ||
                1
              ),

            schemeType:
              editDept.schemeType,

            schemeValues:
              Array.isArray(
                editDept.schemeValues
              )
                ? editDept.schemeValues
                : [],

            updatedAt:
              serverTimestamp(),

            updatedBy:
              auth.currentUser?.uid ||
              "",

          }

        );


        setEditDept(
          null
        );


        setEditTempValue(
          ""
        );


        await fetchDepartments(
          selectedCollege
        );


        alert(
          "Department updated successfully."
        );


      } catch (error) {


        console.error(
          "Update department:",
          error
        );


        alert(
          error.message ||
          "Unable to update department."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     DELETE DEPARTMENT
  ============================================================ */

  const deleteDepartment =
    async (
      department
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
          department.collegeId
        )
      ) {


        alert(
          "You cannot delete another college's department."
        );


        return;

      }


      const confirmed =
        window.confirm(
          `Delete department "${department.name}"?`
        );


      if (
        !confirmed
      ) {

        return;

      }


      try {


        await deleteDoc(

          doc(
            db,
            "departments",
            department.id
          )

        );


        await fetchDepartments(
          selectedCollege
        );


        alert(
          "Department deleted successfully."
        );


      } catch (error) {


        console.error(
          "Delete department:",
          error
        );


        alert(
          error.message ||
          "Unable to delete department."
        );


      }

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
              Department Registration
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
              Department Registration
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

            Department Registration

          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {/* ======================================================
            COLLEGE RESTRICTION INFO
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Showing departments only for{" "}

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


          {/* ====================================================
              LEFT FORM
          ==================================================== */}

          <div className="col-xl-4 col-lg-4 col-md-5 col-sm-12 col-12">


            <div className="card">


              <div className="card-header">

                <div className="card-title">

                  <u>
                    Department Registration
                  </u>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    COLLEGE
                ================================================= */}

                <div className="form-group">

                  <label>

                    College

                  </label>


                  {isSuperAdmin ? (


                    <select

                      className="form-control"

                      value={
                        selectedCollege
                      }

                      onChange={
                        handleCollegeChange
                      }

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


                {/* =================================================
                    SUCCESS
                ================================================= */}

                {success && (

                  <div className="alert alert-success">

                    {success}

                  </div>

                )}


                {/* =================================================
                    NO ADD
                ================================================= */}

                {!canAdd && (

                  <div className="alert alert-warning">

                    You have View permission, but Add Department permission is disabled.

                  </div>

                )}


                {/* =================================================
                    CREATE
                ================================================= */}

                {selectedCollege &&
                  canAdd && (

                  <form
                    onSubmit={
                      createDepartment
                    }
                  >


                    <div className="form-group">

                      <label>
                        Department Name
                      </label>

                      <input

                        className="form-control"

                        name="name"

                        placeholder="Department Name"

                        value={
                          form.name
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    <div className="form-group">

                      <label>
                        Department Code
                      </label>

                      <input

                        className="form-control"

                        name="code"

                        placeholder="Department Code"

                        value={
                          form.code
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    <div className="form-group">

                      <label>
                        Short Name
                      </label>

                      <input

                        className="form-control"

                        name="shortName"

                        placeholder="Short Name"

                        value={
                          form.shortName
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    <div className="form-group">

                      <label>
                        Sort Order
                      </label>

                      <input

                        type="number"

                        min="1"

                        className="form-control"

                        name="sortOrder"

                        placeholder="Sort Order"

                        value={
                          form.sortOrder
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    {/* ==========================================
                        SCHEME TYPE
                    ========================================== */}

                    <div className="form-group">

                      <label className="d-block">

                        Academic Scheme

                      </label>


                      <div className="d-flex flex-wrap">


                        <label className="mr-3 mb-2">

                          <input

                            type="radio"

                            checked={
                              form.schemeType ===
                              "semester"
                            }

                            onChange={() =>
                              setForm(
                                (
                                  previous
                                ) => ({

                                  ...previous,

                                  schemeType:
                                    "semester",

                                  schemeValues:
                                    [],

                                })
                              )
                            }

                          />

                          {" "}
                          Semester Wise

                        </label>


                        <label className="mb-2">

                          <input

                            type="radio"

                            checked={
                              form.schemeType ===
                              "year"
                            }

                            onChange={() =>
                              setForm(
                                (
                                  previous
                                ) => ({

                                  ...previous,

                                  schemeType:
                                    "year",

                                  schemeValues:
                                    [],

                                })
                              )
                            }

                          />

                          {" "}
                          Year Wise

                        </label>


                      </div>

                    </div>


                    {/* ==========================================
                        SCHEME VALUES
                    ========================================== */}

                    <div className="form-group">

                      <label>

                        {
                          form.schemeType ===
                          "semester"

                            ? "Semester Values"

                            : "Year Values"
                        }

                      </label>


                      <div className="d-flex">

                        <input

                          className="form-control mr-2"

                          placeholder={
                            form.schemeType ===
                            "semester"

                              ? "I, II, III..."

                              : "1, 2, 3..."
                          }

                          value={
                            tempValue
                          }

                          onChange={(
                            event
                          ) =>
                            setTempValue(
                              event.target.value
                            )
                          }

                        />


                        <button

                          type="button"

                          className="btn btn-success"

                          onClick={
                            addSchemeValue
                          }

                        >

                          +

                        </button>

                      </div>

                    </div>


                    {/* VALUES */}

                    {form.schemeValues.length >
                      0 && (

                      <div className="mb-3">

                        <div className="d-flex flex-wrap">

                          {form.schemeValues.map(
                            (
                              value,
                              index
                            ) => (

                              <span

                                key={
                                  `${value}_${index}`
                                }

                                className="badge bg-info mr-2 mb-2"

                                style={{
                                  color:
                                    "#fff",
                                  borderRadius:
                                    "0px",
                                }}

                              >

                                {value}


                                <span

                                  style={{
                                    cursor:
                                      "pointer",
                                    marginLeft:
                                      "7px",
                                  }}

                                  onClick={() =>
                                    deleteSchemeValue(
                                      index
                                    )
                                  }

                                >

                                  ×

                                </span>

                              </span>

                            )
                          )}

                        </div>

                      </div>

                    )}


                    <button

                      type="submit"

                      className="btn btn-primary"

                      disabled={
                        loading
                      }

                    >

                      {
                        loading
                          ? "Adding..."
                          : "Add Department"
                      }

                    </button>


                  </form>

                )}


              </div>


            </div>


          </div>


          {/* ====================================================
              TABLE
          ==================================================== */}

          <div className="col-xl-8 col-lg-8 col-md-7 col-sm-12 col-12">


            <div className="card">


              <div className="card-header">

                <div className="row align-items-center w-100">


                  <div className="col-md-8 col-sm-12 mb-2 mb-md-0">

                    <div className="card-title">

                      <u>
                        Registered Departments
                      </u>

                    </div>

                  </div>


                  <div className="col-md-4 col-sm-12 text-md-right">

                    {selectedCollege && (

                      <button

                        type="button"

                        className="btn btn-primary btn-sm"

                        onClick={() =>
                          fetchDepartments(
                            selectedCollege
                          )
                        }

                        disabled={
                          dataLoading
                        }

                      >

                        {
                          dataLoading
                            ? "Loading..."
                            : "Refresh"
                        }

                      </button>

                    )}

                  </div>


                </div>

              </div>


              <div className="card-body p-0">


                {!selectedCollege ? (


                  <div className="text-center text-muted p-5">

                    {
                      isSuperAdmin

                        ? "Select a college to view departments."

                        : "College information is unavailable."
                    }

                  </div>


                ) : dataLoading ? (


                  <div className="text-center p-5">

                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="text-muted mt-2">

                      Loading departments...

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

                      className="table table-bordered table-hover table-sm mb-0"

                      style={{
                        minWidth:
                          "850px",
                      }}

                    >


                      <thead>

                        <tr>

                          <th>
                            Name
                          </th>

                          <th>
                            Code
                          </th>

                          <th>
                            Type
                          </th>

                          <th>
                            Scheme
                          </th>

                          <th>
                            Values
                          </th>

                          <th>
                            Status
                          </th>

                          <th
                            style={{
                              minWidth:
                                "220px",
                            }}
                          >
                            Actions
                          </th>

                        </tr>

                      </thead>


                      <tbody>


                        {departments.map(
                          (
                            department
                          ) => (

                            <tr
                              key={
                                department.id
                              }
                            >


                              <td>

                                <strong>
                                  {department.name}
                                </strong>

                              </td>


                              <td>

                                {department.code}

                              </td>


                              <td>

                                {
                                  department.type ||
                                  "Academic"
                                }

                              </td>


                              <td>

                                {
                                  department.schemeType ===
                                  "year"

                                    ? "Year Wise"

                                    : "Semester Wise"
                                }

                              </td>


                              <td>

                                {
                                  (
                                    department.schemeValues ||
                                    []
                                  ).join(", ") ||
                                  "-"
                                }

                              </td>


                              <td>

                                <span

                                  className={
                                    `badge ${
                                      department.status ===
                                      "active"

                                        ? "bg-success"

                                        : "bg-secondary"
                                    }`
                                  }

                                  style={{
                                    color:
                                      "#fff",
                                    borderRadius:
                                      "0px",
                                  }}

                                >

                                  {
                                    department.status ||
                                    "inactive"
                                  }

                                </span>

                              </td>


                              <td>


                                <div className="d-flex flex-wrap">


                                  {/* =============================
                                      STATUS = EDIT
                                  ============================= */}

                                  {canEdit && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-warning mr-2 mb-1"

                                      onClick={() =>
                                        toggleStatus(
                                          department
                                        )
                                      }

                                    >

                                      {
                                        department.status ===
                                        "active"

                                          ? "Deactivate"

                                          : "Activate"
                                      }

                                    </button>

                                  )}


                                  {/* =============================
                                      EDIT
                                  ============================= */}

                                  {canEdit && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-info mr-2 mb-1"

                                      onClick={() =>
                                        openEditDepartment(
                                          department
                                        )
                                      }

                                    >

                                      Edit

                                    </button>

                                  )}


                                  {/* =============================
                                      DELETE
                                  ============================= */}

                                  {canDelete && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-danger mb-1"

                                      onClick={() =>
                                        deleteDepartment(
                                          department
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


                        {departments.length ===
                          0 && (

                          <tr>

                            <td
                              colSpan="7"
                              className="text-center p-4"
                            >

                              No departments found.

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


        {/* ======================================================
            EDIT MODAL
        ====================================================== */}

        {editDept &&
          canEdit && (


          <div

            className="modal show d-block"

            style={{

              background:
                "rgba(0,0,0,.5)",

              overflowY:
                "auto",

            }}

          >


            <div className="modal-dialog modal-lg">


              <div className="modal-content">


                {/* HEADER */}

                <div className="modal-header">


                  <h5 className="modal-title">

                    Edit Department

                  </h5>


                  <button

                    type="button"

                    className="close"

                    onClick={() => {

                      setEditDept(
                        null
                      );

                      setEditTempValue(
                        ""
                      );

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


                    {/* NAME */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">

                      <div className="form-group">

                        <label>
                          Department Name
                        </label>

                        <input

                          className="form-control"

                          value={
                            editDept.name
                          }

                          onChange={(
                            event
                          ) =>
                            setEditDept({

                              ...editDept,

                              name:
                                event.target.value,

                            })
                          }

                        />

                      </div>

                    </div>


                    {/* CODE */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">

                      <div className="form-group">

                        <label>
                          Department Code
                        </label>

                        <input

                          className="form-control"

                          value={
                            editDept.code
                          }

                          onChange={(
                            event
                          ) =>
                            setEditDept({

                              ...editDept,

                              code:
                                event.target.value,

                            })
                          }

                        />

                      </div>

                    </div>


                    {/* SHORT NAME */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">

                      <div className="form-group">

                        <label>
                          Short Name
                        </label>

                        <input

                          className="form-control"

                          value={
                            editDept.shortName ||
                            ""
                          }

                          onChange={(
                            event
                          ) =>
                            setEditDept({

                              ...editDept,

                              shortName:
                                event.target.value,

                            })
                          }

                        />

                      </div>

                    </div>


                    {/* SORT */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">

                      <div className="form-group">

                        <label>
                          Sort Order
                        </label>

                        <input

                          type="number"

                          min="1"

                          className="form-control"

                          value={
                            editDept.sortOrder ||
                            1
                          }

                          onChange={(
                            event
                          ) =>
                            setEditDept({

                              ...editDept,

                              sortOrder:
                                event.target.value,

                            })
                          }

                        />

                      </div>

                    </div>


                  </div>


                  {/* ==========================================
                      SCHEME
                  ========================================== */}

                  <div className="form-group">


                    <label className="d-block">

                      Academic Scheme

                    </label>


                    <div className="d-flex flex-wrap">


                      <label className="mr-3 mb-2">

                        <input

                          type="radio"

                          checked={
                            editDept.schemeType ===
                            "semester"
                          }

                          onChange={() =>
                            setEditDept({

                              ...editDept,

                              schemeType:
                                "semester",

                              schemeValues:
                                [],

                            })
                          }

                        />

                        {" "}
                        Semester Wise

                      </label>


                      <label className="mb-2">

                        <input

                          type="radio"

                          checked={
                            editDept.schemeType ===
                            "year"
                          }

                          onChange={() =>
                            setEditDept({

                              ...editDept,

                              schemeType:
                                "year",

                              schemeValues:
                                [],

                            })
                          }

                        />

                        {" "}
                        Year Wise

                      </label>


                    </div>


                  </div>


                  {/* ==========================================
                      ADD VALUE
                  ========================================== */}

                  <div className="form-group">


                    <label>

                      Add Scheme Value

                    </label>


                    <div className="d-flex">


                      <input

                        className="form-control mr-2"

                        placeholder={
                          editDept.schemeType ===
                          "year"

                            ? "1, 2, 3..."

                            : "I, II, III..."
                        }

                        value={
                          editTempValue
                        }

                        onChange={(
                          event
                        ) =>
                          setEditTempValue(
                            event.target.value
                          )
                        }

                      />


                      <button

                        type="button"

                        className="btn btn-success"

                        onClick={
                          addEditSchemeValue
                        }

                      >

                        +

                      </button>


                    </div>


                  </div>


                  {/* ==========================================
                      VALUES
                  ========================================== */}

                  <div className="mb-3">


                    <div className="d-flex flex-wrap">


                      {(
                        editDept.schemeValues ||
                        []
                      ).map(
                        (
                          value,
                          index
                        ) => (

                          <span

                            key={
                              `${value}_${index}`
                            }

                            className="badge bg-danger mr-2 mb-2"

                            style={{
                              color:
                                "#fff",
                              borderRadius:
                                "0px",
                            }}

                          >

                            {value}


                            <span

                              style={{
                                cursor:
                                  "pointer",
                                marginLeft:
                                  "7px",
                              }}

                              onClick={() =>
                                deleteEditSchemeValue(
                                  index
                                )
                              }

                            >

                              ×

                            </span>


                          </span>

                        )
                      )}


                    </div>


                  </div>


                </div>


                {/* FOOTER */}

                <div className="modal-footer">


                  <div className="d-flex flex-wrap justify-content-end w-100">


                    <button

                      type="button"

                      className="btn btn-secondary mr-2 mb-1"

                      onClick={() => {

                        setEditDept(
                          null
                        );

                        setEditTempValue(
                          ""
                        );

                      }}

                    >

                      Cancel

                    </button>


                    <button

                      type="button"

                      className="btn btn-primary mb-1"

                      onClick={
                        updateDepartment
                      }

                      disabled={
                        loading
                      }

                    >

                      {
                        loading
                          ? "Saving..."
                          : "Save Changes"
                      }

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


export default AdminAddDepartmentPage;
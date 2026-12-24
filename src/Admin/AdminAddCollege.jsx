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
  ref,
  uploadBytes,
  getDownloadURL,
} from "firebase/storage";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
  storage,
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
  email: "",
  phone: "",
  address: "",
};


/* ============================================================
   ROLE NORMALIZER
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

const AdminAddCollegePage = () => {


  /* ============================================================
     PAGE PERMISSIONS

     activeRole comes from the role selected
     from the top ERP navbar.

     Multi-role example:

     User roles:
     superAdmin + faculty

     Top selected:
     faculty

     activeRole:
     faculty

     Therefore faculty permission is applied.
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
     SUPER ADMIN CHECK

     Only the currently ACTIVE role matters.
  ============================================================ */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) ===
    "superadmin";


  /* ============================================================
     FORM STATES
  ============================================================ */

  const [
    form,
    setForm,
  ] = useState(
    EMPTY_FORM
  );


  const [
    logoFile,
    setLogoFile,
  ] = useState(null);


  const [
    colleges,
    setColleges,
  ] = useState([]);


  const [
    loading,
    setLoading,
  ] = useState(false);


  const [
    pageLoading,
    setPageLoading,
  ] = useState(false);


  const [
    success,
    setSuccess,
  ] = useState("");


  /* ============================================================
     MODAL STATES
  ============================================================ */

  const [
    editCollege,
    setEditCollege,
  ] = useState(null);


  const [
    editLogoFile,
    setEditLogoFile,
  ] = useState(null);


  const [
    deleteCollege,
    setDeleteCollege,
  ] = useState(null);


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
     CURRENT USER COLLEGE

     Supports both possible fields:
     collegeId
     college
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
               FIRST TRY:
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
               FALLBACK:
               SEARCH USER BY EMAIL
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
              "Current ERP user error:",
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
     LOAD COLLEGE DATA

     SUPER ADMIN:
     All colleges

     OTHER ROLE:
     Only user's own college
  ============================================================ */

  useEffect(() => {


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

      return;

    }


    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {

      setColleges([]);


      setScopeError(
        "No college is assigned to your ERP user account."
      );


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
     FETCH COLLEGES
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


        setPageLoading(
          true
        );


        /* ======================================================
           SUPER ADMIN
           FETCH ALL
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
                document
              ) => ({

                id:
                  document.id,

                ...document.data(),

              })
            )

          );


          setScopeError(
            ""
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


          setScopeError(
            "No college is assigned to your ERP user account."
          );


          return;

        }


        /*
         * Directly fetch the user's college.
         */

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


          setScopeError(
            ""
          );


          return;

        }


        /*
         * Fallback:
         *
         * In case collegeId is not document ID
         * but stored as another identifier.
         */

        const allSnapshot =
          await getDocs(

            collection(
              db,
              "colleges"
            )

          );


        const matchedCollege =
          allSnapshot.docs

            .map(
              (
                document
              ) => ({

                id:
                  document.id,

                ...document.data(),

              })
            )

            .find(
              (
                college
              ) =>

                college.id ===
                  currentUserCollegeId ||

                college.collegeId ===
                  currentUserCollegeId ||

                college.code ===
                  currentUserCollegeId

            );


        if (
          matchedCollege
        ) {


          setColleges([
            matchedCollege,
          ]);


          setScopeError(
            ""
          );


        } else {


          setColleges([]);


          setScopeError(
            "Your assigned college could not be found."
          );


        }


      } catch (error) {


        console.error(
          "College loading error:",
          error
        );


        setColleges([]);


        setScopeError(
          error.message ||
          "Unable to load college data."
        );


      } finally {


        setPageLoading(
          false
        );


      }

    };


  /* ============================================================
     CURRENT COLLEGE NAME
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

          colleges[0]?.name ||

          currentERPUser?.collegeName ||

          "-"

        );


      },
      [
        colleges,
        currentERPUser,
        isSuperAdmin,
      ]
    );


  /* ============================================================
     HANDLE FORM CHANGE
  ============================================================ */

  const handleChange = (
    event
  ) => {


    if (
      !canAdd ||
      !isSuperAdmin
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
          value,

      })
    );


  };


  /* ============================================================
     CREATE COLLEGE

     Global master operation.

     Therefore BOTH required:

     1. Active role = superAdmin
     2. Add permission = true
  ============================================================ */

  const createCollege =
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
        !isSuperAdmin
      ) {


        alert(
          "Only Super Admin can create a new college."
        );


        return;

      }


      if (
        !form.name.trim() ||
        !form.code.trim()
      ) {


        alert(
          "College name and code are required."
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
           CHECK DUPLICATE CODE
        ====================================================== */

        const duplicateQuery =
          query(

            collection(
              db,
              "colleges"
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
            "College code already exists."
          );


          return;

        }


        let logoUrl =
          "";


        /* ======================================================
           OPTIONAL LOGO
        ====================================================== */

        if (
          logoFile
        ) {


          const logoRef =
            ref(

              storage,

              `college_logos/${form.code
                .trim()
                .toUpperCase()}_${Date.now()}`

            );


          await uploadBytes(
            logoRef,
            logoFile
          );


          logoUrl =
            await getDownloadURL(
              logoRef
            );


        }


        /* ======================================================
           CREATE
        ====================================================== */

        await addDoc(

          collection(
            db,
            "colleges"
          ),

          {

            name:
              form.name.trim(),

            code:
              form.code
                .trim()
                .toUpperCase(),

            email:
              form.email.trim(),

            phone:
              form.phone.trim(),

            address:
              form.address.trim(),

            logoUrl,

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


        setLogoFile(
          null
        );


        /*
         * Reset file input visually.
         */

        const fileInput =
          document.getElementById(
            "collegeLogoInput"
          );


        if (
          fileInput
        ) {

          fileInput.value =
            "";

        }


        setSuccess(
          "College created successfully."
        );


        await fetchColleges();


      } catch (error) {


        console.error(
          "Create college error:",
          error
        );


        alert(
          error.message ||
          "Unable to create college."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     CHECK COLLEGE ACCESS

     SUPER ADMIN:
     Any college

     OTHER:
     Own college only
  ============================================================ */

  const canAccessCollege = (
    college
  ) => {


    if (
      isSuperAdmin
    ) {

      return true;

    }


    if (
      !college ||
      !currentUserCollegeId
    ) {

      return false;

    }


    return (

      college.id ===
        currentUserCollegeId ||

      college.collegeId ===
        currentUserCollegeId ||

      college.code ===
        currentUserCollegeId

    );


  };


  /* ============================================================
     STATUS TOGGLE

     Status change = EDIT permission
  ============================================================ */

  const toggleStatus =
    async (
      college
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
          college
        )
      ) {


        alert(
          "You cannot modify another college."
        );


        return;

      }


      try {


        await updateDoc(

          doc(
            db,
            "colleges",
            college.id
          ),

          {

            status:
              college.status ===
              "active"

                ? "inactive"

                : "active",

            updatedAt:
              serverTimestamp(),

          }

        );


        await fetchColleges();


      } catch (error) {


        console.error(
          "Status update:",
          error
        );


        alert(
          error.message ||
          "Unable to update status."
        );


      }

    };


  /* ============================================================
     OPEN EDIT
  ============================================================ */

  const openEditCollege = (
    college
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
        college
      )
    ) {


      alert(
        "You cannot edit another college."
      );


      return;

    }


    setEditCollege({

      ...college,

      name:
        college.name ||
        "",

      code:
        college.code ||
        "",

      email:
        college.email ||
        "",

      phone:
        college.phone ||
        "",

      address:
        college.address ||
        "",

    });


    setEditLogoFile(
      null
    );


  };


  /* ============================================================
     UPDATE COLLEGE
  ============================================================ */

  const updateCollege =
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
        !editCollege
      ) {

        return;

      }


      if (
        !canAccessCollege(
          editCollege
        )
      ) {


        alert(
          "You cannot edit another college."
        );


        return;

      }


      if (
        !editCollege.name.trim() ||
        !editCollege.code.trim()
      ) {


        alert(
          "College name and code are required."
        );


        return;

      }


      try {


        setLoading(
          true
        );


        let logoUrl =
          editCollege.logoUrl ||
          "";


        /* ======================================================
           REPLACE LOGO
        ====================================================== */

        if (
          editLogoFile
        ) {


          const logoRef =
            ref(

              storage,

              `college_logos/${editCollege.code
                .trim()
                .toUpperCase()}_${Date.now()}`

            );


          await uploadBytes(
            logoRef,
            editLogoFile
          );


          logoUrl =
            await getDownloadURL(
              logoRef
            );


        }


        await updateDoc(

          doc(
            db,
            "colleges",
            editCollege.id
          ),

          {

            name:
              editCollege.name.trim(),

            code:
              editCollege.code
                .trim()
                .toUpperCase(),

            email:
              editCollege.email.trim(),

            phone:
              editCollege.phone.trim(),

            address:
              editCollege.address.trim(),

            logoUrl,

            updatedAt:
              serverTimestamp(),

            updatedBy:
              auth.currentUser?.uid ||
              "",

          }

        );


        setEditCollege(
          null
        );


        setEditLogoFile(
          null
        );


        await fetchColleges();


        alert(
          "College updated successfully."
        );


      } catch (error) {


        console.error(
          "Update college error:",
          error
        );


        alert(
          error.message ||
          "Unable to update college."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     OPEN DELETE
  ============================================================ */

  const openDeleteCollege = (
    college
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
        college
      )
    ) {


      alert(
        "You cannot delete another college."
      );


      return;

    }


    setDeleteCollege(
      college
    );


  };


  /* ============================================================
     DELETE COLLEGE
  ============================================================ */

  const confirmDelete =
    async () => {


      if (
        !canDelete
      ) {


        alert(
          "You do not have Delete permission."
        );


        return;

      }


      if (
        !deleteCollege
      ) {

        return;

      }


      if (
        !canAccessCollege(
          deleteCollege
        )
      ) {


        alert(
          "You cannot delete another college."
        );


        return;

      }


      try {


        setLoading(
          true
        );


        await deleteDoc(

          doc(
            db,
            "colleges",
            deleteCollege.id
          )

        );


        setDeleteCollege(
          null
        );


        await fetchColleges();


        alert(
          "College deleted successfully."
        );


      } catch (error) {


        console.error(
          "Delete college error:",
          error
        );


        alert(
          error.message ||
          "Unable to delete college."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     IF ROLE/PERMISSION CHANGES WHILE MODAL OPEN
  ============================================================ */

  useEffect(() => {


    if (
      !canEdit
    ) {

      setEditCollege(
        null
      );


      setEditLogoFile(
        null
      );

    }


    if (
      !canDelete
    ) {

      setDeleteCollege(
        null
      );

    }


  }, [
    canEdit,
    canDelete,
    activeRole,
  ]);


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
              Create New College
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
              College Master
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

            College Master

          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {/* ======================================================
            COLLEGE SCOPE MESSAGE
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                College access restricted to{" "}

                <strong>

                  {currentCollegeName}

                </strong>

                .

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            ERROR
        ====================================================== */}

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
              CREATE COLLEGE

              Only:
              Super Admin + Add permission
          ==================================================== */}

          {isSuperAdmin &&
            canAdd && (

            <div className="col-xl-4 col-lg-4 col-md-5 col-sm-12 col-12">


              <div className="card">


                <div className="card-header">

                  <div className="card-title">

                    <u>
                      Create New College
                    </u>

                  </div>

                </div>


                <div className="card-body">


                  {success && (

                    <div className="alert alert-success">

                      {success}

                    </div>

                  )}


                  <form
                    onSubmit={
                      createCollege
                    }
                  >


                    <div className="form-group">

                      <label>
                        College Name
                      </label>

                      <input

                        className="form-control"

                        name="name"

                        placeholder="College Name"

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
                        College Code
                      </label>

                      <input

                        className="form-control"

                        name="code"

                        placeholder="College Code"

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
                        Email
                      </label>

                      <input

                        type="email"

                        className="form-control"

                        name="email"

                        placeholder="Email"

                        value={
                          form.email
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    <div className="form-group">

                      <label>
                        Phone
                      </label>

                      <input

                        className="form-control"

                        name="phone"

                        placeholder="Phone"

                        value={
                          form.phone
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    <div className="form-group">

                      <label>
                        Address
                      </label>

                      <textarea

                        className="form-control"

                        name="address"

                        placeholder="Address"

                        rows="3"

                        value={
                          form.address
                        }

                        onChange={
                          handleChange
                        }

                      />

                    </div>


                    {/* LOGO */}

                    <div className="form-group">

                      <label>

                        College Logo
                        <small className="text-muted ml-1">
                          (Optional)
                        </small>

                      </label>


                      <input

                        id="collegeLogoInput"

                        type="file"

                        className="form-control"

                        accept="image/*"

                        onChange={(
                          event
                        ) =>
                          setLogoFile(
                            event.target
                              .files?.[0] ||
                            null
                          )
                        }

                      />

                    </div>


                    <button

                      type="submit"

                      className="btn btn-primary"

                      disabled={
                        loading
                      }

                    >

                      {
                        loading
                          ? "Creating..."
                          : "Create College"
                      }

                    </button>


                  </form>


                </div>


              </div>


            </div>

          )}


          {/* ====================================================
              IF NON SUPER ADMIN OR NO ADD

              LIST USES FULL WIDTH
          ==================================================== */}

          <div

            className={

              isSuperAdmin &&
              canAdd

                ? "col-xl-8 col-lg-8 col-md-7 col-sm-12 col-12"

                : "col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12"

            }

          >


            <div className="card">


              {/* HEADER */}

              <div className="card-header">


                <div className="row align-items-center w-100">


                  <div className="col-md-7 col-sm-12 mb-2 mb-md-0">


                    <div className="card-title">

                      <u>

                        Registered Colleges

                      </u>

                    </div>


                  </div>


                  <div className="col-md-5 col-sm-12 text-md-right">


                    <button

                      type="button"

                      className="btn btn-primary btn-sm"

                      onClick={
                        fetchColleges
                      }

                      disabled={
                        pageLoading
                      }

                    >

                      {
                        pageLoading
                          ? "Loading..."
                          : "Refresh"
                      }

                    </button>


                  </div>


                </div>


              </div>


              {/* TABLE */}

              <div className="card-body p-0">


                {pageLoading ? (


                  <div className="text-center p-4">


                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="text-muted mt-2">

                      Loading colleges...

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
                            Logo
                          </th>


                          <th>
                            Name
                          </th>


                          <th>
                            Code
                          </th>


                          <th>
                            Email
                          </th>


                          <th>
                            Phone
                          </th>


                          <th>
                            Status
                          </th>


                          <th
                            style={{
                              minWidth:
                                "230px",
                            }}
                          >

                            Actions

                          </th>


                        </tr>


                      </thead>


                      <tbody>


                        {colleges.map(
                          (
                            college
                          ) => (

                            <tr
                              key={
                                college.id
                              }
                            >


                              {/* LOGO */}

                              <td>


                                {college.logoUrl ? (

                                  <img

                                    src={
                                      college.logoUrl
                                    }

                                    alt="logo"

                                    style={{

                                      width:
                                        "42px",

                                      height:
                                        "42px",

                                      objectFit:
                                        "contain",

                                    }}

                                  />

                                ) : (

                                  <span className="text-muted">

                                    No Logo

                                  </span>

                                )}


                              </td>


                              {/* NAME */}

                              <td>

                                <strong>

                                  {college.name}

                                </strong>

                              </td>


                              {/* CODE */}

                              <td>

                                {college.code}

                              </td>


                              {/* EMAIL */}

                              <td>

                                {
                                  college.email ||
                                  "-"
                                }

                              </td>


                              {/* PHONE */}

                              <td>

                                {
                                  college.phone ||
                                  "-"
                                }

                              </td>


                              {/* STATUS */}

                              <td>


                                <span

                                  className={

                                    `badge ${
                                      college.status ===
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
                                    college.status ||
                                    "inactive"
                                  }

                                </span>


                              </td>


                              {/* ACTIONS */}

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
                                          college
                                        )
                                      }

                                    >

                                      {
                                        college.status ===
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
                                        openEditCollege(
                                          college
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
                                        openDeleteCollege(
                                          college
                                        )
                                      }

                                    >

                                      Delete

                                    </button>

                                  )}


                                  {!canEdit &&
                                    !canDelete && (

                                    <span className="text-muted">

                                      No actions available

                                    </span>

                                  )}


                                </div>


                              </td>


                            </tr>

                          )
                        )}


                        {colleges.length ===
                          0 && (

                          <tr>


                            <td
                              colSpan="7"
                              className="text-center p-4"
                            >

                              No colleges found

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

        {editCollege &&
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

                    Edit College

                  </h5>


                  <button

                    type="button"

                    className="close"

                    onClick={() => {

                      setEditCollege(
                        null
                      );

                      setEditLogoFile(
                        null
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
                          College Name
                        </label>


                        <input

                          className="form-control"

                          placeholder="College Name"

                          value={
                            editCollege.name
                          }

                          onChange={(
                            event
                          ) =>
                            setEditCollege({

                              ...editCollege,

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
                          College Code
                        </label>


                        <input

                          className="form-control"

                          placeholder="College Code"

                          value={
                            editCollege.code
                          }

                          onChange={(
                            event
                          ) =>
                            setEditCollege({

                              ...editCollege,

                              code:
                                event.target.value,

                            })
                          }

                        />


                      </div>


                    </div>


                    {/* EMAIL */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                      <div className="form-group">


                        <label>
                          Email
                        </label>


                        <input

                          type="email"

                          className="form-control"

                          placeholder="Email"

                          value={
                            editCollege.email ||
                            ""
                          }

                          onChange={(
                            event
                          ) =>
                            setEditCollege({

                              ...editCollege,

                              email:
                                event.target.value,

                            })
                          }

                        />


                      </div>


                    </div>


                    {/* PHONE */}

                    <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                      <div className="form-group">


                        <label>
                          Phone
                        </label>


                        <input

                          className="form-control"

                          placeholder="Phone"

                          value={
                            editCollege.phone ||
                            ""
                          }

                          onChange={(
                            event
                          ) =>
                            setEditCollege({

                              ...editCollege,

                              phone:
                                event.target.value,

                            })
                          }

                        />


                      </div>


                    </div>


                    {/* ADDRESS */}

                    <div className="col-12">


                      <div className="form-group">


                        <label>
                          Address
                        </label>


                        <textarea

                          className="form-control"

                          rows="3"

                          placeholder="Address"

                          value={
                            editCollege.address ||
                            ""
                          }

                          onChange={(
                            event
                          ) =>
                            setEditCollege({

                              ...editCollege,

                              address:
                                event.target.value,

                            })
                          }

                        />


                      </div>


                    </div>


                  </div>


                  {/* CURRENT LOGO */}

                  {editCollege.logoUrl && (

                    <div className="form-group">


                      <label>
                        Current Logo
                      </label>


                      <div>


                        <img

                          src={
                            editCollege.logoUrl
                          }

                          alt="College Logo"

                          style={{

                            width:
                              "70px",

                            height:
                              "70px",

                            objectFit:
                              "contain",

                            border:
                              "1px solid #ddd",

                            padding:
                              "5px",

                          }}

                        />


                      </div>


                    </div>

                  )}


                  {/* REPLACE LOGO */}

                  <div className="form-group">


                    <label>

                      Replace Logo

                      <small className="text-muted ml-1">

                        (Optional)

                      </small>

                    </label>


                    <input

                      type="file"

                      className="form-control"

                      accept="image/*"

                      onChange={(
                        event
                      ) =>
                        setEditLogoFile(
                          event.target
                            .files?.[0] ||
                          null
                        )
                      }

                    />


                  </div>


                </div>


                {/* FOOTER */}

                <div className="modal-footer">


                  <div className="d-flex flex-wrap justify-content-end w-100">


                    <button

                      type="button"

                      className="btn btn-secondary mr-2 mb-1"

                      onClick={() => {

                        setEditCollege(
                          null
                        );

                        setEditLogoFile(
                          null
                        );

                      }}

                    >

                      Cancel

                    </button>


                    <button

                      type="button"

                      className="btn btn-primary mb-1"

                      onClick={
                        updateCollege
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


        {/* ======================================================
            DELETE MODAL
        ====================================================== */}

        {deleteCollege &&
          canDelete && (


          <div

            className="modal show d-block"

            style={{

              background:
                "rgba(0,0,0,.5)",

              overflowY:
                "auto",

            }}

          >


            <div className="modal-dialog">


              <div className="modal-content">


                <div className="modal-header">


                  <h5 className="modal-title">

                    Confirm Delete

                  </h5>


                  <button

                    type="button"

                    className="close"

                    onClick={() =>
                      setDeleteCollege(
                        null
                      )
                    }

                  >

                    <span>
                      ×
                    </span>

                  </button>


                </div>


                <div className="modal-body">


                  <p>

                    Delete{" "}

                    <strong>

                      {
                        deleteCollege.name
                      }

                    </strong>

                    ?

                  </p>


                  <div className="alert alert-warning mb-0">

                    This action cannot be undone.

                  </div>


                </div>


                <div className="modal-footer">


                  <div className="d-flex flex-wrap justify-content-end w-100">


                    <button

                      type="button"

                      className="btn btn-secondary mr-2 mb-1"

                      onClick={() =>
                        setDeleteCollege(
                          null
                        )
                      }

                    >

                      Cancel

                    </button>


                    <button

                      type="button"

                      className="btn btn-danger mb-1"

                      onClick={
                        confirmDelete
                      }

                      disabled={
                        loading
                      }

                    >

                      {
                        loading
                          ? "Deleting..."
                          : "Delete"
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


export default AdminAddCollegePage;
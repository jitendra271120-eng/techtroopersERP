import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  collection,
  getDocs,
  getDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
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
   ROLE HELPER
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

const AdminViewUsers = () => {


  /* ============================================================
     PAGE PERMISSIONS

     IMPORTANT:

     activeRole comes from top ERP role selector.

     If multi-role user switches:

     Super Admin -> Faculty

     activeRole becomes faculty and Faculty permissions
     are immediately applied.
  ============================================================ */

  const {

    activeRole,

    pagePath,

    loading: permissionLoading,

    error: permissionError,

    canView,

    canEdit,

    canDelete,

    canExport,

  } = usePagePermissions();


  /* ============================================================
     SUPER ADMIN SCOPE

     ONLY when currently selected role is superAdmin
     can all colleges be viewed.
  ============================================================ */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) === "superadmin";


  /* ============================================================
     STATES
  ============================================================ */

  const [
    users,
    setUsers,
  ] = useState([]);


  const [
    colleges,
    setColleges,
  ] = useState([]);


  const [
    departments,
    setDepartments,
  ] = useState([]);


  const [
    roles,
    setRoles,
  ] = useState([]);


  const [
    editUser,
    setEditUser,
  ] = useState(null);


  const [
    loading,
    setLoading,
  ] = useState(false);


  const [
    dataLoading,
    setDataLoading,
  ] = useState(false);


  const [
    searchText,
    setSearchText,
  ] = useState("");


  /* ============================================================
     CURRENT LOGGED-IN ERP USER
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
     FILTERS
  ============================================================ */

  const [
    filters,
    setFilters,
  ] = useState({

    collegeId: "",

    departmentId: "",

    role: "",

    status: "",

  });


  /* ============================================================
     CURRENT USER COLLEGE
  ============================================================ */

  const currentUserCollegeId =
    currentERPUser?.collegeId ||
    currentERPUser?.college ||
    "";


  /* ============================================================
     FIND LOGGED-IN ERP USER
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
               FIRST:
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
               SEARCH BY EMAIL
            ================================================== */

            if (
              !userData &&
              firebaseUser.email
            ) {


              const emailQuery =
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


              const emailSnapshot =
                await getDocs(
                  emailQuery
                );


              if (
                !emailSnapshot.empty
              ) {

                userData = {

                  id:
                    emailSnapshot.docs[
                      0
                    ].id,

                  ...emailSnapshot.docs[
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
              "Unable to determine current user's college."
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
     APPLY COLLEGE SCOPE

     superAdmin:
     college is optional

     everyone else:
     logged-in user's college is automatically selected
  ============================================================ */

  useEffect(() => {


    if (
      currentUserLoading
    ) {

      return;

    }


    /* ==========================================================
       SUPER ADMIN
    ========================================================== */

    if (
      isSuperAdmin
    ) {


      setScopeError(
        ""
      );


      setFilters(
        (
          previous
        ) => ({

          ...previous,

          /*
           * Keep existing college filter
           * when switching back to Super Admin.
           */

          collegeId:
            previous.collegeId || "",

        })
      );


      return;

    }


    /* ==========================================================
       NON SUPER ADMIN
    ========================================================== */

    if (
      !currentUserCollegeId
    ) {


      setScopeError(
        "No college is assigned to your ERP user account."
      );


      setFilters(
        (
          previous
        ) => ({

          ...previous,

          collegeId: "",

          departmentId: "",

        })
      );


      return;

    }


    setScopeError(
      ""
    );


    setFilters(
      (
        previous
      ) => ({

        ...previous,

        collegeId:
          currentUserCollegeId,

        departmentId:
          previous.collegeId ===
            currentUserCollegeId

            ? previous.departmentId

            : "",

      })
    );


  }, [
    isSuperAdmin,
    currentUserCollegeId,
    currentUserLoading,
  ]);


  /* ============================================================
     INITIAL / ROLE BASED LOAD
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

      setUsers([]);

      return;

    }


    loadPageData();


  }, [
    permissionLoading,
    canView,
    currentUserLoading,
    currentUserCollegeId,
    isSuperAdmin,
    activeRole,
  ]);


  /* ============================================================
     LOAD COMPLETE PAGE DATA
  ============================================================ */

  const loadPageData =
    async () => {


      try {


        setDataLoading(
          true
        );


        await Promise.all([

          fetchUsers(),

          fetchColleges(),

          fetchDepartments(),

          fetchRoles(),

        ]);


      } catch (error) {


        console.error(
          "Page data loading:",
          error
        );


      } finally {


        setDataLoading(
          false
        );


      }


    };


  /* ============================================================
     FETCH USERS

     superAdmin:
     all users

     other roles:
     only users from own college
  ============================================================ */

  const fetchUsers =
    async () => {


      if (
        !canView
      ) {

        setUsers([]);

        return;

      }


      try {


        let snapshot;


        /* ======================================================
           SUPER ADMIN
        ====================================================== */

        if (
          isSuperAdmin
        ) {


          snapshot =
            await getDocs(

              collection(
                db,
                "users"
              )

            );


        }


        /* ======================================================
           COLLEGE USER
        ====================================================== */

        else {


          if (
            !currentUserCollegeId
          ) {

            setUsers([]);

            return;

          }


          const collegeQuery =
            query(

              collection(
                db,
                "users"
              ),

              where(
                "collegeId",
                "==",
                currentUserCollegeId
              )

            );


          snapshot =
            await getDocs(
              collegeQuery
            );


        }


        const data =
          snapshot.docs.map(
            (
              document
            ) => {


              const user =
                document.data();


              return {

                id:
                  document.id,

                ...user,

                roles:
                  Array.isArray(
                    user.roles
                  )

                    ? user.roles

                    : user.role

                      ? [
                        user.role,
                      ]

                      : [],

              };


            }
          );


        setUsers(
          data
        );


      } catch (error) {


        console.error(
          "Users loading:",
          error
        );


        setUsers([]);


      }

    };


  /* ============================================================
     FETCH COLLEGES

     superAdmin:
     all colleges

     other roles:
     only own college
  ============================================================ */

  const fetchColleges =
    async () => {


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
                document
              ) => ({

                id:
                  document.id,

                ...document.data(),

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


        } else {


          /*
           * Fallback in case college ID is stored differently.
           */

          const allSnapshot =
            await getDocs(

              collection(
                db,
                "colleges"
              )

            );


          const college =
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
                  item
                ) =>
                  item.id ===
                  currentUserCollegeId
              );


          setColleges(
            college
              ? [college]
              : []
          );


        }


      } catch (error) {


        console.error(
          "College loading:",
          error
        );


        setColleges([]);


      }

    };


  /* ============================================================
     FETCH DEPARTMENTS

     superAdmin:
     all

     others:
     only own college departments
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

            setDepartments([]);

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


        setDepartments(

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


      } catch (error) {


        console.error(
          "Department loading:",
          error
        );


        setDepartments([]);


      }

    };


  /* ============================================================
     FETCH ROLES
  ============================================================ */

  const fetchRoles =
    async () => {


      try {


        const roleQuery =
          query(

            collection(
              db,
              "role_master"
            ),

            where(
              "status",
              "==",
              "active"
            )

          );


        const snapshot =
          await getDocs(
            roleQuery
          );


        const list =
          snapshot.docs

            .map(
              (
                document
              ) => ({

                id:
                  document.data()
                    .value,

                label:
                  document.data()
                    .label,

              })
            )

            .filter(
              (
                role
              ) =>
                role.id !==
                "student"
            );


        setRoles(
          list
        );


      } catch (error) {


        console.error(
          "Role loading:",
          error
        );


        setRoles([]);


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
          college.id === id
      )?.name ||
      "-"
    );

  };


  const getDepartmentName = (
    id
  ) => {

    return (
      departments.find(
        (
          department
        ) =>
          department.id === id
      )?.name ||
      "-"
    );

  };


  const getRoleNames = (
    roleArray = []
  ) => {

    return roleArray

      .filter(
        (
          role
        ) =>
          role !==
          "student"
      )

      .map(
        (
          role
        ) =>
          roles.find(
            (
              item
            ) =>
              item.id ===
              role
          )?.label ||
          role
      )

      .filter(
        Boolean
      )

      .join(", ");

  };


  /* ============================================================
     CURRENT COLLEGE NAME
  ============================================================ */

  const currentCollegeName =
    useMemo(
      () => {

        if (
          !currentUserCollegeId
        ) {

          return "-";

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
      ]
    );


  /* ============================================================
     DEPARTMENTS FOR FILTER
  ============================================================ */

  const filterDepartments =
    useMemo(
      () => {


        if (
          !filters.collegeId
        ) {

          return departments;

        }


        return departments.filter(
          (
            department
          ) =>

            !department.collegeId ||

            department.collegeId ===
            filters.collegeId

        );


      },
      [
        departments,
        filters.collegeId,
      ]
    );


  /* ============================================================
     FILTER USERS
  ============================================================ */

  const filteredUsers =
    useMemo(
      () => {


        const text =
          searchText
            .toLowerCase()
            .trim();


        return users

          /* ====================================================
             STUDENT EXCLUDED
          ==================================================== */

          .filter(
            (
              user
            ) =>
              !user.roles.includes(
                "student"
              )
          )


          /* ====================================================
             EXTRA COLLEGE SAFETY

             Even if unexpected users somehow enter state,
             non-superAdmin can never see another college.
          ==================================================== */

          .filter(
            (
              user
            ) =>

              isSuperAdmin ||

              (
                currentUserCollegeId &&
                user.collegeId ===
                currentUserCollegeId
              )

          )


          .filter(
            (
              user
            ) => {


              const searchMatch =
                !text

                  ? true

                  : [

                    user.name,

                    user.email,

                    getCollegeName(
                      user.collegeId
                    ),

                    getDepartmentName(
                      user.departmentId
                    ),

                    getRoleNames(
                      user.roles
                    ),

                    user.status,

                  ]

                    .join(" ")

                    .toLowerCase()

                    .includes(
                      text
                    );


              const collegeMatch =
                isSuperAdmin

                  ? (
                    !filters.collegeId ||

                    user.collegeId ===
                    filters.collegeId
                  )

                  : (
                    user.collegeId ===
                    currentUserCollegeId
                  );


              const departmentMatch =
                !filters.departmentId ||

                user.departmentId ===
                filters.departmentId;


              const statusMatch =
                !filters.status ||

                user.status ===
                filters.status;


              const roleMatch =
                !filters.role ||

                user.roles.includes(
                  filters.role
                );


              return (

                searchMatch &&

                collegeMatch &&

                departmentMatch &&

                statusMatch &&

                roleMatch

              );


            }
          );


      },
      [

        users,

        searchText,

        filters,

        colleges,

        departments,

        roles,

        isSuperAdmin,

        currentUserCollegeId,

      ]
    );


  /* ============================================================
     ANALYTICS
  ============================================================ */

  const analytics =
    useMemo(
      () => {


        const total =
          filteredUsers.length;


        const active =
          filteredUsers.filter(
            (
              user
            ) =>
              user.status ===
              "active"
          ).length;


        const inactive =
          filteredUsers.filter(
            (
              user
            ) =>
              user.status ===
              "inactive"
          ).length;


        const multiRole =
          filteredUsers.filter(
            (
              user
            ) =>
              user.roles.length >
              1
          ).length;


        return {

          total,

          active,

          inactive,

          multiRole,

        };


      },
      [
        filteredUsers,
      ]
    );


  /* ============================================================
     OPEN EDIT
  ============================================================ */

  const openEditUser = (
    user
  ) => {


    if (
      !canEdit
    ) {


      alert(
        "You do not have Edit permission."
      );


      return;


    }


    /* ==========================================================
       COLLEGE SECURITY
    ========================================================== */

    if (
      !isSuperAdmin &&
      user.collegeId !==
      currentUserCollegeId
    ) {


      alert(
        "You cannot edit users from another college."
      );


      return;


    }


    setEditUser({

      ...user,

      roles:
        Array.isArray(
          user.roles
        )
          ? [...user.roles]
          : [],

      /*
       * Non-superAdmin college is forcibly applied.
       */

      collegeId:
        isSuperAdmin

          ? user.collegeId ||
          ""

          : currentUserCollegeId,

    });


  };


  /* ============================================================
     UPDATE USER
  ============================================================ */

  const updateUser =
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
        !editUser
      ) {

        return;

      }


      /* ========================================================
         COLLEGE SECURITY
      ======================================================== */

      if (
        !isSuperAdmin &&
        editUser.collegeId !==
        currentUserCollegeId
      ) {


        alert(
          "You cannot move or edit a user outside your college."
        );


        return;


      }


      if (

        !editUser.name ||

        !editUser.email ||

        !Array.isArray(
          editUser.roles
        ) ||

        editUser.roles.length ===
        0

      ) {


        alert(
          "Name, Email and at least one Role are required."
        );


        return;


      }


      const duplicate =
        users.find(
          (
            user
          ) =>

            String(
              user.email ||
              ""
            )
              .trim()
              .toLowerCase() ===

            String(
              editUser.email ||
              ""
            )
              .trim()
              .toLowerCase()

            &&

            user.id !==
            editUser.id

        );


      if (
        duplicate
      ) {


        alert(
          "Email already exists."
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
            "users",
            editUser.id
          ),

          {

            name:
              editUser.name,

            email:
              editUser.email,

            collegeId:
              isSuperAdmin

                ? editUser.collegeId ||
                ""

                : currentUserCollegeId,

            departmentId:
              editUser.departmentId ||
              "",

            roles:
              editUser.roles,

            status:
              editUser.status,

          }

        );


        alert(
          "User updated successfully."
        );


        setEditUser(
          null
        );


        await fetchUsers();


      } catch (error) {


        console.error(
          "Update user:",
          error
        );


        alert(
          error.message ||
          "Unable to update user."
        );


      } finally {


        setLoading(
          false
        );


      }

    };


  /* ============================================================
     DELETE USER
  ============================================================ */

  const deleteUser =
    async (
      user
    ) => {


      if (
        !canDelete
      ) {


        alert(
          "You do not have Delete permission."
        );


        return;


      }


      /* ========================================================
         COLLEGE SECURITY
      ======================================================== */

      if (
        !isSuperAdmin &&
        user.collegeId !==
        currentUserCollegeId
      ) {


        alert(
          "You cannot delete users from another college."
        );


        return;


      }


      const confirmed =
        window.confirm(
          `Delete ${user.name || "this user"}?`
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
            "users",
            user.id
          )

        );


        await fetchUsers();


        alert(
          "User deleted successfully."
        );


      } catch (error) {


        console.error(
          "Delete user:",
          error
        );


        alert(
          error.message ||
          "Unable to delete user."
        );


      }

    };


  /* ============================================================
     ROLE TOGGLE
  ============================================================ */

  const toggleRole = (
    roleId
  ) => {


    if (
      !canEdit ||
      !editUser
    ) {

      return;

    }


    const exists =
      editUser.roles.includes(
        roleId
      );


    setEditUser({

      ...editUser,

      roles:
        exists

          ? editUser.roles.filter(
            (
              role
            ) =>
              role !==
              roleId
          )

          : [
            ...editUser.roles,
            roleId,
          ],

    });


  };


  /* ============================================================
     EXPORT EXCEL
  ============================================================ */

  const exportToExcel = () => {


    if (
      !canExport
    ) {


      alert(
        "You do not have Export permission."
      );


      return;


    }


    let table = `

      <table>

        <thead>

          <tr>

            <th>Name</th>

            <th>Email</th>

            <th>College</th>

            <th>Department</th>

            <th>Roles</th>

            <th>Status</th>

          </tr>

        </thead>

        <tbody>

    `;


    filteredUsers.forEach(
      (
        user
      ) => {


        table += `

          <tr>

            <td>
              ${user.name || ""}
            </td>

            <td>
              ${user.email || ""}
            </td>

            <td>
              ${getCollegeName(
          user.collegeId
        )}
            </td>

            <td>
              ${getDepartmentName(
          user.departmentId
        )}
            </td>

            <td>
              ${getRoleNames(
          user.roles
        )}
            </td>

            <td>
              ${user.status || ""}
            </td>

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

        [
          table,
        ],

        {

          type:
            "application/vnd.ms-excel",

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
      isSuperAdmin

        ? "erp_admins_all_colleges.xls"

        : `erp_admins_${currentCollegeName.replace(
          /\s+/g,
          "_"
        )}.xls`;


    link.click();


    URL.revokeObjectURL(
      url
    );


  };


  /* ============================================================
     RESET FILTERS
  ============================================================ */

  const resetFilters = () => {


    setSearchText(
      ""
    );


    setFilters({

      collegeId:
        isSuperAdmin

          ? ""

          : currentUserCollegeId,

      departmentId: "",

      role: "",

      status: "",

    });


  };


  /* ============================================================
     EDIT MODAL DEPARTMENTS
  ============================================================ */

  const editDepartments =
    useMemo(
      () => {


        if (
          !editUser?.collegeId
        ) {

          return [];

        }


        return departments.filter(
          (
            department
          ) =>

            !department.collegeId ||

            department.collegeId ===
            editUser.collegeId

        );


      },
      [
        departments,
        editUser,
      ]
    );


  /* ============================================================
     PERMISSION LOADING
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

              User Management

            </li>

            <li className="breadcrumb-item active">

              View All Admins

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


                  <div className="mt-2 text-muted">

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

              User Management

            </li>

            <li className="breadcrumb-item active">

              View All Admins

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

            User Management

          </li>

          <li className="breadcrumb-item active">

            View All Admins

          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {/* ======================================================
            SCOPE ERROR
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


        {/* ======================================================
            COLLEGE INFORMATION FOR NON SUPER ADMIN
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (

            <div className="row gutters">

              <div className="col-12">

                <div className="alert alert-info">

                  Showing data only for{" "}

                  <strong>
                    {currentCollegeName}
                  </strong>

                  .

                </div>

              </div>

            </div>

          )}


        {/* ======================================================
            ANALYTICS
        ====================================================== */}

        <div className="row gutters">


          <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-12">

            <div className="card">

              <div className="card-body text-center">

                <h6>
                  Total Users
                </h6>

                <h2>
                  {analytics.total}
                </h2>

                <div className="progress">

                  <div
                    className="progress-bar bg-primary"
                    style={{
                      width: "100%",
                    }}
                  />

                </div>

              </div>

            </div>

          </div>


          <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-12">

            <div className="card">

              <div className="card-body text-center">

                <h6>
                  Active Users
                </h6>

                <h2 className="text-success">

                  {analytics.active}

                </h2>

                <div className="progress">

                  <div
                    className="progress-bar bg-success"
                    style={{

                      width:
                        `${analytics.total

                          ? (
                            analytics.active /
                            analytics.total
                          ) * 100

                          : 0
                        }%`,

                    }}
                  />

                </div>

              </div>

            </div>

          </div>


          <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-12">

            <div className="card">

              <div className="card-body text-center">

                <h6>
                  Inactive Users
                </h6>

                <h2 className="text-danger">

                  {analytics.inactive}

                </h2>

                <div className="progress">

                  <div
                    className="progress-bar bg-danger"
                    style={{

                      width:
                        `${analytics.total

                          ? (
                            analytics.inactive /
                            analytics.total
                          ) * 100

                          : 0
                        }%`,

                    }}
                  />

                </div>

              </div>

            </div>

          </div>


          <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 col-12">

            <div className="card">

              <div className="card-body text-center">

                <h6>
                  Multi Role Users
                </h6>

                <h2 className="text-info">

                  {analytics.multiRole}

                </h2>

                <div className="progress">

                  <div
                    className="progress-bar bg-info"
                    style={{

                      width:
                        `${analytics.total

                          ? (
                            analytics.multiRole /
                            analytics.total
                          ) * 100

                          : 0
                        }%`,

                    }}
                  />

                </div>

              </div>

            </div>

          </div>


        </div>


        {/* ======================================================
            FILTERS
        ====================================================== */}

        <div className="card mb-3">


          <div className="card-header">

            <div className="card-title">

              <b>
                Advanced Search & Filters
              </b>

            </div>

          </div>


          <div className="card-body">


            <div className="row gutters">


              {/* SEARCH */}

              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12 mb-3">

                <input

                  className="form-control"

                  placeholder="Search by name, email, role, college, department..."

                  value={
                    searchText
                  }

                  onChange={(
                    event
                  ) =>
                    setSearchText(
                      event.target.value
                    )
                  }

                />

              </div>


              {/* =================================================
                  COLLEGE

                  SUPER ADMIN:
                  Dropdown

                  OTHER:
                  Read-only college
              ================================================= */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12 mb-2">


                <label>
                  College
                </label>


                {isSuperAdmin ? (


                  <select

                    className="form-control"

                    value={
                      filters.collegeId
                    }

                    onChange={(
                      event
                    ) => {


                      setFilters(
                        (
                          previous
                        ) => ({

                          ...previous,

                          collegeId:
                            event.target.value,

                          departmentId: "",

                        })
                      );


                    }}

                  >


                    <option value="">

                      All Colleges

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


              {/* DEPARTMENT */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12 mb-2">


                <label>
                  Department
                </label>


                <select

                  className="form-control"

                  value={
                    filters.departmentId
                  }

                  onChange={(
                    event
                  ) =>
                    setFilters(
                      (
                        previous
                      ) => ({

                        ...previous,

                        departmentId:
                          event.target.value,

                      })
                    )
                  }

                >


                  <option value="">

                    All Departments

                  </option>


                  {filterDepartments.map(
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


              {/* ROLE */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12 mb-2">


                <label>
                  Role
                </label>


                <select

                  className="form-control"

                  value={
                    filters.role
                  }

                  onChange={(
                    event
                  ) =>
                    setFilters(
                      (
                        previous
                      ) => ({

                        ...previous,

                        role:
                          event.target.value,

                      })
                    )
                  }

                >


                  <option value="">

                    All Roles

                  </option>


                  {roles.map(
                    (
                      role
                    ) => (

                      <option
                        key={
                          role.id
                        }
                        value={
                          role.id
                        }
                      >

                        {role.label}

                      </option>

                    )
                  )}


                </select>


              </div>


              {/* STATUS */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12 mb-2">


                <label>
                  Status
                </label>


                <select

                  className="form-control"

                  value={
                    filters.status
                  }

                  onChange={(
                    event
                  ) =>
                    setFilters(
                      (
                        previous
                      ) => ({

                        ...previous,

                        status:
                          event.target.value,

                      })
                    )
                  }

                >


                  <option value="">

                    All Status

                  </option>


                  <option value="active">

                    Active

                  </option>


                  <option value="inactive">

                    Inactive

                  </option>


                </select>


              </div>


              {/* BUTTONS */}

              <div className="col-12 mt-2">


                <div className="d-flex flex-wrap">


                  <button

                    type="button"

                    className="btn btn-secondary btn-sm mr-2 mb-2"

                    onClick={
                      resetFilters
                    }

                  >

                    Reset Filters

                  </button>


                  {canExport && (

                    <button

                      type="button"

                      className="btn btn-success btn-sm mr-2 mb-2"

                      onClick={
                        exportToExcel
                      }

                    >

                      Export Excel

                    </button>

                  )}


                </div>


              </div>


            </div>


          </div>


        </div>


        {/* ======================================================
            TABLE
        ====================================================== */}

        <div className="row gutters">


          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12">


            <div className="card">


              <div className="card-header">


                <div className="row align-items-center w-100">


                  <div className="col-md-7 col-sm-12 mb-2 mb-md-0">


                    <div className="card-title">

                      <u>

                        ERP ADMIN DETAILS

                      </u>

                    </div>


                  </div>


                  <div className="col-md-5 col-sm-12 text-md-right">


                    <button

                      type="button"

                      className="btn btn-primary btn-sm"

                      onClick={
                        loadPageData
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


                  </div>


                </div>


              </div>


              <div className="card-body p-0">


                {dataLoading ? (


                  <div className="text-center p-4">


                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="mt-2 text-muted">

                      Loading users...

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


                      <thead>


                        <tr>


                          <th>
                            Name
                          </th>


                          <th>
                            Email
                          </th>


                          <th>
                            College
                          </th>


                          <th>
                            Department
                          </th>


                          <th>
                            Roles
                          </th>


                          <th>
                            Status
                          </th>


                          <th
                            style={{
                              minWidth:
                                "170px",
                            }}
                          >

                            Actions

                          </th>


                        </tr>


                      </thead>


                      <tbody>


                        {filteredUsers.map(
                          (
                            user
                          ) => (

                            <tr
                              key={
                                user.id
                              }
                            >


                              <td>

                                <b>
                                  {user.name}
                                </b>

                              </td>


                              <td>

                                {user.email}

                              </td>


                              <td>

                                {
                                  getCollegeName(
                                    user.collegeId
                                  )
                                }

                              </td>


                              <td>

                                {
                                  getDepartmentName(
                                    user.departmentId
                                  )
                                }

                              </td>


                              <td>

                                {
                                  getRoleNames(
                                    user.roles
                                  )
                                }

                              </td>


                              <td>


                                <span

                                  className={
                                    `badge ${user.status ===
                                      "active"

                                      ? "bg-success"

                                      : "bg-secondary"
                                    }`
                                  }

                                  style={{
                                    color:
                                      "#fff",
                                    fontWeight:
                                      "500",
                                    borderRadius:
                                      "0px",
                                  }}

                                >

                                  {user.status}

                                </span>


                              </td>


                              <td>


                                <div className="d-flex flex-wrap">


                                  {canEdit && (

                                    <button

                                      type="button"

                                      className="btn btn-sm btn-primary mr-2 mb-1"

                                      onClick={() =>
                                        openEditUser(
                                          user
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
                                        deleteUser(
                                          user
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


                        {filteredUsers.length ===
                          0 && (

                            <tr>


                              <td
                                colSpan="7"
                                className="text-center p-4"
                              >

                                No users found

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

        {editUser &&
          canEdit && (


            <div

              className="modal d-block"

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

                      Edit User (Multiple Roles)

                    </h5>


                    <button

                      type="button"

                      className="close"

                      onClick={() =>
                        setEditUser(
                          null
                        )
                      }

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

                            Full Name

                          </label>


                          <input

                            className="form-control"

                            value={
                              editUser.name ||
                              ""
                            }

                            onChange={(
                              event
                            ) =>
                              setEditUser({

                                ...editUser,

                                name:
                                  event.target.value,

                              })
                            }

                            placeholder="Full Name"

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

                            value={
                              editUser.email ||
                              ""
                            }

                            onChange={(
                              event
                            ) =>
                              setEditUser({

                                ...editUser,

                                email:
                                  event.target.value,

                              })
                            }

                            placeholder="Email"

                          />


                        </div>


                      </div>


                      {/* =============================================
                        COLLEGE

                        SUPERADMIN:
                        SELECT

                        NON SUPERADMIN:
                        AUTO / READ ONLY
                    ============================================= */}

                      <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                        <div className="form-group">


                          <label>

                            College

                          </label>


                          {isSuperAdmin ? (


                            <select

                              className="form-control"

                              value={
                                editUser.collegeId ||
                                ""
                              }

                              onChange={(
                                event
                              ) => {


                                setEditUser({

                                  ...editUser,

                                  collegeId:
                                    event.target.value,

                                  departmentId:
                                    "",

                                });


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


                          <label>

                            Department

                          </label>


                          <select

                            className="form-control"

                            value={
                              editUser.departmentId ||
                              ""
                            }

                            onChange={(
                              event
                            ) =>
                              setEditUser({

                                ...editUser,

                                departmentId:
                                  event.target.value,

                              })
                            }

                          >


                            <option value="">

                              Select Department

                            </option>


                            {editDepartments.map(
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


                    </div>


                    {/* ROLES */}

                    <div className="card mb-3">


                      <div className="card-header">

                        <strong>

                          Assign Roles

                        </strong>

                      </div>


                      <div className="card-body">


                        <div className="row">


                          {roles.map(
                            (
                              role
                            ) => (


                              <div
                                key={
                                  role.id
                                }
                                className="col-xl-4 col-lg-4 col-md-6 col-sm-6 col-12 mb-2"
                              >


                                <div className="form-check">


                                  <input

                                    type="checkbox"

                                    className="form-check-input"

                                    id={
                                      `edit-role-${role.id}`
                                    }

                                    checked={
                                      editUser.roles.includes(
                                        role.id
                                      )
                                    }

                                    onChange={() =>
                                      toggleRole(
                                        role.id
                                      )
                                    }

                                  />


                                  <label

                                    className="form-check-label"

                                    htmlFor={
                                      `edit-role-${role.id}`
                                    }

                                  >

                                    {role.label}

                                  </label>


                                </div>


                              </div>


                            )
                          )}


                        </div>


                      </div>


                    </div>


                    {/* STATUS */}

                    <div className="form-group">


                      <label>

                        Status

                      </label>


                      <select

                        className="form-control"

                        value={
                          editUser.status ||
                          "active"
                        }

                        onChange={(
                          event
                        ) =>
                          setEditUser({

                            ...editUser,

                            status:
                              event.target.value,

                          })
                        }

                      >


                        <option value="active">

                          Active

                        </option>


                        <option value="inactive">

                          Inactive

                        </option>


                      </select>


                    </div>


                  </div>


                  {/* FOOTER */}

                  <div className="modal-footer">


                    <div className="d-flex flex-wrap justify-content-end w-100">


                      <button

                        type="button"

                        className="btn btn-secondary mr-2 mb-1"

                        onClick={() =>
                          setEditUser(
                            null
                          )
                        }

                      >

                        Cancel

                      </button>


                      <button

                        type="button"

                        className="btn btn-success mb-1"

                        onClick={
                          updateUser
                        }

                        disabled={
                          loading
                        }

                      >

                        {
                          loading
                            ? "Updating..."
                            : "Update"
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


export default AdminViewUsers;
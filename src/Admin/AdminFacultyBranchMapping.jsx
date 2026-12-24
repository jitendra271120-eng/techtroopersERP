import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  collection,
  getDoc,
  getDocs,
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

import * as XLSX from "xlsx";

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

const AdminFacultyBranchMapping = () => {


  /* ============================================================
     PAGE PERMISSIONS

     IMPORTANT:

     activeRole = role currently selected
     from top ERP navbar.

     Example:

     User has:
     superAdmin + faculty

     Selected:
     faculty

     Faculty permission + Faculty college scope apply.
  ============================================================ */

  const {

    activeRole,

    pagePath,

    loading:
      permissionLoading,

    error:
      permissionError,

    canView,

    canEdit,

    canDelete,

    canExport,

  } = usePagePermissions();


  /* ============================================================
     SUPER ADMIN
  ============================================================ */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) ===
    "superadmin";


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
    branches,
    setBranches,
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
    pageLoading,
    setPageLoading,
  ] = useState(false);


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
     SEARCH / FILTER
  ============================================================ */

  const [
    searchText,
    setSearchText,
  ] = useState("");


  const [
    selectedCollege,
    setSelectedCollege,
  ] = useState("");


  const [
    selectedRole,
    setSelectedRole,
  ] = useState("");


  /* ============================================================
     EXPORT FIELDS
  ============================================================ */

  const exportFields = [

    {
      key: "name",
      label: "Name",
    },

    {
      key: "email",
      label: "Email",
    },

    {
      key: "college",
      label: "College",
    },

    {
      key: "department",
      label: "Department",
    },

    {
      key: "branch",
      label: "Branch",
    },

    {
      key: "facultyCode",
      label: "Faculty Code",
    },

    {
      key: "salary",
      label: "Salary (Per M)",
    },

    {
      key: "roles",
      label: "Roles",
    },

    {
      key: "status",
      label: "Status",
    },

  ];


  const [
    selectedExportFields,
    setSelectedExportFields,
  ] = useState(
    exportFields.map(
      (
        field
      ) =>
        field.key
    )
  );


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
     AUTO COLLEGE SCOPE

     SUPER ADMIN:
     May choose any college.

     OTHER ROLE:
     Automatically user's college.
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


      setSelectedCollege(
        ""
      );


      setScopeError(
        "No college is assigned to your ERP user account."
      );


      return;

    }


    setSelectedCollege(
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
     LOAD DATA

     Reload when active role changes because
     college scope may also change.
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

      setColleges([]);

      setDepartments([]);

      setBranches([]);


      return;

    }


    loadData();


  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
  ]);


  /* ============================================================
     LOAD ALL REQUIRED DATA
  ============================================================ */

  const loadData =
    async () => {


      try {


        setPageLoading(
          true
        );


        await Promise.all([

          fetchUsers(),

          fetchColleges(),

          fetchDepartments(),

          fetchBranches(),

          fetchRoles(),

        ]);


      } catch (error) {


        console.error(
          "Page loading:",
          error
        );


      } finally {


        setPageLoading(
          false
        );


      }

    };


  /* ============================================================
     FETCH USERS

     SUPER ADMIN:
     all

     OTHER:
     only own college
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


        } else {


          if (
            !currentUserCollegeId
          ) {


            setUsers([]);

            return;

          }


          const userQuery =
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
              userQuery
            );


        }


        const userList =
          snapshot.docs.map(
            (
              document
            ) => {


              const data =
                document.data();


              return {

                id:
                  document.id,

                ...data,

                roles:
                  Array.isArray(
                    data.roles
                  )

                    ? data.roles

                    : data.role

                    ? [
                        data.role,
                      ]

                    : [],

                collegeId:
                  data.collegeId ||
                  "",

                departmentId:
                  data.departmentId ||
                  "",

                branchId:
                  data.branchId ||
                  "",

                facultyCode:
                  data.facultyCode ||
                  "",

                salary:
                  data.salary ||
                  "",

                status:
                  data.status ||
                  "active",

              };


            }
          );


        setUsers(
          userList
        );


      } catch (error) {


        console.error(
          "Fetch users:",
          error
        );


        setUsers([]);


      }

    };


  /* ============================================================
     FETCH COLLEGES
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


          const list =
            snapshot.docs.map(
              (
                document
              ) => ({

                id:
                  document.id,

                ...document.data(),

              })
            );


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
                ""
              )
          );


          setColleges(
            list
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
         * Fallback if stored college ID is custom.
         */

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
          "Fetch departments:",
          error
        );


        setDepartments([]);


      }

    };


  /* ============================================================
     FETCH BRANCHES
  ============================================================ */

  const fetchBranches =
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
                "branches"
              )

            );


        } else {


          if (
            !currentUserCollegeId
          ) {


            setBranches([]);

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


          snapshot =
            await getDocs(
              branchQuery
            );


        }


        setBranches(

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
          "Fetch branches:",
          error
        );


        setBranches([]);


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


        const roleList =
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


        roleList.sort(
          (
            a,
            b
          ) =>
            (
              a.label ||
              ""
            ).localeCompare(
              b.label ||
              ""
            )
        );


        setRoles(
          roleList
        );


      } catch (error) {


        console.error(
          "Fetch roles:",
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


    if (!id) {

      return "-";

    }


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


  const getDepartmentName = (
    id
  ) => {


    if (!id) {

      return "-";

    }


    return (

      departments.find(
        (
          department
        ) =>
          department.id ===
          id
      )?.name ||

      "-"

    );


  };


  const getBranchName = (
    id
  ) => {


    if (!id) {

      return "-";

    }


    return (

      branches.find(
        (
          branch
        ) =>
          branch.id ===
          id
      )?.name ||

      "-"

    );


  };


  const getRoleNames = (
    roleArray = []
  ) => {


    if (
      !Array.isArray(
        roleArray
      )
    ) {

      return "-";

    }


    const names =
      roleArray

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
          ) => {


            const foundRole =
              roles.find(
                (
                  item
                ) =>
                  item.id ===
                  role
              );


            return (
              foundRole?.label ||
              role
            );


          }
        )

        .filter(
          Boolean
        );


    return names.length

      ? names.join(
          ", "
        )

      : "-";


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

          colleges.find(
            (
              college
            ) =>
              college.id ===
              currentUserCollegeId
          )?.name ||

          currentERPUser
            ?.collegeName ||

          "-"

        );


      },
      [
        isSuperAdmin,
        colleges,
        currentUserCollegeId,
        currentERPUser,
      ]
    );


  /* ============================================================
     STAFF/FACULTY USERS

     Excludes student-only users.
  ============================================================ */

  const facultyUsers =
    useMemo(
      () => {


        return users.filter(
          (
            user
          ) => {


            const userRoles =
              Array.isArray(
                user.roles
              )
                ? user.roles
                : [];


            const nonStudentRole =
              userRoles.some(
                (
                  role
                ) =>
                  role !==
                  "student"
              );


            const collegeAllowed =
              isSuperAdmin ||

              (
                currentUserCollegeId &&
                user.collegeId ===
                currentUserCollegeId
              );


            return (
              nonStudentRole &&
              collegeAllowed
            );


          }
        );


      },
      [
        users,
        isSuperAdmin,
        currentUserCollegeId,
      ]
    );


  /* ============================================================
     AVAILABLE ROLES

     Based on users of currently selected college.
  ============================================================ */

  const availableRoles =
    useMemo(
      () => {


        if (
          !selectedCollege
        ) {

          return [];

        }


        const collegeUsers =
          facultyUsers.filter(
            (
              user
            ) =>
              user.collegeId ===
              selectedCollege
          );


        const usedRoleIds =
          new Set();


        collegeUsers.forEach(
          (
            user
          ) => {


            (
              user.roles ||
              []
            ).forEach(
              (
                roleId
              ) => {


                if (
                  roleId &&
                  roleId !==
                  "student"
                ) {

                  usedRoleIds.add(
                    roleId
                  );

                }


              }
            );


          }
        );


        return roles.filter(
          (
            role
          ) =>
            usedRoleIds.has(
              role.id
            )
        );


      },
      [
        selectedCollege,
        facultyUsers,
        roles,
      ]
    );


  /* ============================================================
     COLLEGE FILTER CHANGE

     SUPER ADMIN ONLY
  ============================================================ */

  const handleCollegeFilterChange = (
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


    setSelectedRole(
      ""
    );


  };


  /* ============================================================
     FILTER USERS
  ============================================================ */

  const filteredUsers =
    useMemo(
      () => {


        let result =
          [
            ...facultyUsers,
          ];


        /* ======================================================
           COLLEGE
        ====================================================== */

        if (
          selectedCollege
        ) {


          result =
            result.filter(
              (
                user
              ) =>
                user.collegeId ===
                selectedCollege
            );


        }


        /* ======================================================
           ROLE
        ====================================================== */

        if (
          selectedRole
        ) {


          result =
            result.filter(
              (
                user
              ) =>

                Array.isArray(
                  user.roles
                ) &&

                user.roles.includes(
                  selectedRole
                )
            );


        }


        /* ======================================================
           SEARCH
        ====================================================== */

        const search =
          searchText
            .trim()
            .toLowerCase();


        if (
          search
        ) {


          result =
            result.filter(
              (
                user
              ) => {


                const searchableText = [

                  user.name,

                  user.email,

                  getCollegeName(
                    user.collegeId
                  ),

                  getDepartmentName(
                    user.departmentId
                  ),

                  getBranchName(
                    user.branchId
                  ),

                  user.facultyCode,

                  user.salary,

                  getRoleNames(
                    user.roles
                  ),

                  user.status,

                ]

                  .filter(
                    (
                      value
                    ) =>
                      value !==
                        null &&
                      value !==
                        undefined
                  )

                  .join(" ")

                  .toLowerCase();


                return searchableText.includes(
                  search
                );


              }
            );


        }


        /* ======================================================
           SORT
        ====================================================== */

        result.sort(
          (
            a,
            b
          ) =>
            (
              a.name ||
              ""
            ).localeCompare(
              b.name ||
              ""
            )
        );


        return result;


      },
      [
        facultyUsers,
        selectedCollege,
        selectedRole,
        searchText,
        colleges,
        departments,
        branches,
        roles,
      ]
    );


  /* ============================================================
     CLEAR FILTERS

     Non-superAdmin keeps own college.
  ============================================================ */

  const clearFilters = () => {


    setSearchText(
      ""
    );


    setSelectedCollege(

      isSuperAdmin

        ? ""

        : currentUserCollegeId

    );


    setSelectedRole(
      ""
    );


  };


  /* ============================================================
     ACCESS CHECK
  ============================================================ */

  const canAccessUser = (
    user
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

      user?.collegeId ===
        currentUserCollegeId

    );


  };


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


    if (
      !canAccessUser(
        user
      )
    ) {


      alert(
        "You cannot edit a user from another college."
      );


      return;

    }


    setEditUser({

      ...user,

      roles:
        Array.isArray(
          user.roles
        )
          ? [
              ...user.roles,
            ]
          : [],

      /*
       * College cannot be changed from
       * this mapping page.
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


      if (
        !canAccessUser(
          editUser
        )
      ) {


        alert(
          "You cannot edit a user from another college."
        );


        return;

      }


      /* ========================================================
         VALIDATE DEPARTMENT
      ======================================================== */

      if (
        editUser.departmentId
      ) {


        const department =
          departments.find(
            (
              item
            ) =>
              item.id ===
              editUser.departmentId
          );


        if (
          !department ||
          department.collegeId !==
          editUser.collegeId
        ) {


          alert(
            "Invalid department selected."
          );


          return;

        }


      }


      /* ========================================================
         VALIDATE BRANCH
      ======================================================== */

      if (
        editUser.branchId
      ) {


        const branch =
          branches.find(
            (
              item
            ) =>
              item.id ===
              editUser.branchId
          );


        if (
          !branch ||
          branch.collegeId !==
          editUser.collegeId
        ) {


          alert(
            "Invalid branch selected."
          );


          return;

        }


        /*
         * Branch must belong to selected department.
         */

        if (
          editUser.departmentId &&
          branch.departmentId &&
          branch.departmentId !==
          editUser.departmentId
        ) {


          alert(
            "Selected branch does not belong to the selected department."
          );


          return;

        }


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

            /*
             * Keep college fixed.
             */

            collegeId:
              isSuperAdmin

                ? editUser.collegeId ||
                  ""

                : currentUserCollegeId,

            departmentId:
              editUser.departmentId ||
              "",

            branchId:
              editUser.branchId ||
              "",

            facultyCode:
              editUser.facultyCode ||
              "",

            roles:
              editUser.roles ||
              [],

            salary:
              editUser.salary ||
              "",

            status:
              editUser.status ||
              "active",

          }

        );


        alert(
          "Faculty updated successfully."
        );


        setEditUser(
          null
        );


        await fetchUsers();


      } catch (error) {


        console.error(
          "Update faculty:",
          error
        );


        alert(
          error.message ||
          "Unable to update faculty."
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


      if (
        !canAccessUser(
          user
        )
      ) {


        alert(
          "You cannot delete a user from another college."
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


        alert(
          "User deleted successfully."
        );


        await fetchUsers();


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
     TOGGLE ROLE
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


    const currentRoles =
      Array.isArray(
        editUser.roles
      )
        ? editUser.roles
        : [];


    let newRoles;


    if (
      currentRoles.includes(
        roleId
      )
    ) {


      newRoles =
        currentRoles.filter(
          (
            role
          ) =>
            role !==
            roleId
        );


    } else {


      newRoles = [

        ...currentRoles,

        roleId,

      ];


    }


    setEditUser({

      ...editUser,

      roles:
        newRoles,

    });


  };


  /* ============================================================
     EXPORT FIELD TOGGLE
  ============================================================ */

  const toggleExportField = (
    fieldKey
  ) => {


    if (
      !canExport
    ) {

      return;

    }


    setSelectedExportFields(
      (
        previous
      ) => {


        if (
          previous.includes(
            fieldKey
          )
        ) {


          return previous.filter(
            (
              item
            ) =>
              item !==
              fieldKey
          );


        }


        return [

          ...previous,

          fieldKey,

        ];


      }
    );


  };


  const selectAllExportFields = () => {


    if (
      !canExport
    ) {

      return;

    }


    setSelectedExportFields(

      exportFields.map(
        (
          field
        ) =>
          field.key
      )

    );


  };


  const clearExportFields = () => {


    if (
      !canExport
    ) {

      return;

    }


    setSelectedExportFields(
      []
    );


  };


  /* ============================================================
     EXPORT VALUE
  ============================================================ */

  const getExportValue = (
    user,
    key
  ) => {


    switch (
      key
    ) {


      case "name":

        return (
          user.name ||
          "-"
        );


      case "email":

        return (
          user.email ||
          "-"
        );


      case "college":

        return getCollegeName(
          user.collegeId
        );


      case "department":

        return getDepartmentName(
          user.departmentId
        );


      case "branch":

        return getBranchName(
          user.branchId
        );


      case "facultyCode":

        return (
          user.facultyCode ||
          "-"
        );


      case "salary":

        return (
          user.salary ||
          "-"
        );


      case "roles":

        return getRoleNames(
          user.roles
        );


      case "status":

        return (
          user.status ||
          "-"
        );


      default:

        return "-";


    }


  };


  /* ============================================================
     VALIDATE EXPORT
  ============================================================ */

  const validateExport = () => {


    if (
      !canExport
    ) {


      alert(
        "You do not have Export permission."
      );


      return false;

    }


    if (
      selectedExportFields.length ===
      0
    ) {


      alert(
        "Please select at least one field to export."
      );


      return false;

    }


    if (
      filteredUsers.length ===
      0
    ) {


      alert(
        "There is no data available to export."
      );


      return false;

    }


    return true;


  };


  /* ============================================================
     EXPORT EXCEL
  ============================================================ */

  const exportToExcel = () => {


    if (
      !validateExport()
    ) {

      return;

    }


    const selectedFields =
      exportFields.filter(
        (
          field
        ) =>
          selectedExportFields.includes(
            field.key
          )
      );


    const excelData =
      filteredUsers.map(
        (
          user
        ) => {


          const row = {};


          selectedFields.forEach(
            (
              field
            ) => {


              row[
                field.label
              ] =
                getExportValue(
                  user,
                  field.key
                );


            }
          );


          return row;


        }
      );


    const worksheet =
      XLSX.utils.json_to_sheet(
        excelData
      );


    worksheet[
      "!cols"
    ] =
      selectedFields.map(
        (
          field
        ) => {


          let maximumLength =
            field.label.length;


          excelData.forEach(
            (
              row
            ) => {


              const value =
                String(
                  row[
                    field.label
                  ] ||
                  ""
                );


              maximumLength =
                Math.max(
                  maximumLength,
                  value.length
                );


            }
          );


          return {

            wch:
              Math.min(

                Math.max(
                  maximumLength +
                    2,
                  12
                ),

                40

              ),

          };


        }
      );


    const workbook =
      XLSX.utils.book_new();


    XLSX.utils.book_append_sheet(

      workbook,

      worksheet,

      "Faculty"

    );


    let fileName =
      "Faculty_Branch_Mapping";


    if (
      selectedCollege
    ) {


      const collegeName =
        getCollegeName(
          selectedCollege
        )
          .replace(
            /[^a-zA-Z0-9]/g,
            "_"
          );


      fileName +=
        `_${collegeName}`;


    }


    if (
      selectedRole
    ) {


      const roleName =
        roles.find(
          (
            role
          ) =>
            role.id ===
            selectedRole
        )
          ?.label
          ?.replace(
            /[^a-zA-Z0-9]/g,
            "_"
          );


      if (
        roleName
      ) {


        fileName +=
          `_${roleName}`;


      }


    }


    XLSX.writeFile(

      workbook,

      `${fileName}.xlsx`

    );


  };


  /* ============================================================
     EXPORT PDF
  ============================================================ */

  const exportToPDF = () => {


    if (
      !validateExport()
    ) {

      return;

    }


    const selectedFields =
      exportFields.filter(
        (
          field
        ) =>
          selectedExportFields.includes(
            field.key
          )
      );


    const orientation =
      selectedFields.length >
      5

        ? "landscape"

        : "portrait";


    const pdf =
      new jsPDF({

        orientation,

        unit:
          "mm",

        format:
          "a4",

      });


    let title =
      "Faculty Branch Mapping";


    if (
      selectedCollege
    ) {


      title +=
        ` - ${getCollegeName(
          selectedCollege
        )}`;


    }


    if (
      selectedRole
    ) {


      const roleName =
        roles.find(
          (
            role
          ) =>
            role.id ===
            selectedRole
        )?.label;


      if (
        roleName
      ) {


        title +=
          ` - ${roleName}`;


      }


    }


    pdf.setFontSize(
      14
    );


    pdf.text(
      title,
      14,
      15
    );


    pdf.setFontSize(
      9
    );


    pdf.text(

      `Total Records: ${filteredUsers.length}`,

      14,

      21

    );


    const headers =
      selectedFields.map(
        (
          field
        ) =>
          field.label
      );


    const rows =
      filteredUsers.map(
        (
          user
        ) =>

          selectedFields.map(
            (
              field
            ) =>
              String(
                getExportValue(
                  user,
                  field.key
                )
              )
          )

      );


    autoTable(
      pdf,
      {

        startY:
          26,

        head: [
          headers,
        ],

        body:
          rows,

        theme:
          "grid",

        styles: {

          fontSize:
            selectedFields.length >
            6
              ? 6.5
              : 8,

          cellPadding:
            1.5,

          overflow:
            "linebreak",

          valign:
            "middle",

        },

        headStyles: {

          fontStyle:
            "bold",

        },

        margin: {

          top:
            15,

          left:
            8,

          right:
            8,

        },

        horizontalPageBreak:
          true,

        horizontalPageBreakRepeat:
          0,

      }
    );


    let fileName =
      "Faculty_Branch_Mapping";


    if (
      selectedCollege
    ) {


      const collegeName =
        getCollegeName(
          selectedCollege
        )
          .replace(
            /[^a-zA-Z0-9]/g,
            "_"
          );


      fileName +=
        `_${collegeName}`;


    }


    pdf.save(
      `${fileName}.pdf`
    );


  };


  /* ============================================================
     MODAL DEPARTMENTS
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
     MODAL BRANCHES

     Filter by both college + department.
  ============================================================ */

  const editBranches =
    useMemo(
      () => {


        if (
          !editUser?.collegeId
        ) {

          return [];

        }


        return branches.filter(
          (
            branch
          ) => {


            const collegeMatch =
              branch.collegeId ===
              editUser.collegeId;


            const departmentMatch =
              !editUser.departmentId ||

              !branch.departmentId ||

              branch.departmentId ===
              editUser.departmentId;


            return (
              collegeMatch &&
              departmentMatch
            );


          }
        );


      },
      [
        branches,
        editUser,
      ]
    );


  /* ============================================================
     CLOSE EDIT IF PERMISSION CHANGES
  ============================================================ */

  useEffect(() => {


    if (
      !canEdit
    ) {

      setEditUser(
        null
      );

    }


  }, [
    canEdit,
    activeRole,
  ]);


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

              Register

            </li>

            <li className="breadcrumb-item active">

              Faculty Branch Mapping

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

              Faculty Branch Mapping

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

            Faculty Branch Mapping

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

                Showing faculty/staff only for{" "}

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


          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12">


            <div className="card">


              {/* =================================================
                  HEADER
              ================================================= */}

              <div className="card-header">


                <div className="row align-items-center w-100">


                  <div className="col-md-8 col-sm-12 mb-2 mb-md-0">


                    <div className="card-title">

                      <u>

                        Faculty Branch Mapping

                      </u>

                    </div>


                  </div>


                  <div className="col-md-4 col-sm-12 text-md-right">


                    <span

                      className="badge bg-danger"

                      style={{

                        fontSize:
                          "12px",

                        padding:
                          "7px 12px",

                        color:
                          "#fff",

                        borderRadius:
                          "0px",

                      }}

                    >

                      Total:{" "}

                      {
                        filteredUsers.length
                      }

                    </span>


                  </div>


                </div>


              </div>


              {/* =================================================
                  BODY
              ================================================= */}

              <div className="card-body">


                {/* =================================================
                    FILTER / SEARCH / EXPORT
                ================================================= */}

                <div

                  className="mb-4"

                  style={{

                    border:
                      "1px solid #e5e8ed",

                    background:
                      "#f8f9fb",

                    padding:
                      "15px",

                  }}

                >


                  <div className="row align-items-center mb-3">


                    <div className="col-md-8 col-sm-12">


                      <h6
                        className="mb-0"
                        style={{
                          fontWeight:
                            "600",
                          fontSize:
                            "14px",
                        }}
                      >

                        Search & Filter

                      </h6>


                    </div>


                    <div className="col-md-4 col-sm-12 text-md-right mt-2 mt-md-0">


                      {(searchText ||
                        selectedRole ||
                        (
                          isSuperAdmin &&
                          selectedCollege
                        )) && (

                        <button

                          type="button"

                          className="btn btn-sm btn-outline-danger"

                          onClick={
                            clearFilters
                          }

                        >

                          Clear Filters

                        </button>

                      )}


                    </div>


                  </div>


                  <div className="row gutters align-items-end">


                    {/* SEARCH */}

                    <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12 col-12">


                      <div className="form-group mb-2">


                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600",
                          }}
                        >

                          Search Faculty

                        </label>


                        <input

                          type="text"

                          className="form-control"

                          placeholder="Name, email, branch, faculty code..."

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


                    </div>


                    {/* =================================================
                        COLLEGE

                        SUPERADMIN:
                        Select

                        OTHERS:
                        Read only own college
                    ================================================= */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12">


                      <div className="form-group mb-2">


                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600",
                          }}
                        >

                          College

                        </label>


                        {isSuperAdmin ? (


                          <select

                            className="form-control"

                            value={
                              selectedCollege
                            }

                            onChange={
                              handleCollegeFilterChange
                            }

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


                    </div>


                    {/* ROLE */}

                    <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 col-12">


                      <div className="form-group mb-2">


                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600",
                          }}
                        >

                          Role

                        </label>


                        <select

                          className="form-control"

                          value={
                            selectedRole
                          }

                          disabled={
                            !selectedCollege
                          }

                          onChange={(
                            event
                          ) =>
                            setSelectedRole(
                              event.target.value
                            )
                          }

                        >


                          <option value="">

                            All Roles

                          </option>


                          {availableRoles.map(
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


                    </div>


                    {/* EXPORT */}

                    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 col-12">


                      <div className="form-group mb-2">


                        <label
                          style={{
                            fontSize:
                              "12px",
                            fontWeight:
                              "600",
                          }}
                        >

                          Export Records

                        </label>


                        {canExport ? (


                          <div className="dropdown">


                            <button

                              type="button"

                              className="btn btn-success dropdown-toggle w-100"

                              data-bs-toggle="dropdown"

                              data-bs-auto-close="outside"

                              aria-expanded="false"

                            >

                              Export Options

                            </button>


                            <div

                              className="dropdown-menu dropdown-menu-end p-3"

                              style={{

                                minWidth:
                                  "280px",

                                maxWidth:
                                  "92vw",

                                maxHeight:
                                  "450px",

                                overflowY:
                                  "auto",

                              }}

                            >


                              <div className="mb-2">

                                <strong>

                                  Select Export Fields

                                </strong>

                              </div>


                              <div className="d-flex flex-wrap justify-content-between mb-2">


                                <button

                                  type="button"

                                  className="btn btn-sm btn-outline-primary mb-1"

                                  onClick={
                                    selectAllExportFields
                                  }

                                >

                                  Select All

                                </button>


                                <button

                                  type="button"

                                  className="btn btn-sm btn-outline-secondary mb-1"

                                  onClick={
                                    clearExportFields
                                  }

                                >

                                  Clear

                                </button>


                              </div>


                              <hr />


                              {exportFields.map(
                                (
                                  field
                                ) => (

                                  <div
                                    className="form-check mb-2"
                                    key={
                                      field.key
                                    }
                                  >

                                    <input

                                      className="form-check-input"

                                      type="checkbox"

                                      id={
                                        `export-${field.key}`
                                      }

                                      checked={
                                        selectedExportFields.includes(
                                          field.key
                                        )
                                      }

                                      onChange={() =>
                                        toggleExportField(
                                          field.key
                                        )
                                      }

                                    />


                                    <label
                                      className="form-check-label"
                                      htmlFor={
                                        `export-${field.key}`
                                      }
                                    >

                                      {field.label}

                                    </label>

                                  </div>

                                )
                              )}


                              <hr />


                              <small className="text-muted d-block mb-2">

                                {
                                  selectedExportFields.length
                                }{" "}
                                field(s) selected |{" "}

                                {
                                  filteredUsers.length
                                }{" "}
                                record(s)

                              </small>


                              <div className="row">


                                <div className="col-6">

                                  <button

                                    type="button"

                                    className="btn btn-success btn-sm btn-block"

                                    onClick={
                                      exportToExcel
                                    }

                                  >

                                    Excel

                                  </button>

                                </div>


                                <div className="col-6">

                                  <button

                                    type="button"

                                    className="btn btn-danger btn-sm btn-block"

                                    onClick={
                                      exportToPDF
                                    }

                                  >

                                    PDF

                                  </button>

                                </div>


                              </div>


                            </div>


                          </div>


                        ) : (


                          <button
                            type="button"
                            className="btn btn-secondary w-100"
                            disabled
                          >

                            Export Disabled

                          </button>


                        )}


                      </div>


                    </div>


                  </div>


                  {/* =================================================
                      ACTIVE FILTERS
                  ================================================= */}

                  {(selectedCollege ||
                    selectedRole ||
                    searchText) && (

                    <div className="mt-2 pt-2 border-top">


                      <div className="d-flex flex-wrap align-items-center">


                        <small className="mr-2 mb-1">

                          <strong>
                            Active Filters:
                          </strong>

                        </small>


                        {selectedCollege && (

                          <span
                            className="badge bg-info mr-2 mb-1"
                            style={{
                              color:
                                "#fff",
                              borderRadius:
                                "0px",
                            }}
                          >

                            College:{" "}

                            {
                              getCollegeName(
                                selectedCollege
                              )
                            }

                          </span>

                        )}


                        {selectedRole && (

                          <span
                            className="badge bg-info mr-2 mb-1"
                            style={{
                              color:
                                "#fff",
                              borderRadius:
                                "0px",
                            }}
                          >

                            Role:{" "}

                            {
                              roles.find(
                                (
                                  role
                                ) =>
                                  role.id ===
                                  selectedRole
                              )?.label
                            }

                          </span>

                        )}


                        {searchText && (

                          <span
                            className="badge bg-secondary mb-1"
                            style={{
                              color:
                                "#fff",
                              borderRadius:
                                "0px",
                            }}
                          >

                            Search:{" "}
                            {searchText}

                          </span>

                        )}


                      </div>


                    </div>

                  )}


                </div>


                {/* =================================================
                    TABLE
                ================================================= */}

                {pageLoading ? (


                  <div className="text-center p-5">


                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="text-muted mt-2">

                      Loading faculty data...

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

                      className="table table-bordered table-hover align-middle mb-0"

                      style={{
                        minWidth:
                          "1200px",
                      }}

                    >


                      <thead>


                        <tr>


                          <th
                            style={{
                              width:
                                "50px",
                            }}
                          >
                            #
                          </th>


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
                            Branch
                          </th>


                          <th>
                            Faculty Code
                          </th>


                          <th>
                            Salary (Per M)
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
                                "150px",
                            }}
                          >

                            Actions

                          </th>


                        </tr>


                      </thead>


                      <tbody>


                        {filteredUsers.length ===
                          0 ? (


                          <tr>


                            <td
                              colSpan="11"
                              className="text-center p-4 text-muted"
                            >

                              No faculty/staff found.

                            </td>


                          </tr>


                        ) : (


                          filteredUsers.map(
                            (
                              user,
                              index
                            ) => (

                              <tr
                                key={
                                  user.id
                                }
                              >


                                <td>

                                  {
                                    index +
                                    1
                                  }

                                </td>


                                <td>

                                  <strong>

                                    {
                                      user.name ||
                                      "-"
                                    }

                                  </strong>

                                </td>


                                <td>

                                  {
                                    user.email ||
                                    "-"
                                  }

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
                                    getBranchName(
                                      user.branchId
                                    )
                                  }

                                </td>


                                <td>

                                  {
                                    user.facultyCode ||
                                    "-"
                                  }

                                </td>


                                <td>

                                  {
                                    user.salary

                                      ? `₹${user.salary}`

                                      : "-"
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

                                      `badge ${
                                        user.status ===
                                        "active"

                                          ? "bg-success"

                                          : "bg-danger"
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
                                      user.status ===
                                      "active"

                                        ? "Active"

                                        : "Inactive"
                                    }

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
                          )


                        )}


                      </tbody>


                    </table>


                  </div>


                )}


                {/* COUNT */}

                {!pageLoading && (

                  <div className="mt-3">


                    <small className="text-muted">

                      Showing{" "}

                      <strong>
                        {
                          filteredUsers.length
                        }
                      </strong>

                      {" "}of{" "}

                      <strong>
                        {
                          facultyUsers.length
                        }
                      </strong>

                      {" "}faculty/staff records

                    </small>


                  </div>

                )}


              </div>


            </div>


          </div>


        </div>


      </div>


      {/* ========================================================
          EDIT MODAL
      ======================================================== */}

      {editUser &&
        canEdit && (


        <div

          className="modal d-block"

          style={{

            backgroundColor:
              "rgba(0,0,0,0.5)",

            overflowY:
              "auto",

          }}

        >


          <div className="modal-dialog modal-lg modal-dialog-scrollable">


            <div className="modal-content">


              {/* HEADER */}

              <div className="modal-header">


                <h5 className="modal-title">

                  Assign Department, Branch & Faculty Code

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
                        Name
                      </label>


                      <input

                        type="text"

                        className="form-control"

                        value={
                          editUser.name ||
                          ""
                        }

                        disabled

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

                        disabled

                      />


                    </div>


                  </div>


                  {/* =================================================
                      COLLEGE

                      This mapping page does not move a
                      faculty to another college.

                      SuperAdmin also sees it as read-only.
                  ================================================= */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label>
                        College
                      </label>


                      <input

                        type="text"

                        className="form-control"

                        value={
                          getCollegeName(
                            editUser.collegeId
                          )
                        }

                        readOnly

                      />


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

                            branchId:
                              "",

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


                  {/* BRANCH */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label>
                        Branch
                      </label>


                      <select

                        className="form-control"

                        value={
                          editUser.branchId ||
                          ""
                        }

                        disabled={
                          !editUser.departmentId
                        }

                        onChange={(
                          event
                        ) =>
                          setEditUser({

                            ...editUser,

                            branchId:
                              event.target.value,

                          })
                        }

                      >


                        <option value="">

                          {
                            editUser.departmentId

                              ? "Select Branch"

                              : "Select Department First"
                          }

                        </option>


                        {editBranches.map(
                          (
                            branch
                          ) => (

                            <option

                              key={
                                branch.id
                              }

                              value={
                                branch.id
                              }

                            >

                              {branch.name}

                              {
                                branch.code
                                  ? ` (${branch.code})`
                                  : ""
                              }

                            </option>

                          )
                        )}


                      </select>


                    </div>


                  </div>


                  {/* FACULTY CODE */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label>
                        Faculty Code
                      </label>


                      <input

                        type="text"

                        className="form-control"

                        placeholder="Example: FAC-CSE-001"

                        value={
                          editUser.facultyCode ||
                          ""
                        }

                        onChange={(
                          event
                        ) =>
                          setEditUser({

                            ...editUser,

                            facultyCode:
                              event.target.value,

                          })
                        }

                      />


                    </div>


                  </div>


                  {/* SALARY */}

                  <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12">


                    <div className="form-group">


                      <label>
                        Salary Per Month
                      </label>


                      <div className="input-group">


                        <div className="input-group-prepend">

                          <span className="input-group-text">

                            ₹

                          </span>

                        </div>


                        <input

                          type="number"

                          min="0"

                          className="form-control"

                          placeholder="Enter Salary"

                          value={
                            editUser.salary ||
                            ""
                          }

                          onChange={(
                            event
                          ) =>
                            setEditUser({

                              ...editUser,

                              salary:
                                event.target.value,

                            })
                          }

                        />


                      </div>


                    </div>


                  </div>


                </div>


                {/* =================================================
                    ROLES
                ================================================= */}

                <div className="form-group">


                  <label>

                    Roles

                  </label>


                  <div className="border p-3">


                    {roles.length ===
                      0 ? (


                      <small className="text-muted">

                        No active roles found.

                      </small>


                    ) : (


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
                                    `role-${role.id}`
                                  }

                                  checked={

                                    Array.isArray(
                                      editUser.roles
                                    ) &&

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
                                    `role-${role.id}`
                                  }

                                >

                                  {role.label}

                                </label>


                              </div>


                            </div>

                          )
                        )}


                      </div>


                    )}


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

  );

};


export default AdminFacultyBranchMapping;
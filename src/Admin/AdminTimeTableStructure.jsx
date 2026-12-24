import React, {
  useEffect,
  useState,
} from "react";

import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  where,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";

import AcademicFilter from "../hooks/AcademicFilter";

import {
  useAcademicFilters,
} from "../hooks/useAcademicFilters";

import {
  usePagePermissions,
} from "../hooks/usePagePermissions";


/* ============================================================
   DAYS
============================================================ */

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];


/* ============================================================
   EMPTY FORM
============================================================ */

const emptyForm = {
  collegeId: "",
  departmentId: "",
  branchId: "",
  session: "",
  schemeValue: "",
  workingDays: [],
  periods: [],
};


/* ============================================================
   ROLE NORMALIZER
============================================================ */

const normalizeRole = value => {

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

const AdminTimeTableStructure = () => {


  /* ============================================================
     PAGE PERMISSION

     IMPORTANT:

     activeRole = role currently selected
     from your top AdminNavbar dropdown.

     Example:

     User Roles:
     superAdmin, faculty, hod

     Selected from top:
     faculty

     activeRole = faculty

     This page will therefore read:

     role_page_permissions/faculty
  ============================================================ */

  const {

    activeRole,

    pagePath,

    loading: permissionLoading,

    error: permissionError,

    canView,

    canAdd,

    canEdit,

    canDelete,

    canPrint,

  } = usePagePermissions();


  /* ============================================================
     ACTIVE ROLE SCOPE

     Only the currently selected top role matters.

     superAdmin  -> all colleges
     every other role -> own assigned college only
  ============================================================ */

  const isSuperAdmin =
    normalizeRole(
      activeRole
    ) ===
    "superadmin";


  /* ============================================================
     ACADEMIC FILTER
  ============================================================ */

  const {

    filters,

    setFullFilters,

    colleges,

    departments,

    branches,

    sessions,

    schemeValues,

    handleCollegeChange,

    handleDepartmentChange,

    handleBranchChange,

    handleChange,

  } = useAcademicFilters();


  /* ============================================================
     LOCAL STATES
  ============================================================ */

  const [
    allDepartments,
    setAllDepartments,
  ] = useState([]);


  const [
    allBranches,
    setAllBranches,
  ] = useState([]);


  const [
    form,
    setForm,
  ] = useState(
    emptyForm
  );


  const [
    records,
    setRecords,
  ] = useState([]);


  const [
    editId,
    setEditId,
  ] = useState(null);


  const [
    duplicateFound,
    setDuplicateFound,
  ] = useState(false);


  const [
    recordsLoading,
    setRecordsLoading,
  ] = useState(false);


  /* ============================================================
     CURRENT ERP USER / COLLEGE SCOPE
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
    assignedCollege,
    setAssignedCollege,
  ] = useState(null);


  const [
    scopeError,
    setScopeError,
  ] = useState("");


  const scopedCollegeId =
    assignedCollege?.id ||
    "";


  const currentCollegeName =
    assignedCollege?.name ||
    currentERPUser?.collegeName ||
    "-";


  const visibleColleges =
    isSuperAdmin
      ? colleges
      : assignedCollege
        ? [assignedCollege]
        : [];


  /* ============================================================
     FORM PERMISSION

     NEW FORM
     requires ADD

     EXISTING RECORD
     requires EDIT
  ============================================================ */

  const canManageForm =
    editId
      ? canEdit
      : canAdd;


  /* ============================================================
     CURRENT LOGGED-IN ERP USER
  ============================================================ */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        async firebaseUser => {

          setCurrentUserLoading(true);
          setScopeError("");

          if (!firebaseUser) {

            setCurrentERPUser(null);
            setAssignedCollege(null);
            setCurrentUserLoading(false);

            return;

          }

          try {

            let userData = null;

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
                id: directSnapshot.id,
                ...directSnapshot.data(),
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

              const userSnapshot =
                await getDocs(
                  userQuery
                );

              if (
                !userSnapshot.empty
              ) {

                userData = {
                  id: userSnapshot.docs[0].id,
                  ...userSnapshot.docs[0].data(),
                };

              }

            }

            setCurrentERPUser(
              userData
            );


            /* ======================================================
               LOAD ONLY THE USER'S ASSIGNED COLLEGE
            ====================================================== */

            const collegeReference =
              userData?.collegeId ||
              userData?.college ||
              "";

            if (
              collegeReference
            ) {

              const collegeSnapshot =
                await getDoc(
                  doc(
                    db,
                    "colleges",
                    collegeReference
                  )
                );

              if (
                collegeSnapshot.exists()
              ) {

                setAssignedCollege({
                  id: collegeSnapshot.id,
                  ...collegeSnapshot.data(),
                });

              } else {

                const collegeQuery =
                  query(
                    collection(
                      db,
                      "colleges"
                    ),
                    where(
                      "code",
                      "==",
                      collegeReference
                    )
                  );

                const collegeQuerySnapshot =
                  await getDocs(
                    collegeQuery
                  );

                if (
                  !collegeQuerySnapshot.empty
                ) {

                  setAssignedCollege({
                    id:
                      collegeQuerySnapshot.docs[0].id,
                    ...collegeQuerySnapshot.docs[0].data(),
                  });

                } else {

                  setAssignedCollege(null);

                }

              }

            } else {

              setAssignedCollege(null);

            }

          } catch (error) {

            console.error(
              "ERP user / college scope error:",
              error
            );

            setCurrentERPUser(null);
            setAssignedCollege(null);

            setScopeError(
              "Unable to determine the logged-in user's college."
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


  /* ============================================================
     APPLY ACTIVE ROLE COLLEGE SCOPE TO ACADEMIC FILTER
  ============================================================ */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {

      return;

    }


    const applyScope =
      async () => {

        try {

          if (
            isSuperAdmin
          ) {

            setScopeError("");

            await setFullFilters({
              collegeId: "",
              departmentId: "",
              branchId: "",
              session: "",
              schemeValue: "",
            });

            setEditId(null);
            setDuplicateFound(false);

            return;

          }


          if (
            !scopedCollegeId
          ) {

            setScopeError(
              "No college is assigned to your ERP user account."
            );

            setRecords([]);
            setAllDepartments([]);
            setAllBranches([]);

            return;

          }


          setScopeError("");

          await setFullFilters({
            collegeId:
              scopedCollegeId,
            departmentId: "",
            branchId: "",
            session: "",
            schemeValue: "",
          });

          setEditId(null);
          setDuplicateFound(false);

        } catch (error) {

          console.error(
            "College scope sync error:",
            error
          );

        }

      };


    applyScope();

  }, [
    activeRole,
    isSuperAdmin,
    scopedCollegeId,
    permissionLoading,
    currentUserLoading,
    canView,
  ]);


  /* ============================================================
     INITIAL SUPPORT DATA

     superAdmin:
     all departments / branches

     other roles:
     own college only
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
      !scopedCollegeId
    ) {

      setAllDepartments([]);
      setAllBranches([]);

      return;

    }


    fetchAllDepartments();

    fetchAllBranches();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    scopedCollegeId,
  ]);


  /* ============================================================
     LOAD RECORDS

     Only load when VIEW permission exists.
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

      setRecords([]);

      return;

    }


    if (
      !isSuperAdmin &&
      !scopedCollegeId
    ) {

      setRecords([]);

      return;

    }


    fetchRecords();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    scopedCollegeId,
  ]);


  /* ============================================================
     SYNC ACADEMIC FILTER WITH FORM
  ============================================================ */

  useEffect(() => {

    setForm(
      (
        previous
      ) => ({

        ...previous,

        ...filters,

      })
    );

  }, [
    filters,
  ]);


  /* ============================================================
     ROLE / PERMISSION CHANGE WHILE EDITING

     Example:

     Faculty Edit = true
     user starts editing

     Super Admin changes Faculty Edit = false

     OR

     User switches top role to another role
     without edit permission.

     Editing immediately closes.
  ============================================================ */

  useEffect(() => {

    if (
      editId &&
      !canEdit &&
      !permissionLoading
    ) {

      setEditId(
        null
      );


      setDuplicateFound(
        false
      );


      setForm({
        ...emptyForm,
        collegeId:
          isSuperAdmin
            ? ""
            : scopedCollegeId,
      });

    }

  }, [
    editId,
    canEdit,
    permissionLoading,
    activeRole,
  ]);


  /* ============================================================
     DUPLICATE CHECK
  ============================================================ */

  useEffect(() => {

    const run =
      async () => {


        /*
         * Duplicate check is only
         * required for ADD.
         */

        if (
          editId ||
          !canAdd
        ) {

          setDuplicateFound(
            false
          );

          return;

        }


        if (

          form.collegeId &&

          form.departmentId &&

          form.branchId &&

          form.session &&

          form.schemeValue

        ) {

          const exists =
            await checkDuplicate(
              form
            );


          setDuplicateFound(
            exists
          );

        } else {

          setDuplicateFound(
            false
          );

        }

      };


    run();

  }, [

    form.collegeId,

    form.departmentId,

    form.branchId,

    form.session,

    form.schemeValue,

    editId,

    canAdd,

  ]);


  /* ============================================================
     CHECK DUPLICATE
  ============================================================ */

  const checkDuplicate =
    async (
      data
    ) => {

      try {

        if (
          !isSuperAdmin &&
          data.collegeId !==
            scopedCollegeId
        ) {

          return false;

        }


        const duplicateQuery =
          query(

            collection(
              db,
              "timetable_configs"
            ),

            where(
              "collegeId",
              "==",
              data.collegeId
            ),

            where(
              "departmentId",
              "==",
              data.departmentId
            ),

            where(
              "branchId",
              "==",
              data.branchId
            ),

            where(
              "session",
              "==",
              data.session
            ),

            where(
              "schemeValue",
              "==",
              data.schemeValue
            )

          );


        const snapshot =
          await getDocs(
            duplicateQuery
          );


        return (
          !snapshot.empty
        );

      } catch (error) {

        console.error(
          "Duplicate check error:",
          error
        );


        return false;

      }

    };


  /* ============================================================
     FETCH TIMETABLE RECORDS
  ============================================================ */

  const fetchRecords =
    async () => {

      if (
        !canView
      ) {

        setRecords([]);

        return;

      }


      try {

        setRecordsLoading(
          true
        );


        const snapshot =
          isSuperAdmin

            ? await getDocs(
                collection(
                  db,
                  "timetable_configs"
                )
              )

            : await getDocs(
                query(
                  collection(
                    db,
                    "timetable_configs"
                  ),
                  where(
                    "collegeId",
                    "==",
                    scopedCollegeId
                  )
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


        setRecords(
          isSuperAdmin
            ? list
            : list.filter(
                record =>
                  record.collegeId ===
                  scopedCollegeId
              )
        );

      } catch (error) {

        console.error(
          "Timetable fetch error:",
          error
        );

      } finally {

        setRecordsLoading(
          false
        );

      }

    };


  /* ============================================================
     FETCH ALL DEPARTMENTS
  ============================================================ */

  const fetchAllDepartments =
    async () => {

      try {

        const snapshot =
          isSuperAdmin

            ? await getDocs(
                collection(
                  db,
                  "departments"
                )
              )

            : await getDocs(
                query(
                  collection(
                    db,
                    "departments"
                  ),
                  where(
                    "collegeId",
                    "==",
                    scopedCollegeId
                  )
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


        setAllDepartments(
          list
        );

      } catch (error) {

        console.error(
          "Department loading error:",
          error
        );

      }

    };


  /* ============================================================
     FETCH ALL BRANCHES
  ============================================================ */

  const fetchAllBranches =
    async () => {

      try {

        const snapshot =
          isSuperAdmin

            ? await getDocs(
                collection(
                  db,
                  "branches"
                )
              )

            : await getDocs(
                query(
                  collection(
                    db,
                    "branches"
                  ),
                  where(
                    "collegeId",
                    "==",
                    scopedCollegeId
                  )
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


        setAllBranches(
          list
        );

      } catch (error) {

        console.error(
          "Branch loading error:",
          error
        );

      }

    };


  /* ============================================================
     WORKING DAY
  ============================================================ */

  const toggleDay = (
    day
  ) => {

    if (
      !canManageForm
    ) {

      return;

    }


    setForm(
      (
        previous
      ) => ({

        ...previous,

        workingDays:
          previous.workingDays.includes(
            day
          )

            ? previous.workingDays.filter(
                (
                  item
                ) =>
                  item !==
                  day
              )

            : [
                ...previous.workingDays,
                day,
              ],

      })
    );

  };


  /* ============================================================
     ADD PERIOD
  ============================================================ */

  const addPeriod = () => {

    if (
      !canManageForm
    ) {

      return;

    }


    setForm(
      (
        previous
      ) => ({

        ...previous,

        periods: [

          ...previous.periods,

          {

            period:
              previous.periods.length +
              1,

            from: "",

            to: "",

          },

        ],

      })
    );

  };


  /* ============================================================
     UPDATE PERIOD
  ============================================================ */

  const updatePeriod = (
    index,
    field,
    value
  ) => {

    if (
      !canManageForm
    ) {

      return;

    }


    const updated =
      [
        ...form.periods,
      ];


    updated[index] = {

      ...updated[index],

      [field]:
        value,

    };


    setForm({

      ...form,

      periods:
        updated,

    });

  };


  /* ============================================================
     REMOVE PERIOD

     Important:

     This does NOT use page Delete permission.

     Removing a row from the current form is considered:

     ADD form → Add permission

     EDIT form → Edit permission
  ============================================================ */

  const removePeriod = (
    index
  ) => {

    if (
      !canManageForm
    ) {

      return;

    }


    const updated =
      form.periods

        .filter(
          (
            _,
            currentIndex
          ) =>
            currentIndex !==
            index
        )

        .map(
          (
            period,
            currentIndex
          ) => ({

            ...period,

            period:
              currentIndex +
              1,

          })
        );


    setForm({

      ...form,

      periods:
        updated,

    });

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
         EDIT SECURITY CHECK
      ======================================================== */

      if (
        editing &&
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      /* ========================================================
         ADD SECURITY CHECK
      ======================================================== */

      if (
        !editing &&
        !canAdd
      ) {

        alert(
          "You do not have Add permission for this page."
        );

        return;

      }


      /* ========================================================
         COLLEGE SCOPE SECURITY CHECK
      ======================================================== */

      if (
        !isSuperAdmin &&
        (
          !scopedCollegeId ||
          form.collegeId !==
            scopedCollegeId
        )
      ) {

        alert(
          "You can manage timetable structures only for your assigned college."
        );

        return;

      }


      /* ========================================================
         DUPLICATE CHECK
      ======================================================== */

      if (
        duplicateFound &&
        !editing
      ) {

        alert(
          "Timetable configuration already exists."
        );

        return;

      }


      try {


        /* ======================================================
           UPDATE
        ====================================================== */

        if (
          editing
        ) {

          await updateDoc(

            doc(
              db,
              "timetable_configs",
              editId
            ),

            {

              ...form,

              updatedAt:
                serverTimestamp(),

            }

          );

        }


        /* ======================================================
           ADD
        ====================================================== */

        else {

          await addDoc(

            collection(
              db,
              "timetable_configs"
            ),

            {

              ...form,

              createdAt:
                serverTimestamp(),

            }

          );

        }


        setEditId(
          null
        );


        setDuplicateFound(
          false
        );


        setForm({
          ...emptyForm,
          collegeId:
            isSuperAdmin
              ? ""
              : scopedCollegeId,
        });


        if (
          !isSuperAdmin &&
          scopedCollegeId
        ) {

          await setFullFilters({
            collegeId:
              scopedCollegeId,
            departmentId: "",
            branchId: "",
            session: "",
            schemeValue: "",
          });

        }


        if (
          canView
        ) {

          await fetchRecords();

        }


        alert(

          editing

            ? "Timetable configuration updated successfully."

            : "Timetable configuration saved successfully."

        );

      } catch (error) {

        console.error(
          "Timetable save error:",
          error
        );


        alert(
          "Unable to save timetable configuration."
        );

      }

    };


  /* ============================================================
     EDIT
  ============================================================ */

  const handleEdit =
    async (
      record
    ) => {

      /* ========================================================
         EDIT SECURITY CHECK
      ======================================================== */

      if (
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !isSuperAdmin &&
        record.collegeId !==
          scopedCollegeId
      ) {

        alert(
          "You cannot edit a timetable structure from another college."
        );

        return;

      }


      setEditId(
        record.id
      );


      setDuplicateFound(
        false
      );


      const {

        id,

        createdAt,

        updatedAt,

        ...recordData

      } = record;


      setForm({

        ...emptyForm,

        ...recordData,

        workingDays:
          Array.isArray(
            recordData.workingDays
          )
            ? recordData.workingDays
            : [],

        periods:
          Array.isArray(
            recordData.periods
          )
            ? recordData.periods
            : [],

      });


      await setFullFilters({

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
          "",

      });

    };


  /* ============================================================
     CANCEL EDIT
  ============================================================ */

  const cancelEdit = () => {

    setEditId(
      null
    );


    setDuplicateFound(
      false
    );


    setForm({
      ...emptyForm,
      collegeId:
        isSuperAdmin
          ? ""
          : scopedCollegeId,
    });


    if (
      !isSuperAdmin &&
      scopedCollegeId
    ) {

      setFullFilters({
        collegeId:
          scopedCollegeId,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
      });

    }

  };


  /* ============================================================
     DELETE
  ============================================================ */

  const handleDelete =
    async (
      record
    ) => {

      /* ========================================================
         DELETE SECURITY CHECK
      ======================================================== */

      if (
        !canDelete
      ) {

        alert(
          "You do not have Delete permission for this page."
        );

        return;

      }


      if (
        !record
      ) {

        return;

      }


      if (
        !isSuperAdmin &&
        record.collegeId !==
          scopedCollegeId
      ) {

        alert(
          "You cannot delete a timetable structure from another college."
        );

        return;

      }


      const confirmed =
        window.confirm(
          "Delete this configuration?"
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
            "timetable_configs",
            record.id
          )

        );


        if (
          editId === record.id
        ) {

          cancelEdit();

        }


        if (
          canView
        ) {

          await fetchRecords();

        }


        alert(
          "Timetable configuration deleted successfully."
        );

      } catch (error) {

        console.error(
          "Timetable delete error:",
          error
        );


        alert(
          "Unable to delete timetable configuration."
        );

      }

    };


  /* ============================================================
     DISPLAY MAPS
  ============================================================ */

  const collegeMap =
    Object.fromEntries(

      visibleColleges.map(
        (
          college
        ) => [

          college.id,

          college.name,

        ]
      )

    );


  const departmentMap =
    Object.fromEntries(

      allDepartments.map(
        (
          department
        ) => [

          department.id,

          department.name,

        ]
      )

    );


  const branchMap =
    Object.fromEntries(

      allBranches.map(
        (
          branch
        ) => [

          branch.id,

          branch.name,

        ]
      )

    );


  /* ============================================================
     PRINT
  ============================================================ */

  const printBlankTimetable = (
    record
  ) => {

    /* ========================================================
       PRINT SECURITY CHECK
    ======================================================== */

    if (
      !canPrint
    ) {

      alert(
        "You do not have Print permission for this page."
      );

      return;

    }


    if (
      !isSuperAdmin &&
      record.collegeId !==
        scopedCollegeId
    ) {

      alert(
        "You cannot print a timetable structure from another college."
      );

      return;

    }


    const workingDays =
      Array.isArray(
        record.workingDays
      )
        ? record.workingDays
        : [];


    const periods =
      Array.isArray(
        record.periods
      )
        ? record.periods
        : [];


    const html = `

      <html>

        <head>

          <style>

            @page {
              size: landscape;
            }

            body {
              font-family: Arial;
              padding: 20px;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }

            th,
            td {
              border: 1px solid #000;
              padding: 10px;
              height: 40px;
              text-align: center;
            }

          </style>

        </head>


        <body>


          <h3 style="text-align:center">

            Blank Timetable Structure

          </h3>


          <h5 style="text-align:center">

            ${
              collegeMap[
                record.collegeId
              ] || "—"
            }

            |

            ${
              departmentMap[
                record.departmentId
              ] || "—"
            }

            |

            ${
              branchMap[
                record.branchId
              ] || "—"
            }

            |

            ${
              record.session ||
              "—"
            }

            |

            ${
              record.schemeValue ||
              "—"
            }

          </h5>


          <table>

            <thead>

              <tr>

                <th>
                  Day / Period
                </th>

                ${
                  periods
                    .map(
                      (
                        period
                      ) =>
                        `<th>P${period.period}</th>`
                    )
                    .join("")
                }

              </tr>

            </thead>


            <tbody>

              ${
                workingDays
                  .map(
                    (
                      day
                    ) => `

                      <tr>

                        <td>
                          <b>
                            ${day}
                          </b>
                        </td>

                        ${
                          periods
                            .map(
                              () =>
                                "<td></td>"
                            )
                            .join("")
                        }

                      </tr>

                    `
                  )
                  .join("")
              }

            </tbody>

          </table>


        </body>

      </html>

    `;


    const printWindow =
      window.open(
        "",
        "_blank"
      );


    if (
      !printWindow
    ) {

      alert(
        "Please allow popups to print."
      );

      return;

    }


    printWindow.document.write(
      html
    );


    printWindow.document.close();


    printWindow.print();

  };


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
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Time Table Structure
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-body text-center">

                  <div
                    className="spinner-border text-primary"
                    role="status"
                  />


                  <div className="mt-2 text-muted">

                    Applying permissions and college scope for{" "}

                    <strong>
                      {activeRole || "selected role"}
                    </strong>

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
     VIEW PERMISSION DENIED
  ============================================================ */

  if (
    !canView
  ) {

    return (

      <div className="container-fluid">


        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">

              Subject Hub

            </li>

            <li className="breadcrumb-item active">

              Time Table Structure

            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-xl-12">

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


                  <div className="form-group">

                    <label>
                      Active Role
                    </label>

                    <input
                      type="text"
                      className="form-control"
                      value={
                        activeRole ||
                        ""
                      }
                      readOnly
                    />

                  </div>


                  <div className="form-group">

                    <label>
                      Page
                    </label>

                    <input
                      type="text"
                      className="form-control"
                      value={
                        pagePath ||
                        ""
                      }
                      readOnly
                    />

                  </div>


                  {permissionError && (

                    <div className="alert alert-warning mb-0">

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
     MAIN UI
  ============================================================ */

  return (

    <div className="container-fluid">


      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">

            Subject Hub

          </li>

          <li className="breadcrumb-item active">

            Time Table Structure

          </li>

        </ol>

      </div>


      <div className="content-wrapper">


        {!isSuperAdmin &&
          scopedCollegeId && (

          <div className="row gutters">

            <div className="col-12">

              <div className="alert alert-info">

                Timetable data is restricted to{" "}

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
              FORM
          ==================================================== */}

          <div className="col-xl-4 col-lg-5 col-md-12 col-sm-12 col-12">


            <div className="card">


              <div className="card-header">

                <div className="card-title">

                  <u>
                    Timetable Structure
                  </u>

                </div>

              </div>


              <div className="card-body">


                {/* =================================================
                    NO ADD BUT EDIT IS AVAILABLE
                ================================================= */}

                {!canAdd &&
                  !editId &&
                  canEdit && (

                  <div className="alert alert-info">

                    Add permission is disabled. Select Edit from an existing timetable.

                  </div>

                )}


                {/* =================================================
                    VIEW ONLY
                ================================================= */}

                {!canAdd &&
                  !canEdit && (

                  <div className="alert alert-warning">

                    This role has view-only access to the timetable form.

                  </div>

                )}


                <form
                  onSubmit={
                    handleSubmit
                  }
                >


                  <fieldset
                    disabled={
                      !canManageForm
                    }
                  >


                    {/* ==========================================
                        ACADEMIC FILTER
                    ========================================== */}

                    <div className="row g-3">


                      {isSuperAdmin ? (

                        <AcademicFilter

                          filters={
                            filters
                          }

                          colleges={
                            visibleColleges
                          }

                          departments={
                            departments
                          }

                          branches={
                            branches
                          }

                          sessions={
                            sessions
                          }

                          schemeValues={
                            schemeValues
                          }

                          onCollegeChange={
                            handleCollegeChange
                          }

                          onDepartmentChange={
                            handleDepartmentChange
                          }

                          onBranchChange={
                            handleBranchChange
                          }

                          onChange={
                            handleChange
                          }

                        />

                      ) : (

                        <>

                          {/* ========================================
                              COLLEGE LOCKED FOR NON SUPER ADMIN
                          ======================================== */}

                          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12 col-12 mb-3">

                            <label>
                              College
                            </label>

                            <input

                              type="text"

                              className="form-control"

                              value={
                                currentCollegeName
                              }

                              readOnly

                            />

                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12 mb-3">

                            <label>
                              Department
                            </label>

                            <select

                              className="form-control"

                              value={
                                filters.departmentId ||
                                ""
                              }

                              disabled={
                                !filters.collegeId
                              }

                              onChange={
                                handleDepartmentChange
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

                                    {department.name}

                                  </option>

                                )
                              )}

                            </select>

                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12 mb-3">

                            <label>
                              Branch
                            </label>

                            <select

                              className="form-control"

                              value={
                                filters.branchId ||
                                ""
                              }

                              disabled={
                                !filters.departmentId
                              }

                              onChange={
                                handleBranchChange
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

                                    {branch.name}

                                  </option>

                                )
                              )}

                            </select>

                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12 mb-3">

                            <label>
                              Session
                            </label>

                            <select

                              className="form-control"

                              name="session"

                              value={
                                filters.session ||
                                ""
                              }

                              disabled={
                                !filters.branchId
                              }

                              onChange={
                                handleChange
                              }

                            >

                              <option value="">
                                Select Session
                              </option>

                              {sessions.map(
                                session => (

                                  <option
                                    key={
                                      session.id
                                    }
                                    value={
                                      session.session
                                    }
                                  >

                                    {session.session}

                                  </option>

                                )
                              )}

                            </select>

                          </div>


                          <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 col-12 mb-3">

                            <label>
                              Semester / Year
                            </label>

                            <select

                              className="form-control"

                              name="schemeValue"

                              value={
                                filters.schemeValue ||
                                ""
                              }

                              disabled={
                                !filters.session
                              }

                              onChange={
                                handleChange
                              }

                            >

                              <option value="">
                                Select Semester / Year
                              </option>

                              {schemeValues.map(
                                (
                                  value,
                                  index
                                ) => (

                                  <option
                                    key={
                                      `${value}-${index}`
                                    }
                                    value={
                                      value
                                    }
                                  >

                                    {value}

                                  </option>

                                )
                              )}

                            </select>

                          </div>

                        </>

                      )}


                    </div>


                    {/* ==========================================
                        DUPLICATE
                    ========================================== */}

                    {duplicateFound &&
                      !editId && (

                      <div className="alert alert-danger mt-3">

                        Timetable already exists.

                      </div>

                    )}


                    {/* ==========================================
                        WORKING DAYS
                    ========================================== */}

                    <div className="mt-4">


                      <strong>

                        Working Days

                      </strong>


                      <div className="d-flex flex-wrap">


                        {DAYS.map(
                          (
                            day
                          ) => (

                            <span

                              key={
                                day
                              }

                              onClick={() =>
                                toggleDay(
                                  day
                                )
                              }

                              className={

                                `px-3 py-2 m-1 rounded-pill ${
                                  form.workingDays.includes(
                                    day
                                  )
                                    ? "bg-primary text-white"
                                    : "bg-light border"
                                }`

                              }

                              style={{

                                cursor:
                                  canManageForm
                                    ? "pointer"
                                    : "not-allowed",

                              }}

                            >

                              {day}

                            </span>

                          )
                        )}


                      </div>


                    </div>


                    {/* ==========================================
                        PERIODS
                    ========================================== */}

                    <div className="card mt-4">


                      <div className="card-header d-flex justify-content-between">


                        <strong>

                          Periods

                        </strong>


                        {canManageForm && (

                          <button

                            type="button"

                            className="btn btn-sm btn-success"

                            onClick={
                              addPeriod
                            }

                          >

                            + Add

                          </button>

                        )}


                      </div>


                      <div className="table-responsive">


                        <table
                          className="table table-bordered mb-0"
                          style={{
                            minWidth: "520px",
                          }}
                        >


                          <tbody>


                            {form.periods.length ===
                              0 && (

                              <tr>

                                <td
                                  colSpan="4"
                                  className="text-center text-muted"
                                >

                                  No periods added.

                                </td>

                              </tr>

                            )}


                            {form.periods.map(
                              (
                                period,
                                index
                              ) => (

                                <tr
                                  key={
                                    index
                                  }
                                >


                                  <td>

                                    P
                                    {
                                      period.period
                                    }

                                  </td>


                                  <td>


                                    <input

                                      type="time"

                                      className="form-control"

                                      value={
                                        period.from
                                      }

                                      onChange={(
                                        event
                                      ) =>
                                        updatePeriod(

                                          index,

                                          "from",

                                          event
                                            .target
                                            .value

                                        )
                                      }

                                    />


                                  </td>


                                  <td>


                                    <input

                                      type="time"

                                      className="form-control"

                                      value={
                                        period.to
                                      }

                                      onChange={(
                                        event
                                      ) =>
                                        updatePeriod(

                                          index,

                                          "to",

                                          event
                                            .target
                                            .value

                                        )
                                      }

                                    />


                                  </td>


                                  <td>


                                    {canManageForm && (

                                      <button

                                        type="button"

                                        className="btn btn-sm btn-danger"

                                        onClick={() =>
                                          removePeriod(
                                            index
                                          )
                                        }

                                      >

                                        🗑

                                      </button>

                                    )}


                                  </td>


                                </tr>

                              )
                            )}


                          </tbody>


                        </table>


                      </div>


                    </div>


                    {/* ==========================================
                        SAVE BUTTON

                        Only when ADD permission exists.
                    ========================================== */}

                    <div className="d-flex flex-wrap mt-4">

                      {!editId &&
                        canAdd && (

                        <button

                          type="submit"

                          className="btn btn-primary mr-2 mb-2"

                          disabled={
                            duplicateFound
                          }

                        >

                          Save

                        </button>

                      )}


                      {/* ==========================================
                          UPDATE BUTTON

                          Only when EDIT permission exists.
                      ========================================== */}

                      {editId &&
                        canEdit && (

                        <>

                          <button

                            type="submit"

                            className="btn btn-primary mr-2 mb-2"

                          >

                            Update

                          </button>


                          <button

                            type="button"

                            className="btn btn-secondary mb-2"

                            onClick={
                              cancelEdit
                            }

                          >

                            Cancel

                          </button>

                        </>

                      )}

                    </div>


                  </fieldset>


                </form>


              </div>


            </div>


          </div>


          {/* ====================================================
              SAVED TIMETABLES
          ==================================================== */}

          <div className="col-xl-8 col-lg-7 col-md-12 col-sm-12 col-12 mt-3 mt-lg-0">


            <div className="card">


              <div className="card-header">


                <div className="row gutters align-items-center w-100">


                  <div className="col-md-8 col-sm-12 mb-2 mb-md-0">


                    <div className="card-title">

                      <u>

                        Saved Timetables

                      </u>

                    </div>


                  </div>


                  {/* =============================================
                      ACTIVE ROLE

                      Keep temporarily while testing.

                      If top dropdown says Faculty,
                      this MUST also say faculty.
                  ============================================= */}

                  <div className="col-md-4 col-sm-12 text-md-right">


                    <span className="badge badge-primary">

                      Role:{" "}
                      {activeRole}

                    </span>


                  </div>


                </div>


              </div>


              <div className="card-body p-0">


                {recordsLoading ? (


                  <div className="text-center p-5">


                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />


                    <div className="text-muted mt-2">

                      Loading timetables...

                    </div>


                  </div>


                ) : (


                  <div className="table-responsive">


                    <table
                      className="table table-bordered table-hover mb-0"
                      style={{
                        minWidth: "900px",
                      }}
                    >


                      <thead>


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
                            Session
                          </th>


                          <th>
                            Semester / Year
                          </th>


                          <th>
                            Actions
                          </th>


                        </tr>


                      </thead>


                      <tbody>


                        {records.length ===
                          0 && (

                          <tr>

                            <td
                              colSpan="6"
                              className="text-center text-muted p-4"
                            >

                              No timetable configurations found.

                            </td>

                          </tr>

                        )}


                        {records.map(
                          (
                            record
                          ) => (

                            <tr
                              key={
                                record.id
                              }
                            >


                              <td>

                                {
                                  collegeMap[
                                    record.collegeId
                                  ] ||
                                  "—"
                                }

                              </td>


                              <td>

                                {
                                  departmentMap[
                                    record.departmentId
                                  ] ||
                                  "—"
                                }

                              </td>


                              <td>

                                {
                                  branchMap[
                                    record.branchId
                                  ] ||
                                  "—"
                                }

                              </td>


                              <td>

                                {
                                  record.session ||
                                  "—"
                                }

                              </td>


                              <td>

                                {
                                  record.schemeValue ||
                                  "—"
                                }

                              </td>


                              <td>

                                <div className="d-flex flex-wrap">


                                {/* =================================
                                    EDIT

                                    Only appears when:

                                    edit = true
                                ================================= */}

                                {canEdit && (

                                  <button

                                    type="button"

                                    className="btn btn-sm btn-warning mr-2 mb-1"

                                    onClick={() =>
                                      handleEdit(
                                        record
                                      )
                                    }

                                  >

                                    Edit

                                  </button>

                                )}


                                {/* =================================
                                    DELETE

                                    Only appears when:

                                    delete = true
                                ================================= */}

                                {canDelete && (

                                  <button

                                    type="button"

                                    className="btn btn-sm btn-danger mr-2 mb-1"

                                    onClick={() =>
                                      handleDelete(
                                        record
                                      )
                                    }

                                  >

                                    Delete

                                  </button>

                                )}


                                {/* =================================
                                    PRINT

                                    Only appears when:

                                    print = true
                                ================================= */}

                                {canPrint && (

                                  <button

                                    type="button"

                                    className="btn btn-sm btn-secondary mb-1"

                                    onClick={() =>
                                      printBlankTimetable(
                                        record
                                      )
                                    }

                                  >

                                    Print

                                  </button>

                                )}


                                {/* =================================
                                    NO ACTION
                                ================================= */}

                                {!canEdit &&
                                  !canDelete &&
                                  !canPrint && (

                                  <span className="text-muted">

                                    No actions available

                                  </span>

                                )}


                                </div>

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


          </div>


        </div>


      </div>


    </div>

  );

};


export default AdminTimeTableStructure;
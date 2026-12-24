import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
} from "firebase/firestore";

import { getAuth, onAuthStateChanged } from "firebase/auth";

import { db } from "../firebase/firebase";

import { usePagePermissions } from "../hooks/usePagePermissions";

import * as XLSX from "xlsx";

import jsPDF from "jspdf";

import autoTable from "jspdf-autotable";


const clean = (value) => String(value ?? "").trim();

const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");


export const TrackLeave = () => {

  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE
  ============================================================ */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport,
    canDownload,
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";

  /* ============================================================
     AUTH / COLLEGE SCOPE
  ============================================================ */

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);

  const [users, setUsers] = useState([]);

  /* ============================================================
     FILTERS
  ============================================================ */

  const [collegeId, setCollegeId] = useState("");

  const [facultySearch, setFacultySearch] = useState("");

  const [recordSearch, setRecordSearch] = useState("");

  const [statusFilter, setStatusFilter] = useState("");

  const [leaveTypeFilter, setLeaveTypeFilter] = useState("");

  /* ============================================================
     FACULTY
  ============================================================ */

  const [selectedUser, setSelectedUser] = useState(null);

  /* ============================================================
     LEAVE
  ============================================================ */

  const [records, setRecords] = useState([]);

  const [leaveBalance, setLeaveBalance] = useState({});

  /* ============================================================
     LOADING
  ============================================================ */

  const [loadingUsers, setLoadingUsers] = useState(false);

  const [loadingLeave, setLoadingLeave] = useState(false);


  /* ============================================================
     LOGIN PROFILE
  ============================================================ */

  useEffect(() => {

    const auth = getAuth();

    const unsubscribe =
      onAuthStateChanged(
        auth,
        async (firebaseUser) => {

          setAuthReady(false);
          setScopeError("");

          if (!firebaseUser) {

            setLoggedInUser(null);
            setScopedCollegeId("");
            clearRoleScopedData();

            setScopeError(
              "Please login to ERP to access Track Leave."
            );

            setAuthReady(true);
            return;

          }

          try {

            let profile = null;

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

              profile = {
                id:
                  directSnapshot.id,

                ...directSnapshot.data(),
              };

            } else if (
              firebaseUser.email
            ) {

              const emailSnapshot =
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
                !emailSnapshot.empty
              ) {

                profile = {
                  id:
                    emailSnapshot.docs[0].id,

                  ...emailSnapshot.docs[0].data(),
                };

              }

            }

            if (!profile) {

              setLoggedInUser(null);

              setScopeError(
                "ERP user profile not found for the logged-in account."
              );

            } else {

              setLoggedInUser(
                profile
              );

            }

          } catch (error) {

            console.error(
              "Track Leave profile load error:",
              error
            );

            setLoggedInUser(null);

            setScopeError(
              "Unable to load the logged-in ERP user profile."
            );

          } finally {

            setAuthReady(true);

          }

        }
      );

    return () =>
      unsubscribe();

  }, []);


  /* ============================================================
     ACTIVE ROLE INITIALIZATION
  ============================================================ */

  useEffect(() => {

    if (
      permissionLoading ||
      !authReady
    ) {

      return;

    }

    clearRoleScopedData();

    if (
      !canView ||
      !loggedInUser
    ) {

      return;

    }

    initializeRoleScope();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    loggedInUser?.id,
  ]);


  /* ============================================================
     LOAD USERS WHEN COLLEGE CHANGES
  ============================================================ */

  useEffect(() => {

    setFacultySearch("");
    setRecordSearch("");
    setStatusFilter("");
    setLeaveTypeFilter("");

    setUsers([]);
    setSelectedUser(null);

    setRecords([]);
    setLeaveBalance({});

    if (
      !canView ||
      !collegeId
    ) {

      return;

    }

    fetchUsers(
      collegeId
    );

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    collegeId,
    activeRole,
    canView,
    scopedCollegeId,
  ]);


  /* ============================================================
     ROLE SCOPE HELPERS
  ============================================================ */

  const clearRoleScopedData = () => {

    setColleges([]);
    setUsers([]);

    setCollegeId("");
    setScopedCollegeId("");

    setFacultySearch("");
    setRecordSearch("");
    setStatusFilter("");
    setLeaveTypeFilter("");

    setSelectedUser(null);

    setRecords([]);
    setLeaveBalance({});

  };


  const resolveOwnCollege = async (
    profile = loggedInUser
  ) => {

    const collegeKey =

      profile?.collegeId ||

      profile?.college?.id ||

      profile?.college?.value ||

      profile?.collegeCode ||

      (
        typeof profile?.college ===
          "string"
          ? profile.college
          : ""
      ) ||

      profile?.collegeName ||

      "";

    if (!collegeKey) {

      return null;

    }

    try {

      const directSnapshot =
        await getDoc(
          doc(
            db,
            "colleges",
            String(
              collegeKey
            )
          )
        );

      if (
        directSnapshot.exists()
      ) {

        return {
          id:
            directSnapshot.id,

          ...directSnapshot.data(),
        };

      }

    } catch (error) {

      console.warn(
        "Direct college lookup failed:",
        error
      );

    }

    for (
      const field of [
        "collegeId",
        "collegeCode",
        "code",
        "name",
        "collegeName",
      ]
    ) {

      try {

        const snapshot =
          await getDocs(
            query(
              collection(
                db,
                "colleges"
              ),

              where(
                field,
                "==",
                collegeKey
              )
            )
          );

        if (
          !snapshot.empty
        ) {

          return {
            id:
              snapshot.docs[0].id,

            ...snapshot.docs[0].data(),
          };

        }

      } catch (error) {

        console.warn(
          `College lookup failed for ${field}:`,
          error
        );

      }

    }

    return null;

  };


  const canAccessCollege = (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {

    if (
      isSuperAdmin
    ) {

      return true;

    }

    const allowedCollegeId =

      clean(
        explicitScopedCollegeId
      ) ||

      clean(
        scopedCollegeId
      );

    return Boolean(
      allowedCollegeId &&
      clean(
        targetCollegeId
      ) ===
        allowedCollegeId
    );

  };


  const isOwnFaculty = (
    user
  ) => {

    if (
      !user ||
      !loggedInUser
    ) {

      return false;

    }

    const authUid =
      getAuth().currentUser?.uid ||
      "";

    const allowedIds = [

      loggedInUser.id,

      loggedInUser.uid,

      authUid,

    ]
      .filter(Boolean)
      .map(String);

    const targetId =
      String(
        user.id ||
        user.userId ||
        user.uid ||
        ""
      );

    if (
      targetId &&
      allowedIds.includes(
        targetId
      )
    ) {

      return true;

    }

    const myCode =
      clean(
        loggedInUser.facultyCode ||
        loggedInUser.employeeCode ||
        loggedInUser.employeeId ||
        loggedInUser.code
      )
        .toLowerCase();

    const targetCode =
      clean(
        user.facultyCode ||
        user.employeeCode ||
        user.employeeId ||
        user.code
      )
        .toLowerCase();

    if (
      myCode &&
      targetCode &&
      myCode === targetCode
    ) {

      return true;

    }

    const myEmail =
      clean(
        loggedInUser.email
      )
        .toLowerCase();

    const targetEmail =
      clean(
        user.email
      )
        .toLowerCase();

    return Boolean(
      myEmail &&
      targetEmail &&
      myEmail ===
        targetEmail
    );

  };


  const canAccessUser = (
    user
  ) => {

    if (
      !canView ||
      !user
    ) {

      return false;

    }

    const userCollegeId =
      clean(
        user.collegeId
      ) ||
      clean(
        collegeId
      );

    if (
      userCollegeId &&
      !canAccessCollege(
        userCollegeId
      )
    ) {

      return false;

    }

    if (
      isFacultyRole
    ) {

      return isOwnFaculty(
        user
      );

    }

    return true;

  };


  const initializeRoleScope =
    async () => {

      try {

        setRoleScopeLoading(
          true
        );

        setScopeError("");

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

          const data =
            snapshot.docs
              .map(
                (item) => ({
                  id:
                    item.id,

                  ...item.data(),
                })
              )
              .sort(
                (a, b) =>
                  String(
                    a.name ||
                    ""
                  )
                    .localeCompare(
                      String(
                        b.name ||
                        ""
                      )
                    )
              );

          setColleges(
            data
          );

          setScopedCollegeId(
            ""
          );

          return;

        }

        const ownCollege =
          await resolveOwnCollege(
            loggedInUser
          );

        if (
          !ownCollege
        ) {

          setColleges([]);

          setScopedCollegeId(
            ""
          );

          setScopeError(
            "No valid college is assigned to your ERP user account."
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

      } catch (error) {

        console.error(
          "Track Leave role scope error:",
          error
        );

        setScopeError(
          error.message ||
          "Unable to prepare Track Leave access."
        );

      } finally {

        setRoleScopeLoading(
          false
        );

      }

    };


  /* ============================================================
     SAFE TEXT

     IMPORTANT FIX:
     React cannot render an object directly.

     This helper safely converts any possible value into text.
  ============================================================ */

  const safeText = (
    value,
    fallback = "-"
  ) => {

    if (
      value === null ||
      value === undefined ||
      value === ""
    ) {

      return fallback;

    }


    /*
     * Primitive
     */

    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {

      return String(value);

    }


    /*
     * Firestore timestamp
     */

    if (
      typeof value?.toDate ===
      "function"
    ) {

      try {

        return value
          .toDate()
          .toLocaleString(
            "en-IN"
          );

      } catch (error) {

        return fallback;

      }

    }


    /*
     * Array
     */

    if (
      Array.isArray(value)
    ) {

      return value
        .map((item) =>
          safeText(
            item,
            ""
          )
        )
        .filter(Boolean)
        .join(", ");

    }


    /*
     * Faculty Object

     Example:

     {
       facultyId,
       facultyCode,
       facultyName
     }
    */

    if (
      typeof value === "object"
    ) {

      const personName =

        value.facultyName ||

        value.name ||

        value.fullName ||

        value.displayName ||

        value.userName ||

        "";


      const personCode =

        value.facultyCode ||

        value.employeeCode ||

        value.employeeId ||

        value.code ||

        "";


      if (
        personName ||
        personCode
      ) {

        if (
          personName &&
          personCode
        ) {

          return `${personName} (${personCode})`;

        }


        return (
          personName ||
          personCode
        );

      }


      /*
       * Common balance object
      */

      if (
        value.available !== undefined
      ) {

        return String(
          value.available
        );

      }


      if (
        value.remaining !== undefined
      ) {

        return String(
          value.remaining
        );

      }


      if (
        value.balance !== undefined
      ) {

        return String(
          value.balance
        );

      }


      if (
        value.total !== undefined
      ) {

        return String(
          value.total
        );

      }


      /*
       * Last safe fallback
      */

      try {

        return JSON.stringify(
          value
        );

      } catch (error) {

        return fallback;

      }

    }


    return String(value);

  };


  /* ============================================================
     FORMAT DATE
  ============================================================ */

  const formatDate = (
    value,
    includeTime = false
  ) => {

    if (!value) {

      return "-";

    }


    try {

      let date;


      /*
       * Firestore timestamp
      */

      if (
        typeof value?.toDate ===
        "function"
      ) {

        date =
          value.toDate();

      }


      /*
       * JS Date
      */

      else if (
        value instanceof Date
      ) {

        date =
          value;

      }


      /*
       * Object containing date
      */

      else if (
        typeof value ===
          "object" &&
        value.seconds
      ) {

        date =
          new Date(
            value.seconds *
              1000
          );

      }


      /*
       * String / number
      */

      else {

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

        return safeText(
          value
        );

      }


      if (
        includeTime
      ) {

        return date.toLocaleString(
          "en-IN",
          {
            day:
              "2-digit",

            month:
              "short",

            year:
              "numeric",

            hour:
              "2-digit",

            minute:
              "2-digit",
          }
        );

      }


      return date.toLocaleDateString(
        "en-IN",
        {
          day:
            "2-digit",

          month:
            "short",

          year:
            "numeric",
        }
      );

    } catch (error) {

      return safeText(
        value
      );

    }

  };


  /* ============================================================
     COLLEGE CHANGE
  ============================================================ */

  const handleCollegeChange = async (
    value
  ) => {

    if (
      !isSuperAdmin
    ) {

      return;

    }

    setCollegeId(
      value
    );

  };


  /* ============================================================
     FETCH USERS

     Only query collegeId in Firestore.
     Status is filtered locally.

     This reduces Firestore index problems.
  ============================================================ */

  const fetchUsers = async (
    college
  ) => {

    if (
      !college ||
      !canView
    ) {

      setUsers([]);
      return [];

    }

    if (
      !canAccessCollege(
        college
      )
    ) {

      setUsers([]);

      setScopeError(
        "You cannot view Faculty / Staff from another college."
      );

      return [];

    }

    try {

      setLoadingUsers(
        true
      );


      const usersQuery =
        query(
          collection(
            db,
            "users"
          ),

          where(
            "collegeId",
            "==",
            college
          )
        );


      const snapshot =
        await getDocs(
          usersQuery
        );


      let data =
        snapshot.docs.map(
          (item) => ({
            id:
              item.id,

            ...item.data(),
          })
        );


      /*
       * Do not show students.
       */

      data =
        data.filter(
          (user) => {

            const roleValues = [

              user.role,

              user.roleName,

              ...(Array.isArray(
                user.roles
              )
                ? user.roles
                : []),

            ]
              .filter(Boolean)
              .map(
                (role) =>
                  normalizeRole(
                    role
                  )
              );


            if (
              roleValues.includes(
                "student"
              )
            ) {

              return false;

            }


            /*
             * Show active or users where
             * status is missing.
             */

            if (
              user.status &&
              String(
                user.status
              ).toLowerCase() !==
                "active"
            ) {

              return false;

            }


            return true;

          }
        );


      data.sort(
        (a, b) => {

          const nameA =

            a.name ||

            a.facultyName ||

            a.fullName ||

            "";


          const nameB =

            b.name ||

            b.facultyName ||

            b.fullName ||

            "";


          return String(
            nameA
          ).localeCompare(
            String(
              nameB
            )
          );

        }
      );


      if (
        isFacultyRole
      ) {

        data =
          data.filter(
            (user) =>
              isOwnFaculty(
                user
              )
          );

      }

      setUsers(
        data
      );

      if (
        isFacultyRole &&
        data.length === 1
      ) {

        await handleSelectUser(
          data[0],
          true
        );

      }

      return data;

    } catch (error) {

      console.error(
        "Faculty fetch error:",
        error
      );

      alert(
        `Unable to load Faculty / Staff.\n\n${error.message}`
      );

      setUsers(
        []
      );

      return [];

    } finally {

      setLoadingUsers(
        false
      );

    }

  };


  /* ============================================================
     FACULTY NAME
  ============================================================ */

  const getFacultyName = (
    user
  ) => {

    return (

      user?.name ||

      user?.facultyName ||

      user?.fullName ||

      user?.displayName ||

      user?.userName ||

      "Unknown"

    );

  };


  const getFacultyCode = (
    user
  ) => {

    return (

      user?.facultyCode ||

      user?.employeeCode ||

      user?.employeeId ||

      "-"

    );

  };


  /* ============================================================
     FILTER FACULTY
  ============================================================ */

  const filteredUsers =
    useMemo(() => {

      const text =
        facultySearch
          .trim()
          .toLowerCase();


      const scopedUsers =
        users.filter(
          (user) =>
            canAccessUser(
              user
            )
        );

      if (!text) {

        return scopedUsers;

      }

      return scopedUsers.filter(
        (user) => {

          const searchableText = [

            getFacultyName(
              user
            ),

            getFacultyCode(
              user
            ),

            user.email,

            user.mobile,

            user.departmentName,

            user.roleName,

            user.role,

          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();


          return searchableText.includes(
            text
          );

        }
      );

    }, [
      users,
      facultySearch,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);


  /* ============================================================
     SELECT FACULTY
  ============================================================ */

  const handleSelectUser = async (
    user,
    automaticSelection = false
  ) => {

    if (
      !canView
    ) {

      return;

    }

    if (
      !user ||
      !canAccessUser(
        user
      )
    ) {

      if (
        !automaticSelection
      ) {

        alert(
          "You cannot access this Faculty / Staff leave record."
        );

      }

      return;

    }

    setSelectedUser(
      user
    );

    setRecordSearch(
      ""
    );

    setStatusFilter(
      ""
    );

    setLeaveTypeFilter(
      ""
    );

    setRecords(
      []
    );

    setLeaveBalance(
      {}
    );


    try {

      setLoadingLeave(
        true
      );


      /* ---------------------------------------------------------
         LEAVE REQUESTS
      --------------------------------------------------------- */

      const leaveQuery =
        query(
          collection(
            db,
            "leave_requests"
          ),

          where(
            "facultyId",
            "==",
            user.id
          )
        );


      const leaveSnapshot =
        await getDocs(
          leaveQuery
        );


      let leaveData =
        leaveSnapshot.docs.map(
          (item) => ({

            id:
              item.id,

            ...item.data(),

          })
        );


      leaveData =
        leaveData.filter(
          (record) =>
            !record.collegeId ||
            canAccessCollege(
              record.collegeId
            )
        );

      /*
       * Newest first
      */

      leaveData.sort(
        (a, b) => {

          const getTime = (
            record
          ) => {

            const value =

              record.createdAt ||

              record.appliedAt ||

              record.date ||

              record.fromDate;


            if (
              typeof value?.toDate ===
              "function"
            ) {

              return value
                .toDate()
                .getTime();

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


          return (
            getTime(b) -
            getTime(a)
          );

        }
      );


      setRecords(
        leaveData
      );


      /* ---------------------------------------------------------
         LEAVE BALANCE
      --------------------------------------------------------- */

      const balanceRef =
        doc(
          db,
          "faculty_leave_balance",
          user.id
        );


      const balanceSnapshot =
        await getDoc(
          balanceRef
        );


      if (
        balanceSnapshot.exists()
      ) {

        const balanceData =
          balanceSnapshot.data();


        setLeaveBalance(

          balanceData.leaveBalances ||

          balanceData.balances ||

          balanceData ||

          {}

        );

      } else {

        setLeaveBalance(
          {}
        );

      }

    } catch (error) {

      console.error(
        "Leave fetch error:",
        error
      );

      alert(
        `Unable to load Leave Records.\n\n${error.message}`
      );

    } finally {

      setLoadingLeave(
        false
      );

    }

  };


  /* ============================================================
     RESOLVE USER

     FIXES YOUR CURRENT ERROR.

     Handles:
     "FAC001"

     OR

     {
       facultyId,
       facultyCode,
       facultyName
     }
  ============================================================ */

  const resolveUser = (
    value
  ) => {

    if (!value) {

      return "-";

    }


    /*
     * Object
    */

    if (
      typeof value ===
      "object"
    ) {

      const facultyId =
        value.facultyId ||
        value.userId ||
        value.id ||
        "";


      const facultyCode =
        value.facultyCode ||
        value.employeeCode ||
        value.employeeId ||
        "";


      const facultyName =
        value.facultyName ||
        value.name ||
        value.fullName ||
        value.displayName ||
        "";


      /*
       * If object already contains
       * name, render it directly.
      */

      if (
        facultyName
      ) {

        return facultyCode

          ? `${facultyName} (${facultyCode})`

          : facultyName;

      }


      /*
       * Try facultyId
      */

      if (
        facultyId
      ) {

        const user =
          users.find(
            (item) =>
              item.id ===
              facultyId
          );


        if (user) {

          return `${getFacultyName(
            user
          )} (${getFacultyCode(
            user
          )})`;

        }

      }


      /*
       * Try code
      */

      if (
        facultyCode
      ) {

        const user =
          users.find(
            (item) =>
              String(
                getFacultyCode(
                  item
                )
              ) ===
              String(
                facultyCode
              )
          );


        if (user) {

          return `${getFacultyName(
            user
          )} (${getFacultyCode(
            user
          )})`;

        }


        return String(
          facultyCode
        );

      }


      return safeText(
        value
      );

    }


    /*
     * String
    */

    const code =
      String(value);


    if (
      [
        "APPROVED",
        "REJECTED",
        "PENDING",
      ].includes(
        code.toUpperCase()
      )
    ) {

      return code;

    }


    /*
     * Search ID or code
    */

    const user =
      users.find(
        (item) => {

          return (

            item.id ===
              code ||

            String(
              getFacultyCode(
                item
              )
            ) ===
              code

          );

        }
      );


    if (user) {

      return `${getFacultyName(
        user
      )} (${getFacultyCode(
        user
      )})`;

    }


    return code;

  };


  /* ============================================================
     FORWARD CHAIN
  ============================================================ */

  const getForwardingChainText = (
    record
  ) => {

    const chain =
      Array.isArray(
        record.forwardingChain
      )
        ? record.forwardingChain
        : [];


    if (
      chain.length === 0
    ) {

      return "-";

    }


    return chain
      .map(
        (
          step,
          index
        ) => {

          const from =
            resolveUser(
              step?.from
            );


          const to =
            resolveUser(
              step?.to
            );


          const stepStatus =
            safeText(
              step?.status,
              ""
            );


          return `${index + 1}. ${from} → ${to}${
            stepStatus
              ? ` [${stepStatus}]`
              : ""
          }`;

        }
      )
      .join(" | ");

  };


  /* ============================================================
     RENDER FORWARD CHAIN
  ============================================================ */

  const renderForwardingChain = (
    record
  ) => {

    const chain =
      Array.isArray(
        record.forwardingChain
      )
        ? record.forwardingChain
        : [];


    if (
      chain.length === 0
    ) {

      return "-";

    }


    return (

      <ul
        className="mb-0"
        style={{
          paddingLeft:
            "18px",

          fontSize:
            "12px",
        }}
      >

        {chain.map(
          (
            step,
            index
          ) => (

            <li
              key={
                `${record.id}_${index}`
              }
              className="mb-1"
            >

              <strong>

                {
                  resolveUser(
                    step?.from
                  )
                }

              </strong>

              {" → "}

              <strong>

                {
                  resolveUser(
                    step?.to
                  )
                }

              </strong>


              {step?.status && (

                <>

                  {" "}

                  <span
                    className={
                      getStatusClass(
                        step.status
                      )
                    }
                  >

                    {
                      safeText(
                        step.status
                      )
                    }

                  </span>

                </>

              )}

            </li>

          )
        )}

      </ul>

    );

  };


  /* ============================================================
     STATUS BADGE
  ============================================================ */

  const getStatusClass = (
    status
  ) => {

    const value =
      String(
        status || ""
      )
        .trim()
        .toLowerCase();


    if (
      value ===
      "approved"
    ) {

      return "badge badge-success";

    }


    if (
      value ===
      "rejected"
    ) {

      return "badge badge-danger";

    }


    if (
      value ===
      "pending"
    ) {

      return "badge badge-warning";

    }


    if (
      value ===
      "forwarded"
    ) {

      return "badge badge-info";

    }


    return "badge badge-secondary";

  };


  /* ============================================================
     LEAVE TYPE
  ============================================================ */

  const getLeaveType = (
    record
  ) => {

    return safeText(

      record.leaveType ||

      record.type ||

      record.leaveCategory,

      "-"

    );

  };


  /* ============================================================
     DAY TYPE
  ============================================================ */

  const getDayType = (
    record
  ) => {

    return safeText(

      record.dayType ||

      record.durationType ||

      "Full Day"

    );

  };


  /* ============================================================
     RECORD DATE
  ============================================================ */

  const getRecordDate = (
    record
  ) => {

    const fromDate =

      record.fromDate ||

      record.startDate ||

      record.date;


    const toDate =

      record.toDate ||

      record.endDate;


    if (
      fromDate &&
      toDate &&
      toDateString(fromDate) !==
        toDateString(toDate)
    ) {

      return `${formatDate(
        fromDate
      )} - ${formatDate(
        toDate
      )}`;

    }


    return formatDate(
      fromDate
    );

  };


  /* ============================================================
     DATE STRING FOR COMPARISON
  ============================================================ */

  const toDateString = (
    value
  ) => {

    if (!value) {

      return "";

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
        value instanceof Date
      ) {

        date =
          value;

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

        return safeText(
          value
        );

      }


      return `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(
        2,
        "0"
      )}-${String(
        date.getDate()
      ).padStart(
        2,
        "0"
      )}`;

    } catch (error) {

      return safeText(
        value
      );

    }

  };


  /* ============================================================
     LEAVE DAYS
  ============================================================ */

  const getLeaveDays = (
    record
  ) => {

    const dayType =
      String(
        record.dayType ||
        ""
      ).toLowerCase();


    if (
      dayType.includes(
        "half"
      )
    ) {

      return 0.5;

    }


    const fromValue =

      record.fromDate ||

      record.startDate ||

      record.date;


    const toValue =

      record.toDate ||

      record.endDate;


    if (
      !fromValue ||
      !toValue
    ) {

      return 1;

    }


    try {

      const fromDate =
        typeof fromValue?.toDate ===
        "function"
          ? fromValue.toDate()
          : new Date(
              fromValue
            );


      const toDate =
        typeof toValue?.toDate ===
        "function"
          ? toValue.toDate()
          : new Date(
              toValue
            );


      if (
        Number.isNaN(
          fromDate.getTime()
        ) ||
        Number.isNaN(
          toDate.getTime()
        )
      ) {

        return 1;

      }


      const difference =
        Math.floor(
          (
            toDate -
            fromDate
          ) /
          (
            1000 *
            60 *
            60 *
            24
          )
        );


      return Math.max(
        1,
        difference + 1
      );

    } catch (error) {

      return 1;

    }

  };


  /* ============================================================
     UNIQUE FILTER VALUES
  ============================================================ */

  const statusOptions =
    useMemo(() => {

      return [
        ...new Set(
          records
            .map(
              (record) =>
                safeText(
                  record.status,
                  ""
                )
            )
            .filter(Boolean)
        ),
      ];

    }, [records]);


  const leaveTypeOptions =
    useMemo(() => {

      return [
        ...new Set(
          records
            .map(
              (record) =>
                getLeaveType(
                  record
                )
            )
            .filter(
              (type) =>
                type &&
                type !== "-"
            )
        ),
      ];

    }, [records]);


  /* ============================================================
     FILTER LEAVE RECORDS
  ============================================================ */

  const filteredRecords =
    useMemo(() => {

      const text =
        recordSearch
          .trim()
          .toLowerCase();


      return records.filter(
        (record) => {

          /* STATUS */

          if (
            statusFilter &&
            safeText(
              record.status,
              ""
            ) !==
              statusFilter
          ) {

            return false;

          }


          /* LEAVE TYPE */

          if (
            leaveTypeFilter &&
            getLeaveType(
              record
            ) !==
              leaveTypeFilter
          ) {

            return false;

          }


          /* SEARCH */

          if (!text) {

            return true;

          }


          const searchable = [

            getRecordDate(
              record
            ),

            getLeaveType(
              record
            ),

            getDayType(
              record
            ),

            safeText(
              record.reason,
              ""
            ),

            safeText(
              record.status,
              ""
            ),

            getForwardingChainText(
              record
            ),

            safeText(
              record.remarks,
              ""
            ),

          ]
            .join(" ")
            .toLowerCase();


          return searchable.includes(
            text
          );

        }
      );

    }, [
      records,
      recordSearch,
      statusFilter,
      leaveTypeFilter,
      users,
    ]);


  /* ============================================================
     LEAVE SUMMARY
  ============================================================ */

  const leaveSummary =
    useMemo(() => {

      const result = {

        totalRequests:
          records.length,

        approved:
          0,

        pending:
          0,

        rejected:
          0,

        totalDays:
          0,

        approvedDays:
          0,

      };


      records.forEach(
        (record) => {

          const status =
            String(
              record.status ||
              ""
            ).toLowerCase();


          const days =
            Number(
              getLeaveDays(
                record
              )
            );


          result.totalDays +=
            days;


          if (
            status ===
            "approved"
          ) {

            result.approved +=
              1;

            result.approvedDays +=
              days;

          } else if (
            status ===
            "rejected"
          ) {

            result.rejected +=
              1;

          } else {

            result.pending +=
              1;

          }

        }
      );


      return result;

    }, [records]);


  /* ============================================================
     LEAVE TYPE SUMMARY

     CL-2, ML-2 etc.
  ============================================================ */

  const leaveTypeSummary =
    useMemo(() => {

      const counts = {};


      records.forEach(
        (record) => {

          const type =
            getLeaveType(
              record
            );


          const days =
            getLeaveDays(
              record
            );


          if (
            type &&
            type !== "-"
          ) {

            counts[type] =
              (
                counts[type] ||
                0
              ) +
              days;

          }

        }
      );


      return Object.entries(
        counts
      )
        .map(
          ([type, days]) =>
            `${type}-${days}`
        )
        .join(", ");

    }, [records]);


  /* ============================================================
     LEAVE BALANCE VALUE

     Prevents object rendering error.
  ============================================================ */

  const getLeaveBalanceValue = (
    value
  ) => {

    if (
      value === null ||
      value === undefined
    ) {

      return "-";

    }


    if (
      typeof value !==
      "object"
    ) {

      return String(
        value
      );

    }


    /*
     * Common balance structures
    */

    if (
      value.remaining !==
      undefined
    ) {

      return String(
        value.remaining
      );

    }


    if (
      value.available !==
      undefined
    ) {

      return String(
        value.available
      );

    }


    if (
      value.balance !==
      undefined
    ) {

      return String(
        value.balance
      );

    }


    if (
      value.total !==
      undefined
    ) {

      return String(
        value.total
      );

    }


    return safeText(
      value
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
      !selectedUser ||
      !canAccessUser(
        selectedUser
      )
    ) {

      alert(
        "Please select Faculty / Staff."
      );

      return;

    }


    if (
      filteredRecords.length ===
      0
    ) {

      alert(
        "No leave records to export."
      );

      return;

    }


    const data =
      filteredRecords.map(
        (
          record,
          index
        ) => ({

          "#":
            index + 1,

          "Faculty Name":
            getFacultyName(
              selectedUser
            ),

          "Faculty Code":
            getFacultyCode(
              selectedUser
            ),

          Date:
            getRecordDate(
              record
            ),

          "Leave Type":
            getLeaveType(
              record
            ),

          "Day Type":
            getDayType(
              record
            ),

          Days:
            getLeaveDays(
              record
            ),

          Reason:
            safeText(
              record.reason
            ),

          "Forward Chain":
            getForwardingChainText(
              record
            ),

          Status:
            safeText(
              record.status
            ),

          "Applied On":
            formatDate(
              record.createdAt ||
              record.appliedAt,
              true
            ),

        })
      );


    const workbook =
      XLSX.utils.book_new();


    const worksheet =
      XLSX.utils.json_to_sheet(
        data
      );


    worksheet["!cols"] = [

      { wch: 6 },

      { wch: 25 },

      { wch: 18 },

      { wch: 24 },

      { wch: 18 },

      { wch: 15 },

      { wch: 10 },

      { wch: 35 },

      { wch: 60 },

      { wch: 15 },

      { wch: 22 },

    ];


    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Leave Records"
    );


    /* ---------------------------------------------------------
       BALANCE SHEET
    --------------------------------------------------------- */

    const balanceData =
      Object.entries(
        leaveBalance
      ).map(
        ([type, balance]) => ({

          "Leave Type":
            type,

          Balance:
            getLeaveBalanceValue(
              balance
            ),

        })
      );


    if (
      balanceData.length >
      0
    ) {

      const balanceSheet =
        XLSX.utils.json_to_sheet(
          balanceData
        );


      XLSX.utils.book_append_sheet(
        workbook,
        balanceSheet,
        "Leave Balance"
      );

    }


    XLSX.writeFile(
      workbook,
      `Leave_Records_${getFacultyCode(
        selectedUser
      )}.xlsx`
    );

  };


  /* ============================================================
     EXPORT PDF
  ============================================================ */

  const exportPDF = () => {

    if (
      !canDownload
    ) {

      alert(
        "You do not have Download permission."
      );

      return;

    }

    if (
      !selectedUser ||
      !canAccessUser(
        selectedUser
      )
    ) {

      alert(
        "Please select Faculty / Staff."
      );

      return;

    }


    if (
      filteredRecords.length ===
      0
    ) {

      alert(
        "No leave records to export."
      );

      return;

    }


    const pdf =
      new jsPDF(
        "landscape"
      );


    pdf.setFontSize(
      15
    );


    pdf.text(
      "Faculty Leave Report",
      14,
      15
    );


    pdf.setFontSize(
      9
    );


    pdf.text(
      `Faculty: ${getFacultyName(
        selectedUser
      )}`,
      14,
      23
    );


    pdf.text(
      `Faculty Code: ${getFacultyCode(
        selectedUser
      )}`,
      14,
      29
    );


    pdf.text(
      `Total Requests: ${leaveSummary.totalRequests}`,
      14,
      35
    );


    pdf.text(
      `Approved: ${leaveSummary.approved} | Pending: ${leaveSummary.pending} | Rejected: ${leaveSummary.rejected}`,
      14,
      41
    );


    pdf.text(
      `Leave Summary: ${
        leaveTypeSummary ||
        "-"
      }`,
      14,
      47
    );


    autoTable(
      pdf,
      {

        startY:
          54,

        head: [
          [
            "#",
            "Date",
            "Leave Type",
            "Day",
            "Days",
            "Reason",
            "Forward Chain",
            "Status",
          ],
        ],

        body:
          filteredRecords.map(
            (
              record,
              index
            ) => [

              index + 1,

              getRecordDate(
                record
              ),

              getLeaveType(
                record
              ),

              getDayType(
                record
              ),

              getLeaveDays(
                record
              ),

              safeText(
                record.reason
              ),

              getForwardingChainText(
                record
              ),

              safeText(
                record.status
              ),

            ]
          ),

        styles: {

          fontSize:
            7,

          cellPadding:
            2,

          valign:
            "middle",

        },

        columnStyles: {

          0: {
            cellWidth:
              8,
          },

          1: {
            cellWidth:
              28,
          },

          2: {
            cellWidth:
              22,
          },

          3: {
            cellWidth:
              20,
          },

          4: {
            cellWidth:
              12,
          },

          5: {
            cellWidth:
              45,
          },

          6: {
            cellWidth:
              90,
          },

          7: {
            cellWidth:
              22,
          },

        },

      }
    );


    pdf.save(
      `Leave_Report_${getFacultyCode(
        selectedUser
      )}.pdf`
    );

  };


  /* ============================================================
     RESET RECORD FILTERS
  ============================================================ */

  const clearRecordFilters = () => {

    setRecordSearch(
      ""
    );

    setStatusFilter(
      ""
    );

    setLeaveTypeFilter(
      ""
    );

  };


  /* ============================================================
     ACCESS STATES
  ============================================================ */

  if (
    permissionLoading ||
    !authReady ||
    roleScopeLoading
  ) {

    return (

      <div className="container-fluid">

        <div className="content-wrapper">

          <div className="card">

            <div className="card-body text-center py-5">

              Loading Track Leave...

            </div>

          </div>

        </div>

      </div>

    );

  }

  if (
    !canView
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              HR
            </li>

            <li className="breadcrumb-item">
              Leave
            </li>

            <li className="breadcrumb-item active">
              Track Leave
            </li>

          </ol>

        </div>

        <div className="content-wrapper">

          <div className="card">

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


  /* ============================================================
     UI
  ============================================================ */

  return (

    <div className="container-fluid track-leave-page">

      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            HR
          </li>

          <li className="breadcrumb-item">
            Leave
          </li>

          <li className="breadcrumb-item active">
            Track Leave
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {scopeError && (

          <div className="alert alert-danger">

            {scopeError}

          </div>

        )}

        {/* ======================================================
            TITLE / FILTER
        ====================================================== */}

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    Track Faculty / Staff Leave
                  </u>

                </div>

              </div>


              <div className="card-body">

                <div className="row">


                  {/* COLLEGE */}

                  <div className="col-xl-6 col-lg-6 col-md-6">

                    <div className="form-group">

                      <label>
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
                          ) =>
                            handleCollegeChange(
                              event
                                .target
                                .value
                            )
                          }
                        >

                          <option value="">
                            Select College
                          </option>

                          {colleges.map(
                            (college) => (

                              <option
                                key={
                                  college.id
                                }
                                value={
                                  college.id
                                }
                              >

                                {
                                  safeText(
                                    college.name
                                  )
                                }

                              </option>

                            )
                          )}

                        </select>

                      ) : (

                        <input
                          className="form-control"
                          value={
                            colleges.find(
                              (college) =>
                                college.id ===
                                collegeId
                            )?.name ||
                            loggedInUser?.collegeName ||
                            "-"
                          }
                          readOnly
                        />

                      )}

                      <small className="text-muted d-block mt-1">
                        Active Role:{" "}
                        <strong>
                          {activeRole || "-"}
                        </strong>
                        {isFacultyRole &&
                          " — own leave only"}
                      </small>

                    </div>

                  </div>


                  {/* FACULTY SEARCH */}

                  <div className="col-xl-6 col-lg-6 col-md-6">

                    <div className="form-group">

                      <label>
                        Search Faculty / Staff
                      </label>

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search by Name, Code, Email..."
                        value={
                          facultySearch
                        }
                        disabled={
                          !collegeId ||
                          isFacultyRole
                        }
                        onChange={(
                          event
                        ) =>
                          setFacultySearch(
                            event
                              .target
                              .value
                          )
                        }
                      />

                    </div>

                  </div>


                </div>

              </div>

            </div>

          </div>

        </div>


        {/* ======================================================
            FACULTY + DETAILS
        ====================================================== */}

        {collegeId && (

          <div className="row gutters">

            {/* ==================================================
                FACULTY LIST
            ================================================== */}

            <div className="col-xl-4 col-lg-4 col-md-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    {isFacultyRole
                      ? "My Profile"
                      : "Faculty / Staff"}

                    {" "}

                    <small>
                      (
                      {
                        filteredUsers.length
                      }
                      )
                    </small>

                  </div>

                </div>


                <div
                  className="card-body"
                  style={{
                    maxHeight:
                      "520px",

                    overflowY:
                      "auto",
                  }}
                >

                  {loadingUsers ? (

                    <div className="text-center">

                      Loading Faculty / Staff...

                    </div>

                  ) : filteredUsers.length ===
                    0 ? (

                    <div className="text-center text-muted">

                      No Faculty / Staff found.

                    </div>

                  ) : (

                    <div className="list-group">

                      {filteredUsers.map(
                        (user) => {

                          const active =
                            selectedUser?.id ===
                            user.id;


                          return (

                            <button
                              key={
                                user.id
                              }
                              type="button"
                              className={
                                `list-group-item list-group-item-action ${
                                  active
                                    ? "active"
                                    : ""
                                }`
                              }
                              onClick={() =>
                                handleSelectUser(
                                  user
                                )
                              }
                            >

                              <div className="d-flex justify-content-between align-items-center">

                                <div>

                                  <strong>

                                    {
                                      getFacultyName(
                                        user
                                      )
                                    }

                                  </strong>

                                  <br />

                                  <small>

                                    {
                                      getFacultyCode(
                                        user
                                      )
                                    }

                                  </small>


                                  {user.email && (

                                    <>

                                      <br />

                                      <small>

                                        {
                                          safeText(
                                            user.email
                                          )
                                        }

                                      </small>

                                    </>

                                  )}

                                </div>

                              </div>

                            </button>

                          );

                        }
                      )}

                    </div>

                  )}

                </div>

              </div>

            </div>


            {/* ==================================================
                FACULTY DETAILS
            ================================================== */}

            <div className="col-xl-8 col-lg-8 col-md-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    Leave Information

                  </div>

                </div>


                <div className="card-body">

                  {!selectedUser ? (

                    <div className="text-center text-muted">

                      {isFacultyRole
                        ? "Your Faculty profile could not be matched with the logged-in ERP account."
                        : "Select Faculty / Staff from the left panel."}

                    </div>

                  ) : (

                    <>

                      {/* FACULTY INFORMATION */}

                      <div className="row">

                        <div className="col-md-4">

                          <small>
                            Faculty / Staff
                          </small>

                          <h6>

                            {
                              getFacultyName(
                                selectedUser
                              )
                            }

                          </h6>

                        </div>


                        <div className="col-md-4">

                          <small>
                            Employee Code
                          </small>

                          <h6>

                            {
                              getFacultyCode(
                                selectedUser
                              )
                            }

                          </h6>

                        </div>


                        <div className="col-md-4">

                          <small>
                            Email
                          </small>

                          <h6>

                            {
                              safeText(
                                selectedUser.email
                              )
                            }

                          </h6>

                        </div>

                      </div>


                      <hr />


                      {/* LEAVE BALANCE */}

                      <h6 className="mb-3">

                        Leave Balance

                      </h6>


                      {Object.keys(
                        leaveBalance
                      ).length ===
                      0 ? (

                        <div className="alert alert-warning mb-0">

                          No Leave Balance found for this faculty/staff.

                        </div>

                      ) : (

                        <div className="row">

                          {Object.entries(
                            leaveBalance
                          ).map(
                            (
                              [
                                type,
                                balance,
                              ]
                            ) => (

                              <div
                                key={
                                  type
                                }
                                className="col-xl-3 col-lg-4 col-md-4 col-sm-6 mb-2"
                              >

                                <div className="card mb-0">

                                  <div className="card-body">

                                    <small>

                                      {
                                        safeText(
                                          type
                                        )
                                      }

                                    </small>

                                    <h5 className="mb-0">

                                      {
                                        getLeaveBalanceValue(
                                          balance
                                        )
                                      }

                                    </h5>

                                  </div>

                                </div>

                              </div>

                            )
                          )}

                        </div>

                      )}

                    </>

                  )}

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            SUMMARY
        ====================================================== */}

        {selectedUser && (

          <div className="row gutters">

            {/* TOTAL */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Total Requests
                  </small>

                  <h4>

                    {
                      leaveSummary.totalRequests
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* APPROVED */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Approved
                  </small>

                  <h4 className="text-success">

                    {
                      leaveSummary.approved
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* PENDING */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Pending
                  </small>

                  <h4 className="text-warning">

                    {
                      leaveSummary.pending
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* REJECTED */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Rejected
                  </small>

                  <h4 className="text-danger">

                    {
                      leaveSummary.rejected
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* TOTAL DAYS */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Leave Days Applied
                  </small>

                  <h4>

                    {
                      leaveSummary.totalDays
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* APPROVED DAYS */}

            <div className="col-xl-2 col-md-4 col-sm-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Approved Days
                  </small>

                  <h4 className="text-success">

                    {
                      leaveSummary.approvedDays
                    }

                  </h4>

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            LEAVE RECORDS
        ====================================================== */}

        {selectedUser && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    Leave History

                    {" - "}

                    {
                      getFacultyName(
                        selectedUser
                      )
                    }

                  </div>

                </div>


                <div className="card-body">

                  {/* ============================================
                      SEARCH / FILTER / EXPORT
                  ============================================ */}

                  <div className="row mb-3">


                    {/* SEARCH */}

                    <div className="col-xl-4 col-lg-4 col-md-6 mb-2">

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search leave records..."
                        value={
                          recordSearch
                        }
                        onChange={(
                          event
                        ) =>
                          setRecordSearch(
                            event
                              .target
                              .value
                          )
                        }
                      />

                    </div>


                    {/* STATUS */}

                    <div className="col-xl-2 col-lg-2 col-md-3 mb-2">

                      <select
                        className="form-control"
                        value={
                          statusFilter
                        }
                        onChange={(
                          event
                        ) =>
                          setStatusFilter(
                            event
                              .target
                              .value
                          )
                        }
                      >

                        <option value="">
                          All Status
                        </option>

                        {statusOptions.map(
                          (status) => (

                            <option
                              key={
                                status
                              }
                              value={
                                status
                              }
                            >

                              {
                                status
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>


                    {/* TYPE */}

                    <div className="col-xl-2 col-lg-2 col-md-3 mb-2">

                      <select
                        className="form-control"
                        value={
                          leaveTypeFilter
                        }
                        onChange={(
                          event
                        ) =>
                          setLeaveTypeFilter(
                            event
                              .target
                              .value
                          )
                        }
                      >

                        <option value="">
                          All Leave Types
                        </option>

                        {leaveTypeOptions.map(
                          (type) => (

                            <option
                              key={
                                type
                              }
                              value={
                                type
                              }
                            >

                              {
                                type
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>


                    {/* RESET */}

                    <div className="col-xl-1 col-lg-1 col-md-3 mb-2">

                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        onClick={
                          clearRecordFilters
                        }
                      >

                        Reset

                      </button>

                    </div>


                    {/* EXCEL */}

                    {canExport && (

                      <div className="col-xl-1 col-lg-1 col-md-3 mb-2">

                        <button
                          type="button"
                          className="btn btn-success w-100"
                          onClick={
                            exportExcel
                          }
                        >

                          Excel

                        </button>

                      </div>

                    )}


                    {/* PDF */}

                    {canDownload && (

                      <div className="col-xl-1 col-lg-1 col-md-3 mb-2">

                        <button
                          type="button"
                          className="btn btn-danger w-100"
                          onClick={
                            exportPDF
                          }
                        >

                          PDF

                        </button>

                      </div>

                    )}


                  </div>


                  {/* LEAVE TYPE SUMMARY */}

                  {leaveTypeSummary && (

                    <div className="alert alert-info">

                      <strong>
                        Leave Applied:
                      </strong>

                      {" "}

                      {
                        leaveTypeSummary
                      }

                    </div>

                  )}


                  {/* ============================================
                      TABLE
                  ============================================ */}

                  <div className="table-responsive">

                    <table className="table table-bordered table-striped table-hover track-leave-table">

                      <thead>

                        <tr>

                          <th>
                            #
                          </th>

                          <th>
                            Date
                          </th>

                          <th>
                            Leave Type
                          </th>

                          <th>
                            Day Type
                          </th>

                          <th>
                            Days
                          </th>

                          <th style={{
                            minWidth:
                              "220px",
                          }}>
                            Reason
                          </th>

                          <th style={{
                            minWidth:
                              "320px",
                          }}>
                            Forward Chain
                          </th>

                          <th>
                            Status
                          </th>

                          <th>
                            Applied On
                          </th>

                        </tr>

                      </thead>


                      <tbody>

                        {loadingLeave ? (

                          <tr>

                            <td
                              colSpan="9"
                              className="text-center"
                            >

                              Loading Leave Records...

                            </td>

                          </tr>

                        ) : filteredRecords.length ===
                          0 ? (

                          <tr>

                            <td
                              colSpan="9"
                              className="text-center"
                            >

                              No Leave Records Found

                            </td>

                          </tr>

                        ) : (

                          filteredRecords.map(
                            (
                              record,
                              index
                            ) => (

                              <tr
                                key={
                                  record.id
                                }
                              >

                                {/* # */}

                                <td>

                                  {
                                    index +
                                    1
                                  }

                                </td>


                                {/* DATE */}

                                <td>

                                  {
                                    getRecordDate(
                                      record
                                    )
                                  }

                                </td>


                                {/* TYPE */}

                                <td>

                                  <strong>

                                    {
                                      getLeaveType(
                                        record
                                      )
                                    }

                                  </strong>

                                </td>


                                {/* DAY */}

                                <td>

                                  {
                                    getDayType(
                                      record
                                    )
                                  }

                                </td>


                                {/* DAYS */}

                                <td>

                                  {
                                    getLeaveDays(
                                      record
                                    )
                                  }

                                </td>


                                {/* REASON */}

                                <td>

                                  {
                                    safeText(
                                      record.reason
                                    )
                                  }

                                </td>


                                {/* FORWARDING CHAIN */}

                                <td>

                                  {
                                    renderForwardingChain(
                                      record
                                    )
                                  }

                                </td>


                                {/* STATUS */}

                                <td>

                                  <span
                                    className={
                                      getStatusClass(
                                        record.status
                                      )
                                    }
                                  >

                                    {
                                      safeText(
                                        record.status
                                      )
                                    }

                                  </span>

                                </td>


                                {/* APPLIED */}

                                <td>

                                  {
                                    formatDate(
                                      record.createdAt ||
                                      record.appliedAt,
                                      true
                                    )
                                  }

                                </td>

                              </tr>

                            )
                          )

                        )}

                      </tbody>

                    </table>

                  </div>


                  {/* RESULT COUNT */}

                  {!loadingLeave && (

                    <div className="mt-2">

                      <small>

                        Showing{" "}

                        <strong>
                          {
                            filteredRecords.length
                          }
                        </strong>

                        {" "}of{" "}

                        <strong>
                          {
                            records.length
                          }
                        </strong>

                        {" "}leave record(s).

                      </small>

                    </div>

                  )}

                </div>

              </div>

            </div>

          </div>

        )}

      </div>


      <style>{`
        .track-leave-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .track-leave-page .track-leave-table {
          min-width: 1150px;
        }

        .track-leave-page .list-group {
          min-width: 0;
        }

        @media (max-width: 767px) {
          .track-leave-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .track-leave-page .card-body {
            overflow-wrap: anywhere;
          }

          .track-leave-page .form-control {
            min-width: 0;
          }

          .track-leave-page .btn {
            white-space: normal;
          }

          .track-leave-page .list-group-item {
            white-space: normal;
            overflow-wrap: anywhere;
          }
        }
      `}</style>

    </div>

  );

};


export default TrackLeave;
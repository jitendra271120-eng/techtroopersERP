import React, { useEffect, useMemo, useState } from "react";
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where
} from "firebase/firestore";

import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";

import {
  uid as authUid,
  collegeId as authCollegeId,
  departmentId as authDepartmentId,
  branchId as authBranchId,
  initAuthUser
} from "../Login/AuthUser";

export const LeaveForwardPanel = () => {
  // ============================================================
  // PAGE PERMISSIONS / ACTIVE ROLE
  // ============================================================

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit
  } = usePagePermissions();

  const normalizeActiveRole = value =>
    String(
      typeof value === "object"
        ? value?.value || value?.name || value?.label || ""
        : value || ""
    )
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "");

  const activeRoleKey = normalizeActiveRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";
  const isManagementView = canView && !isFacultyRole;

  // ============================================================
  // STATE
  // ============================================================

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const viewerUserId =
    currentUser?.id ||
    authUid ||
    "";

  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);

  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // ============================================================
  // ADMIN / MANAGEMENT FILTERS
  // ============================================================

  const [filterColleges, setFilterColleges] = useState([]);
  const [filterDepartments, setFilterDepartments] = useState([]);
  const [filterBranches, setFilterBranches] = useState([]);
  const [filterUsers, setFilterUsers] = useState([]);

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterDepartmentId, setFilterDepartmentId] = useState("");
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterFacultyId, setFilterFacultyId] = useState("");

  const [loadingFilters, setLoadingFilters] = useState(false);

  /*
    Each record has its own selected target.
    {
      leaveRequestId: facultyId
    }
  */
  const [forwardSelections, setForwardSelections] = useState({});

  /*
    Only one record can be in Edit Forward mode at a time.
  */
  const [editModeId, setEditModeId] = useState("");

  const [forwardingId, setForwardingId] = useState("");

  // ============================================================
  // INITIAL LOAD / ACTIVE ROLE SCOPE
  // ============================================================

  useEffect(() => {
    let mounted = true;

    const loadAuth = async () => {
      try {
        await initAuthUser();

        if (!mounted) return;

        if (!authUid) {
          setScopeError(
            "Unable to identify the logged-in ERP user."
          );
          setAuthReady(true);
          return;
        }

        let loggedUser = null;

        const userSnap = await getDoc(
          doc(db, "users", authUid)
        );

        if (userSnap.exists()) {
          loggedUser = {
            id: userSnap.id,
            ...userSnap.data()
          };
        } else {
          const uidSnap = await getDocs(
            query(
              collection(db, "users"),
              where("uid", "==", authUid)
            )
          );

          if (!uidSnap.empty) {
            loggedUser = {
              id: uidSnap.docs[0].id,
              ...uidSnap.docs[0].data()
            };
          }
        }

        if (!loggedUser) {
          loggedUser = {
            id: authUid,
            uid: authUid,
            name: "",
            facultyCode: "",
            collegeId: authCollegeId || "",
            departmentId: authDepartmentId || "",
            branchId: authBranchId || ""
          };
        }

        if (!mounted) return;

        setCurrentUser(loggedUser);
        setAuthReady(true);
      } catch (err) {
        console.error(
          "Forward panel authentication failed:",
          err
        );

        if (mounted) {
          setAuthReady(true);
          setScopeError(
            "Unable to initialize Leave Forward Panel: " +
              err.message
          );
        }
      }
    };

    loadAuth();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (
      permissionLoading ||
      !authReady ||
      !currentUser
    ) {
      return;
    }

    clearRoleScopedData();

    if (!canView) {
      return;
    }

    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    currentUser?.id
  ]);

  // ============================================================
  // USER HELPERS
  // ============================================================

  const normalizeRoles = user => {
    const role = String(user?.role || "")
      .trim()
      .toLowerCase();

    const roles = Array.isArray(user?.roles)
      ? user.roles.map(item =>
          String(item || "")
            .trim()
            .toLowerCase()
        )
      : [];

    return [...new Set([role, ...roles].filter(Boolean))];
  };

  const isAllowedForwardUser = user => {
    if (!user) return false;

    if (user.id === viewerUserId) {
      return false;
    }

    const roles = normalizeRoles(user);

    /*
      Same intent as your old code:
      do not allow Student or Super Admin as forwarding target.
    */
    if (
      roles.includes("student") ||
      roles.includes("superadmin") ||
      roles.includes("super_admin")
    ) {
      return false;
    }

    const status = String(
      user.status ?? "active"
    ).toLowerCase();

    if (status !== "active") {
      return false;
    }

    return true;
  };


  // ============================================================
  // VIEWER ROLE / ACCESS HELPERS
  // ============================================================

  const isPrivilegedViewer = () =>
    isManagementView;

  const isFacultyViewer = () =>
    isFacultyRole;

  const getViewerLabel = () => {
    if (isSuperAdmin) {
      return "Super Admin View";
    }

    if (isFacultyRole) {
      return "My Forwarding View";
    }

    return `${activeRole || "Staff"} View`;
  };

  const resolveOwnCollege = async profile => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string"
        ? profile.college
        : "") ||
      profile?.collegeName ||
      authCollegeId ||
      "";

    if (!collegeKey) return null;

    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(collegeKey))
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data()
        };
      }
    } catch (err) {
      console.warn(
        "Direct college lookup failed:",
        err
      );
    }

    for (const field of [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName"
    ]) {
      try {
        const snap = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", collegeKey)
          )
        );

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data()
          };
        }
      } catch (err) {
        console.warn(
          `College lookup failed for ${field}:`,
          err
        );
      }
    }

    return null;
  };

  const canAccessCollege = targetCollegeId => {
    if (isSuperAdmin) return true;

    return Boolean(
      scopedCollegeId &&
        String(targetCollegeId || "") ===
          String(scopedCollegeId)
    );
  };

  const recordIsRelatedToCurrentFaculty = record => {
    if (!record || !currentUser) return false;

    const myId = currentUser.id || authUid;
    const myCode = currentUser.facultyCode || "";

    const forwardingActors = Array.isArray(
      record.forwardingActors
    )
      ? record.forwardingActors
      : [];

    return Boolean(
      record.facultyId === myId ||
      (
        !record.facultyId &&
        myCode &&
        record.facultyCode === myCode
      ) ||
      record.forwardedTo?.facultyId === myId ||
      record.forwardedBy?.facultyId === myId ||
      forwardingActors.includes(myId) ||
      record.forwardActions?.[myId]
    );
  };

  const canAccessRecord = record => {
    if (!canView || !record) return false;

    const recordCollegeId =
      record._resolvedCollegeId ||
      record.collegeId ||
      "";

    if (
      !isSuperAdmin &&
      (
        !recordCollegeId ||
        !canAccessCollege(recordCollegeId)
      )
    ) {
      return false;
    }

    if (isFacultyRole) {
      return recordIsRelatedToCurrentFaculty(record);
    }

    return true;
  };

  const clearRoleScopedData = () => {
    setUsers([]);
    setRecords([]);
    setFilterColleges([]);
    setFilterDepartments([]);
    setFilterBranches([]);
    setFilterUsers([]);
    setFilterCollegeId("");
    setFilterDepartmentId("");
    setFilterBranchId("");
    setFilterFacultyId("");
    setForwardSelections({});
    setEditModeId("");
    setForwardingId("");
    setSearch("");
    setStatusFilter("all");
    setScopeError("");
  };

  const initializeRoleScope = async () => {
    try {
      setScopeLoading(true);
      setScopeError("");

      if (isSuperAdmin) {
        setScopedCollegeId("");

        await Promise.all([
          fetchUsers(currentUser, ""),
          fetchRecords(currentUser, ""),
          fetchFilterMasters("")
        ]);

        return;
      }

      const ownCollege =
        await resolveOwnCollege(
          currentUser
        );

      if (!ownCollege) {
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }

      setScopedCollegeId(
        ownCollege.id
      );

      await Promise.all([
        fetchUsers(
          currentUser,
          ownCollege.id
        ),
        fetchRecords(
          currentUser,
          ownCollege.id
        ),
        isManagementView
          ? fetchFilterMasters(
              ownCollege.id,
              ownCollege
            )
          : Promise.resolve()
      ]);
    } catch (err) {
      console.error(
        "Leave Forward role scope error:",
        err
      );

      setScopeError(
        err.message ||
          "Unable to prepare role-based leave access."
      );
    } finally {
      setScopeLoading(false);
    }
  };

  // ============================================================
  // FILTER MASTER DATA
  // ============================================================

  const fetchFilterMasters = async (
    allowedCollegeId = "",
    ownCollege = null
  ) => {
    try {
      setLoadingFilters(true);

      if (isSuperAdmin) {
        const [
          collegeSnap,
          departmentSnap,
          branchSnap,
          userSnap
        ] = await Promise.all([
          getDocs(
            collection(db, "colleges")
          ),
          getDocs(
            collection(db, "departments")
          ),
          getDocs(
            collection(db, "branches")
          ),
          getDocs(
            collection(db, "users")
          )
        ]);

        setFilterColleges(
          collegeSnap.docs
            .map(item => ({
              id: item.id,
              ...item.data()
            }))
            .sort((a, b) =>
              String(a.name || "").localeCompare(
                String(b.name || "")
              )
            )
        );

        setFilterDepartments(
          departmentSnap.docs
            .map(item => ({
              id: item.id,
              ...item.data()
            }))
            .sort((a, b) =>
              String(a.name || "").localeCompare(
                String(b.name || "")
              )
            )
        );

        setFilterBranches(
          branchSnap.docs
            .map(item => ({
              id: item.id,
              ...item.data()
            }))
            .sort((a, b) =>
              String(a.name || "").localeCompare(
                String(b.name || "")
              )
            )
        );

        setFilterUsers(
          userSnap.docs
            .map(item => ({
              id: item.id,
              ...item.data()
            }))
            .filter(user => {
              const roles =
                normalizeRoles(user);

              const active =
                user.status === undefined ||
                user.status === null ||
                user.status === "" ||
                String(user.status).toLowerCase() ===
                  "active";

              return (
                active &&
                roles.includes("faculty")
              );
            })
            .sort((a, b) =>
              String(a.name || "").localeCompare(
                String(b.name || "")
              )
            )
        );

        return;
      }

      if (!allowedCollegeId) {
        setFilterColleges([]);
        setFilterDepartments([]);
        setFilterBranches([]);
        setFilterUsers([]);
        return;
      }

      const [departmentSnap, userSnap] =
        await Promise.all([
          getDocs(
            query(
              collection(db, "departments"),
              where(
                "collegeId",
                "==",
                allowedCollegeId
              )
            )
          ),
          getDocs(
            query(
              collection(db, "users"),
              where(
                "collegeId",
                "==",
                allowedCollegeId
              )
            )
          )
        ]);

      const departmentList =
        departmentSnap.docs
          .map(item => ({
            id: item.id,
            ...item.data()
          }))
          .sort((a, b) =>
            String(a.name || "").localeCompare(
              String(b.name || "")
            )
          );

      const departmentIds =
        departmentList.map(
          department => department.id
        );

      const branchGroups =
        await Promise.all(
          departmentIds.map(
            async departmentId => {
              const snap = await getDocs(
                query(
                  collection(db, "branches"),
                  where(
                    "departmentId",
                    "==",
                    departmentId
                  )
                )
              );

              return snap.docs.map(item => ({
                id: item.id,
                ...item.data()
              }));
            }
          )
        );

      const userList =
        userSnap.docs
          .map(item => ({
            id: item.id,
            ...item.data()
          }))
          .filter(user => {
            const roles =
              normalizeRoles(user);

            const active =
              user.status === undefined ||
              user.status === null ||
              user.status === "" ||
              String(user.status).toLowerCase() ===
                "active";

            return (
              active &&
              roles.includes("faculty")
            );
          })
          .sort((a, b) =>
            String(a.name || "").localeCompare(
              String(b.name || "")
            )
          );

      setFilterColleges(
        ownCollege
          ? [ownCollege]
          : []
      );
      setFilterDepartments(
        departmentList
      );
      setFilterBranches(
        branchGroups
          .flat()
          .sort((a, b) =>
            String(a.name || "").localeCompare(
              String(b.name || "")
            )
          )
      );
      setFilterUsers(userList);

      setFilterCollegeId(
        allowedCollegeId
      );
    } catch (err) {
      console.error(
        "Unable to load filter masters:",
        err
      );
    } finally {
      setLoadingFilters(false);
    }
  };

  const handleFilterCollegeChange = value => {
    if (!isSuperAdmin) {
      return;
    }

    setFilterCollegeId(
      value
    );

    setFilterDepartmentId(
      ""
    );

    setFilterBranchId(
      ""
    );

    setFilterFacultyId(
      ""
    );
  };

  const handleFilterDepartmentChange = value => {
    setFilterDepartmentId(
      value
    );

    setFilterBranchId(
      ""
    );

    setFilterFacultyId(
      ""
    );
  };

  const handleFilterBranchChange = value => {
    setFilterBranchId(
      value
    );

    setFilterFacultyId(
      ""
    );
  };

  const resetAdminFilters = () => {
    setFilterCollegeId(
      isSuperAdmin
        ? ""
        : scopedCollegeId
    );

    setFilterDepartmentId(
      ""
    );

    setFilterBranchId(
      ""
    );

    setFilterFacultyId(
      ""
    );

    setStatusFilter(
      "all"
    );

    setSearch(
      ""
    );
  };

  // ============================================================
  // FETCH USERS
  //
  // We intentionally query primarily by college and then filter
  // department/branch client-side. This is safer for ERP data
  // where some users may not have branchId.
  // ============================================================

  const fetchUsers = async (
    loggedUser,
    forcedCollegeId = ""
  ) => {
    const selectedCollegeId =
      forcedCollegeId ||
      loggedUser?.collegeId ||
      authCollegeId ||
      "";

    const selectedDepartmentId =
      loggedUser?.departmentId ||
      authDepartmentId ||
      "";

    try {
      setLoadingUsers(true);

      /*
        IMPORTANT FALLBACK:

        Some older/admin user records may not contain collegeId or
        departmentId. In that case the old code returned an empty
        forwarding-user list.

        If collegeId is available:
          -> load users of that college.

        If collegeId is not available:
          -> load users and keep only valid forwarding users.
             Forwarding itself is still protected by the request
             ownership/current-recipient rules.
      */
      const snap =
        isSuperAdmin
          ? await getDocs(
              collection(db, "users")
            )
          : selectedCollegeId
            ? await getDocs(
                query(
                  collection(db, "users"),
                  where(
                    "collegeId",
                    "==",
                    selectedCollegeId
                  )
                )
              )
            : await getDocs(
                collection(db, "users")
              );

      const uniqueMap =
        new Map();

      snap.docs.forEach(userDoc => {
        const data =
          userDoc.data();

        const user = {
          id:
            userDoc.id,
          ...data
        };

        if (
          !isAllowedForwardUser(
            user
          )
        ) {
          return;
        }

        /*
          If current user's department is known, prefer the same
          department. If department is missing, do not hide users.
        */
        if (
          selectedDepartmentId &&
          user.departmentId &&
          user.departmentId !==
            selectedDepartmentId
        ) {
          return;
        }

        uniqueMap.set(
          user.id,
          user
        );
      });

      const finalUsers =
        Array.from(
          uniqueMap.values()
        ).sort((a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
        );

      setUsers(
        finalUsers
      );
    } catch (err) {
      console.error(
        "Unable to load forwarding users:",
        err
      );

      alert(
        "Unable to load forwarding users: " +
          err.message
      );
    } finally {
      setLoadingUsers(false);
    }
  };

  // ============================================================
  // FETCH RECORDS
  //
  // Why three queries?
  //
  // 1. forwardedTo.facultyId == me
  //    -> new/current inbox items.
  //
  // 2. forwardingActors array-contains me
  //    -> records I have already forwarded, so they stay visible
  //       and can show LOCKED / Edit Forward.
  //
  // 3. forwardedBy.facultyId == me
  //    -> backward compatibility for old records that do not yet
  //       contain forwardingActors.
  //
  // Results are merged by document id.
  // ============================================================

  const fetchRecords = async (
    loggedUser,
    forcedCollegeId = ""
  ) => {
    const myUid =
      loggedUser?.id ||
      authUid ||
      "";

    const selectedCollegeId =
      forcedCollegeId ||
      loggedUser?.collegeId ||
      authCollegeId ||
      "";

    const selectedDepartmentId =
      loggedUser?.departmentId ||
      authDepartmentId ||
      "";

    if (!myUid) {
      setRecords([]);
      return;
    }

    try {
      setLoadingRecords(true);

      /*
        ==========================================================
        FINAL FETCH STRATEGY
        ==========================================================

        Why the previous version could show only one record:

        - It depended on collegeId / departmentId being present on
          the leave request.
        - Older leave requests may not contain those fields.
        - Unforwarded requests may not exist in forwardingActors,
          forwardedBy or forwardedTo queries.
        - Logged-in admin/faculty records may themselves have
          incomplete scope fields.

        Therefore this panel now reads leave_requests directly and
        resolves missing scope from the applicant's user document.

        This is backward compatible with old + new leave records.
      */

      const [
        leaveSnap,
        userSnap
      ] =
        await Promise.all([
          getDocs(
            collection(
              db,
              "leave_requests"
            )
          ),

          isSuperAdmin
            ? getDocs(
                collection(
                  db,
                  "users"
                )
              )
            : selectedCollegeId
              ? getDocs(
                  query(
                    collection(
                      db,
                      "users"
                    ),
                    where(
                      "collegeId",
                      "==",
                      selectedCollegeId
                    )
                  )
                )
              : getDocs(
                  collection(
                    db,
                    "users"
                  )
                )
        ]);

      // ----------------------------------------------------------
      // Build user directory by UID and Faculty Code
      // ----------------------------------------------------------

      const usersById =
        new Map();

      const usersByCode =
        new Map();

      userSnap.docs.forEach(
        userDoc => {
          const user = {
            id:
              userDoc.id,
            ...userDoc.data()
          };

          usersById.set(
            user.id,
            user
          );

          if (
            user.facultyCode
          ) {
            usersByCode.set(
              String(
                user.facultyCode
              ),
              user
            );
          }
        }
      );

      const recordMap =
        new Map();

      leaveSnap.docs.forEach(
        recordDoc => {
          const data =
            recordDoc.data();

          /*
            Resolve applicant user.

            New records:
              facultyId should match users/{uid}

            Some old records:
              facultyId may be absent but facultyCode is available.
          */
          const applicantUser =
            usersById.get(
              data.facultyId
            ) ||
            usersByCode.get(
              String(
                data.facultyCode ||
                  ""
              )
            ) ||
            null;

          const recordCollegeId =
            data.collegeId ||
            applicantUser?.collegeId ||
            "";

          const recordDepartmentId =
            data.departmentId ||
            applicantUser?.departmentId ||
            "";

          const recordBranchId =
            data.branchId ||
            applicantUser?.branchId ||
            "";

          /*
            ======================================================
            ACTIVE-ROLE VISIBILITY
            ======================================================

            SUPER ADMIN:
              All colleges.

            OTHER MANAGEMENT ROLES:
              All records in the logged-in user's assigned college.

            FACULTY:
              Only records directly related to the logged-in faculty:
              applicant, current recipient, previous sender or actor.
          */

          const applicantMatchesMe =
            data.facultyId ===
              myUid ||
            (
              !data.facultyId &&
              Boolean(
                loggedUser?.facultyCode
              ) &&
              data.facultyCode ===
                loggedUser?.facultyCode
            );

          const forwardingActors =
            Array.isArray(
              data.forwardingActors
            )
              ? data.forwardingActors
              : [];

          const directlyRelatedToMe =
            applicantMatchesMe ||
            data.forwardedTo
              ?.facultyId ===
              myUid ||
            data.forwardedBy
              ?.facultyId ===
              myUid ||
            forwardingActors.includes(
              myUid
            ) ||
            Boolean(
              data.forwardActions?.[
                myUid
              ]
            );

          if (
            !isSuperAdmin &&
            (
              !recordCollegeId ||
              String(recordCollegeId) !==
                String(selectedCollegeId)
            )
          ) {
            return;
          }

          if (
            isFacultyRole &&
            !directlyRelatedToMe
          ) {
            return;
          }

          recordMap.set(
            recordDoc.id,
            {
              id:
                recordDoc.id,

              ...data,

              /*
                Resolved fields are used by dependent admin filters.
                They are display-only and are not written back here.
              */
              _resolvedCollegeId:
                recordCollegeId,

              _resolvedDepartmentId:
                recordDepartmentId,

              _resolvedBranchId:
                recordBranchId,

              _resolvedFacultyId:
                data.facultyId ||
                applicantUser?.id ||
                ""
            }
          );
        }
      );

      const mergedRecords =
        Array.from(
          recordMap.values()
        );

      mergedRecords.sort(
        (a, b) => {
          const aDate =
            a.date || "";

          const bDate =
            b.date || "";

          if (
            aDate !==
            bDate
          ) {
            return bDate.localeCompare(
              aDate
            );
          }

          return (
            getTimestampMillis(
              b.updatedAt ||
                b.createdAt
            ) -
            getTimestampMillis(
              a.updatedAt ||
                a.createdAt
            )
          );
        }
      );

      setRecords(
        mergedRecords
      );
    } catch (err) {
      console.error(
        "Unable to load leave records:",
        err
      );

      alert(
        "Unable to load leave records: " +
          err.message
      );
    } finally {
      setLoadingRecords(false);
    }
  };

  // ============================================================
  // REFRESH
  // ============================================================

  const handleRefresh = async () => {
    if (!currentUser || !canView) return;

    const allowedCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId;

    await Promise.all([
      fetchUsers(
        currentUser,
        allowedCollegeId
      ),
      fetchRecords(
        currentUser,
        allowedCollegeId
      )
    ]);
  };

  // ============================================================
  // TIME HELPERS
  // ============================================================

  const getTimestampMillis = value => {
    if (!value) return 0;

    if (
      typeof value?.toMillis === "function"
    ) {
      return value.toMillis();
    }

    if (
      typeof value?.toDate === "function"
    ) {
      return value.toDate().getTime();
    }

    if (typeof value === "number") {
      return value;
    }

    if (typeof value === "string") {
      const valueTime = new Date(value).getTime();

      return Number.isNaN(valueTime)
        ? 0
        : valueTime;
    }

    return 0;
  };

  const formatDateTime = timestamp => {
    if (!timestamp) return "-";

    let date = null;

    if (
      typeof timestamp?.toDate === "function"
    ) {
      date = timestamp.toDate();
    } else if (
      typeof timestamp === "string" ||
      typeof timestamp === "number"
    ) {
      date = new Date(timestamp);
    }

    if (
      !date ||
      Number.isNaN(date.getTime())
    ) {
      return "-";
    }

    return date.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  // ============================================================
  // FORWARDING HELPERS
  //
  // ROUTE RULE:
  //
  // The FIRST forwarding step always starts from the FACULTY
  // who applied for leave.
  //
  // Example:
  //   Utkarsh Tripathi (ASK005) -> Pradeep Bhandari (ASK001)
  //
  // If Pradeep later forwards it:
  //   Pradeep Bhandari (ASK001) -> Next Person
  //
  // We do NOT use the currently logged-in admin/user as the first
  // sender just because that user opened the page.
  //
  // This also repairs old records where the first chain step was
  // accidentally saved with the admin/operator name.
  // ============================================================

  const getPersonIdentity = person => {
    if (!person) {
      return {
        id: "",
        name: "",
        code: ""
      };
    }

    if (typeof person === "object") {
      return {
        id: String(
          person.facultyId ??
            person.id ??
            person.uid ??
            ""
        ).trim(),

        name: String(
          person.facultyName ??
            person.name ??
            ""
        ).trim(),

        code: String(
          person.facultyCode ??
            person.code ??
            ""
        ).trim()
      };
    }

    const value = String(person).trim();

    const foundUser =
      users.find(
        user =>
          user.id === value ||
          user.facultyCode === value
      ) ||
      (
        currentUser &&
        (
          currentUser.id === value ||
          currentUser.facultyCode === value
        )
          ? currentUser
          : null
      );

    if (foundUser) {
      return {
        id: foundUser.id || "",
        name: foundUser.name || "",
        code: foundUser.facultyCode || ""
      };
    }

    return {
      id: "",
      name: "",
      code: value
    };
  };

  const samePerson = (a, b) => {
    const first = getPersonIdentity(a);
    const second = getPersonIdentity(b);

    if (first.id && second.id) {
      return first.id === second.id;
    }

    if (first.code && second.code) {
      return first.code === second.code;
    }

    if (first.name && second.name) {
      return (
        first.name.toLowerCase() ===
        second.name.toLowerCase()
      );
    }

    return false;
  };

  const getApplicantIdentity = record => ({
    facultyId:
      record?.facultyId || "",

    facultyName:
      record?.facultyName || "",

    facultyCode:
      record?.facultyCode || ""
  });

  const isStepFromCurrentUser = step => {
    if (!step || !currentUser) {
      return false;
    }

    return samePerson(
      step.from,
      {
        facultyId:
          currentUser.id || authUid,

        facultyCode:
          currentUser.facultyCode || "",

        facultyName:
          currentUser.name || ""
      }
    );
  };

  /*
    Builds the CURRENT routing chain.

    Important corrections:
    1. First route sender = leave applicant.
    2. Every next route sender = previous route destination.
    3. Consecutive repeated forwards by the same route sender are
       treated as EDITS, not extra hops.

    This fixes old data like:
       Jitendra -> ASK002
       Jitendra -> ASK001

    when the actual leave applicant was Utkarsh.

    Display becomes:
       Utkarsh Tripathi (ASK005) -> Pradeep Bhandari (ASK001) [EDIT]
  */
  const getDisplayForwardingChain = record => {
    const rawChain = Array.isArray(
      record?.forwardingChain
    )
      ? record.forwardingChain
      : [];

    if (!rawChain.length) {
      return [];
    }

    // First normalize duplicate/edit steps by raw sender.
    const compact = [];

    rawChain.forEach(step => {
      if (!step) return;

      const cleanStep = {
        ...step,

        action:
          step.action ||
          "FORWARDED",

        __editCount:
          Number(
            step.__editCount ||
            step.editCount ||
            0
          )
      };

      const previous =
        compact[
          compact.length - 1
        ];

      if (
        previous &&
        samePerson(
          previous.from,
          cleanStep.from
        )
      ) {
        compact[
          compact.length - 1
        ] = {
          ...cleanStep,

          action:
            "FORWARD_EDITED",

          __editCount:
            Number(
              previous.__editCount || 0
            ) + 1,

          previousTo:
            previous.to
        };

        return;
      }

      compact.push(cleanStep);
    });

    /*
      Now rebuild route continuity.

      First sender:
        applicant

      Later sender:
        previous target
    */
    const applicant =
      getApplicantIdentity(
        record
      );

    return compact.map(
      (step, index) => {
        const routeFrom =
          index === 0
            ? applicant
            : compact[index - 1].to;

        return {
          ...step,
          from: routeFrom
        };
      }
    );
  };

  const getLatestMyChainStep = record => {
    const chain =
      getDisplayForwardingChain(
        record
      );

    for (
      let i = chain.length - 1;
      i >= 0;
      i--
    ) {
      if (
        isStepFromCurrentUser(
          chain[i]
        )
      ) {
        return chain[i];
      }
    }

    return null;
  };

  // ============================================================
  // CURRENT USER'S FORWARD ACTION
  //
  // Priority:
  // 1. Current normalized chain step for this user
  // 2. Stored forwardActions[uid]
  // 3. Legacy forwardedBy / forwardedTo
  //
  // This prevents "My Forward Action" and "Forwarding Chain"
  // from showing different destination faculty.
  // ============================================================

  const getMyForwardAction = record => {
    if (!record || !viewerUserId) {
      return null;
    }

    /*
      The visible route is the source of truth.

      If the current user is not actually a sender in that route,
      we do NOT show some stale legacy forwardActions entry as
      "My Forward Action".
    */
    const latestMyStep =
      getLatestMyChainStep(
        record
      );

    if (!latestMyStep) {
      return null;
    }

    const target =
      getPersonIdentity(
        latestMyStep.to
      );

    const stored =
      record.forwardActions?.[
        viewerUserId
      ] || {};

    return {
      ...stored,

      locked: true,

      toFacultyId:
        target.id ||
        stored.toFacultyId ||
        "",

      toFacultyName:
        target.name ||
        stored.toFacultyName ||
        "",

      toFacultyCode:
        target.code ||
        stored.toFacultyCode ||
        "",

      editCount:
        Math.max(
          Number(
            stored.editCount || 0
          ),
          Number(
            latestMyStep.__editCount ||
              0
          )
        ),

      lastAction:
        latestMyStep.action ===
        "FORWARD_EDITED"
          ? "edited"
          : "forwarded"
    };
  };

  // ============================================================
  // FINAL STATUS
  // ============================================================

  const isFinalStatus = record => {
    const status = String(
      record?.status || ""
    ).toLowerCase();

    return [
      "approved",
      "rejected",
      "cancelled",
      "canceled",
      "closed"
    ].includes(status);
  };

  // ============================================================
  // CAN EDIT MY FORWARD?
  //
  // Editing is allowed only while the person I forwarded to
  // is STILL the current forwardedTo person.
  //
  // If they already forwarded it onward, my edit becomes locked
  // permanently to avoid breaking the chain.
  // ============================================================

  const canEditMyForward = record => {
    if (
      !canEdit ||
      !canAccessRecord(record)
    ) {
      return false;
    }

    const myAction =
      getMyForwardAction(record);

    if (!myAction) return false;

    if (isFinalStatus(record)) {
      return false;
    }

    return (
      record.forwardedTo?.facultyId ===
      myAction.toFacultyId
    );
  };

  // ============================================================
  // START EDIT
  // ============================================================

  const handleStartEdit = record => {
    if (
      !canEdit ||
      !canAccessRecord(record)
    ) {
      alert(
        "You do not have Edit permission for this leave request."
      );
      return;
    }

    const myAction =
      getMyForwardAction(record);

    if (!myAction) {
      alert("Forward action not found.");
      return;
    }

    if (!canEditMyForward(record)) {
      alert(
        "This forwarding cannot be edited because the request has already moved to the next person or reached a final status."
      );
      return;
    }

    setEditModeId(record.id);

    setForwardSelections(prev => ({
      ...prev,

      [record.id]:
        myAction.toFacultyId || ""
    }));
  };

  // ============================================================
  // CANCEL EDIT
  // ============================================================

  const handleCancelEdit = record => {
    setEditModeId("");

    setForwardSelections(prev => ({
      ...prev,
      [record.id]: ""
    }));
  };

  // ============================================================
  // FORWARD / EDIT FORWARD
  //
  // First forward:
  //   Select Person -> Forward -> LOCKED
  //
  // Change:
  //   Edit Forward -> Select Person -> Save Change -> LOCKED
  //
  // Uses Firestore transaction so stale tabs cannot bypass lock.
  // ============================================================

  const handleForward = async (
    record,
    mode = "forward"
  ) => {
    const isEdit =
      mode === "edit";

    if (
      !canAccessRecord(record)
    ) {
      alert(
        "You cannot access this leave request."
      );
      return;
    }

    if (
      (!isEdit && !canAdd) ||
      (isEdit && !canEdit)
    ) {
      alert(
        isEdit
          ? "You do not have Edit permission to change forwarding."
          : "You do not have Add permission to forward this request."
      );
      return;
    }

    const targetFacultyId =
      forwardSelections[
        record.id
      ] || "";

    if (!targetFacultyId) {
      alert(
        "Please select a person to forward the leave request."
      );
      return;
    }

    const toUser = users.find(
      user =>
        user.id ===
        targetFacultyId
    );

    if (!toUser) {
      alert(
        "Selected user is not available."
      );
      return;
    }

    if (
      !isSuperAdmin &&
      (
        !toUser.collegeId ||
        !canAccessCollege(
          toUser.collegeId
        )
      )
    ) {
      alert(
        "You cannot forward a leave request outside your assigned college."
      );
      return;
    }

    if (
      targetFacultyId === viewerUserId
    ) {
      alert(
        "You cannot forward the request to yourself."
      );
      return;
    }

    if (
      targetFacultyId ===
      record.facultyId
    ) {
      alert(
        "The request cannot be forwarded back to the faculty who applied for leave."
      );
      return;
    }

    const actionWord =
      isEdit
        ? "change forwarding to"
        : "forward this request to";

    if (
      !window.confirm(
        `Are you sure you want to ${actionWord} ${toUser.name || "the selected person"}?`
      )
    ) {
      return;
    }

    try {
      setForwardingId(
        record.id
      );

      const recordRef = doc(
        db,
        "leave_requests",
        record.id
      );

      await runTransaction(
        db,
        async transaction => {
          const snap =
            await transaction.get(
              recordRef
            );

          if (!snap.exists()) {
            throw new Error(
              "Leave request no longer exists."
            );
          }

          const latest = {
            id: snap.id,
            ...snap.data()
          };

          const latestCollegeId =
            latest.collegeId ||
            record._resolvedCollegeId ||
            "";

          if (
            !isSuperAdmin &&
            (
              !latestCollegeId ||
              !canAccessCollege(
                latestCollegeId
              )
            )
          ) {
            throw new Error(
              "This leave request is outside your college scope."
            );
          }

          if (isFinalStatus(latest)) {
            throw new Error(
              "This leave request already has a final status and cannot be forwarded."
            );
          }

          const currentActions = {
            ...(latest.forwardActions ||
              {})
          };

          const routeAction =
            getMyForwardAction(
              latest
            );

          const myExistingAction =
            routeAction ||
            currentActions[
              viewerUserId
            ] ||
            null;

          // --------------------------------------------
          // FIRST FORWARD
          // --------------------------------------------

          if (!isEdit) {
            /*
              The record must currently be assigned to me.
            */
            if (
              latest.forwardedTo
                ?.facultyId !==
              viewerUserId
            ) {
              throw new Error(
                "This leave request is no longer assigned to you."
              );
            }

            /*
              Only ONE forward is allowed before Edit mode.
            */
            if (
              myExistingAction
                ?.locked === true
            ) {
              throw new Error(
                "You have already forwarded this request. Use Edit Forward if you want to change the person."
              );
            }
          }

          // --------------------------------------------
          // EDIT FORWARD
          // --------------------------------------------

          if (isEdit) {
            if (
              !myExistingAction ||
              myExistingAction
                .locked !== true
            ) {
              throw new Error(
                "No locked forward action exists to edit."
              );
            }

            /*
              If the person I forwarded to already sent it onwards,
              current forwardedTo is no longer my old target.
              Editing is then blocked.
            */
            if (
              latest.forwardedTo
                ?.facultyId !==
              myExistingAction
                .toFacultyId
            ) {
              throw new Error(
                "This request has already moved to the next person. Your previous forwarding can no longer be edited."
              );
            }
          }

          const fromUser = {
            facultyId:
              currentUser?.id ||
              authUid,

            facultyName:
              currentUser?.name ||
              "",

            facultyCode:
              currentUser
                ?.facultyCode ||
              "",

            role:
              currentUser?.role ||
              ""
          };

          const targetUser = {
            facultyId:
              toUser.id,

            facultyName:
              toUser.name || "",

            facultyCode:
              toUser.facultyCode || "",

            role:
              toUser.role || ""
          };

          const previousChain =
            Array.isArray(
              latest.forwardingChain
            )
              ? [
                  ...latest.forwardingChain
                ]
              : [];

          const nowMs =
            Date.now();

          const oldEditCount =
            Number(
              myExistingAction
                ?.editCount ||
                0
            );

          const newStep = {
            action:
              isEdit
                ? "FORWARD_EDITED"
                : "FORWARDED",

            from:
              fromUser,

            to:
              targetUser,

            at:
              nowMs,

            editCount:
              isEdit
                ? oldEditCount + 1
                : oldEditCount
          };

          /*
            ROUTE FIX:

            First Forward:
              append one new route step.

            Edit Forward:
              replace THIS user's current terminal route step instead
              of appending a second "FORWARD" step.

            Example before:
              Jitendra -> ASK002
              Jitendra -> ASK001

            Example after:
              Jitendra -> ASK001 [EDIT]

            Full old/new target history is separately preserved in
            forwardEditHistory.
          */
          let nextForwardingChain = [
            ...previousChain
          ];

          let previousTarget = null;

          if (isEdit) {
            previousTarget = {
              facultyId:
                myExistingAction
                  ?.toFacultyId ||
                "",

              facultyName:
                myExistingAction
                  ?.toFacultyName ||
                "",

              facultyCode:
                myExistingAction
                  ?.toFacultyCode ||
                ""
            };

            let replaceIndex = -1;

            const applicantIdentity =
              getApplicantIdentity(
                latest
              );

            const currentUserIdentity = {
              facultyId:
                currentUser?.id ||
                authUid,

              facultyName:
                currentUser?.name ||
                "",

              facultyCode:
                currentUser
                  ?.facultyCode ||
                ""
            };

            /*
              If the leave applicant is editing the FIRST forward,
              the first raw legacy step may wrongly contain an admin
              name. The route owner is still the applicant.
            */
            if (
              nextForwardingChain.length >
                0 &&
              samePerson(
                applicantIdentity,
                currentUserIdentity
              )
            ) {
              replaceIndex = 0;
            } else {
              for (
                let i =
                  nextForwardingChain
                    .length - 1;
                i >= 0;
                i--
              ) {
                const displayChain =
                  getDisplayForwardingChain(
                    {
                      ...latest,
                      forwardingChain:
                        nextForwardingChain
                    }
                  );

                const displayStep =
                  displayChain[i];

                if (
                  displayStep &&
                  samePerson(
                    displayStep.from,
                    currentUserIdentity
                  )
                ) {
                  replaceIndex = i;
                  break;
                }
              }
            }

            if (
              replaceIndex >= 0
            ) {
              nextForwardingChain[
                replaceIndex
              ] = newStep;

              /*
                Remove immediately preceding duplicate legacy steps
                from the same sender. This repairs old data like:
                  Me -> A
                  Me -> B
              */
              for (
                let i =
                  replaceIndex - 1;
                i >= 0;
                i--
              ) {
                if (
                  isStepFromCurrentUser(
                    nextForwardingChain[
                      i
                    ]
                  )
                ) {
                  nextForwardingChain.splice(
                    i,
                    1
                  );

                  replaceIndex--;
                } else {
                  break;
                }
              }
            } else {
              nextForwardingChain.push(
                newStep
              );
            }
          } else {
            nextForwardingChain.push(
              newStep
            );
          }

          currentActions[
            viewerUserId
          ] = {
            locked: true,

            fromFacultyId:
              fromUser.facultyId,

            fromFacultyName:
              fromUser.facultyName,

            fromFacultyCode:
              fromUser.facultyCode,

            toFacultyId:
              targetUser.facultyId,

            toFacultyName:
              targetUser.facultyName,

            toFacultyCode:
              targetUser.facultyCode,

            editCount:
              isEdit
                ? oldEditCount + 1
                : oldEditCount,

            lastAction:
              isEdit
                ? "edited"
                : "forwarded",

            updatedAtMs:
              nowMs
          };

          transaction.update(
            recordRef,
            {
              forwardedTo:
                targetUser,

              forwardedBy:
                fromUser,

              forwardActions:
                currentActions,

              /*
                Once I forward, I become a forwarding actor.
                That keeps the record in my panel after
                forwardedTo changes to someone else.
              */
              forwardingActors:
                arrayUnion(
                  viewerUserId
                ),

              forwardingChain:
                nextForwardingChain,

              ...(isEdit
                ? {
                    forwardEditHistory: [
                      ...(
                        Array.isArray(
                          latest.forwardEditHistory
                        )
                          ? latest.forwardEditHistory
                          : []
                      ),
                      {
                        editedBy:
                          fromUser,

                        previousTo:
                          previousTarget,

                        newTo:
                          targetUser,

                        at:
                          nowMs
                      }
                    ]
                  }
                : {}),

              status:
                "forwarded",

              lastForwardAction:
                isEdit
                  ? "edited"
                  : "forwarded",

              lastForwardedAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()
            }
          );
        }
      );

      setEditModeId("");

      setForwardSelections(
        prev => ({
          ...prev,
          [record.id]: ""
        })
      );

      alert(
        isEdit
          ? "Forwarding updated successfully and locked again."
          : "Leave forwarded successfully. Forwarding is now locked."
      );

      await fetchRecords(
        currentUser
      );
    } catch (err) {
      alert(
        "Unable to forward leave: " +
          err.message
      );
    } finally {
      setForwardingId("");
    }
  };

  // ============================================================
  // USER DISPLAY
  // ============================================================

  const getUserLabel = value => {
    if (!value) return "-";

    /*
      New nested object format.
    */
    if (
      typeof value === "object"
    ) {
      const name =
        value.facultyName ||
        value.name ||
        "";

      const code =
        value.facultyCode ||
        "";

      if (name && code) {
        return `${name} (${code})`;
      }

      return (
        name ||
        code ||
        value.facultyId ||
        "-"
      );
    }

    /*
      Old string code/uid format.
    */
    const stringValue =
      String(value);

    const foundUser =
      users.find(
        user =>
          user.id ===
            stringValue ||
          user.facultyCode ===
            stringValue
      );

    if (foundUser) {
      return `${foundUser.name || ""}${
        foundUser.facultyCode
          ? ` (${foundUser.facultyCode})`
          : ""
      }`;
    }

    if (
      currentUser?.id ===
        stringValue ||
      currentUser?.facultyCode ===
        stringValue
    ) {
      return `${
        currentUser.name || ""
      }${
        currentUser.facultyCode
          ? ` (${currentUser.facultyCode})`
          : ""
      }`;
    }

    return stringValue;
  };

  // ============================================================
  // CHAIN DISPLAY
  //
  // Supports BOTH:
  //
  // OLD:
  // {
  //   from: "ASK006",
  //   to: "ASK010"
  // }
  //
  // NEW:
  // {
  //   from: {facultyName, facultyCode...},
  //   to: {facultyName, facultyCode...}
  // }
  // ============================================================

  const getChainFrom = step => {
    if (!step) return "-";

    return getUserLabel(
      step.from
    );
  };

  const getChainTo = step => {
    if (!step) return "-";

    return getUserLabel(
      step.to
    );
  };

  // ============================================================
  // STATUS BADGE
  // ============================================================

  const getStatusBadgeClass = status => {
    const value = String(
      status || "pending"
    ).toLowerCase();

    if (
      value === "approved"
    ) {
      return "badge bg-success";
    }

    if (
      value === "rejected"
    ) {
      return "badge bg-danger";
    }

    if (
      value === "forwarded"
    ) {
      return "badge bg-info text-dark";
    }

    if (
      value === "cancelled" ||
      value === "canceled" ||
      value === "closed"
    ) {
      return "badge bg-secondary";
    }

    return "badge bg-warning text-dark";
  };


  // ============================================================
  // DEPENDENT FILTER OPTIONS
  // ============================================================

  const availableFilterDepartments =
    useMemo(() => {
      if (
        !filterCollegeId
      ) {
        return [];
      }

      return filterDepartments.filter(
        department =>
          department.collegeId ===
          filterCollegeId
      );
    }, [
      filterDepartments,
      filterCollegeId
    ]);

  const availableFilterBranches =
    useMemo(() => {
      if (
        !filterDepartmentId
      ) {
        return [];
      }

      return filterBranches.filter(
        branch =>
          branch.departmentId ===
          filterDepartmentId
      );
    }, [
      filterBranches,
      filterDepartmentId
    ]);

  const availableFilterFaculty =
    useMemo(() => {
      if (
        !filterDepartmentId
      ) {
        return [];
      }

      return filterUsers.filter(
        user => {
          if (
            filterCollegeId &&
            user.collegeId &&
            user.collegeId !==
              filterCollegeId
          ) {
            return false;
          }

          if (
            filterDepartmentId &&
            user.departmentId &&
            user.departmentId !==
              filterDepartmentId
          ) {
            return false;
          }

          if (
            filterBranchId &&
            user.branchId &&
            user.branchId !==
              filterBranchId
          ) {
            return false;
          }

          return true;
        }
      );
    }, [
      filterUsers,
      filterCollegeId,
      filterDepartmentId,
      filterBranchId
    ]);

  // ============================================================
  // FILTERED RECORDS
  // ============================================================

  const filteredRecords =
    useMemo(() => {
      const text =
        search
          .trim()
          .toLowerCase();

      const privileged =
        isPrivilegedViewer(
          currentUser
        );

      return records.filter(
        record => {
          const status =
            String(
              record.status ||
                "pending"
            ).toLowerCase();

          if (
            statusFilter !==
              "all" &&
            status !==
              statusFilter
          ) {
            return false;
          }

          /*
            Administrative dependency filters.
            Faculty users never need these because records already
            contain only their own leave applications.
          */
          if (privileged) {
            if (
              filterCollegeId &&
              record._resolvedCollegeId !==
                filterCollegeId
            ) {
              return false;
            }

            if (
              filterDepartmentId &&
              record._resolvedDepartmentId !==
                filterDepartmentId
            ) {
              return false;
            }

            if (
              filterBranchId &&
              record._resolvedBranchId !==
                filterBranchId
            ) {
              return false;
            }

            if (
              filterFacultyId &&
              record._resolvedFacultyId !==
                filterFacultyId
            ) {
              return false;
            }
          }

          if (!text) {
            return true;
          }

          const myAction =
            getMyForwardAction(
              record
            );

          return [
            record.facultyName,
            record.facultyCode,
            record.date,
            record.leaveType,
            record.dayType,
            record.reason,
            record.status,
            record.forwardedTo
              ?.facultyName,
            record.forwardedTo
              ?.facultyCode,
            myAction
              ?.toFacultyName,
            myAction
              ?.toFacultyCode
          ]
            .join(" ")
            .toLowerCase()
            .includes(text);
        }
      );
    }, [
      records,
      search,
      statusFilter,
      currentUser,
      filterCollegeId,
      filterDepartmentId,
      filterBranchId,
      filterFacultyId
    ]);

  // ============================================================
  // SUMMARY
  // ============================================================

  const summary =
    useMemo(() => {
      const baseRecords =
        filteredRecords;

      const assignedToMe =
        baseRecords.filter(
          record =>
            record.forwardedTo
              ?.facultyId ===
            (currentUser?.id || authUid)
        ).length;

      const forwardedByMe =
        baseRecords.filter(
          record =>
            Boolean(
              getMyForwardAction(
                record
              )
            )
        ).length;

      const editable =
        baseRecords.filter(
          record =>
            canEditMyForward(
              record
            )
        ).length;

      const final =
        baseRecords.filter(
          record =>
            isFinalStatus(
              record
            )
        ).length;

      const unforwarded =
        baseRecords.filter(
          record =>
            !record.forwardedTo
              ?.facultyId &&
            !isFinalStatus(
              record
            )
        ).length;

      return {
        total:
          baseRecords.length,
        unforwarded,
        assignedToMe,
        forwardedByMe,
        editable,
        final
      };
    }, [
      filteredRecords
    ]);

  // ============================================================
  // ACCESS STATE
  // ============================================================

  if (
    permissionLoading ||
    scopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading Leave Forward Panel...
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Faculty
            </li>
            <li className="breadcrumb-item">
              Leave
            </li>
            <li className="breadcrumb-item active">
              Forward Panel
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
                <strong>{activeRole || "-"}</strong>
              </small>

              <small className="d-block">
                Page:{" "}
                <strong>{pagePath || "-"}</strong>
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

  // ============================================================
  // UI
  // ============================================================

  return (
    <div className="container-fluid leave-forward-page">
      <style>{`
        .leave-forward-page .leave-forward-toolbar {
          gap: .5rem;
        }

        .leave-forward-page .leave-forward-table {
          min-width: 1500px;
        }

        .leave-forward-page .leave-forward-action-buttons {
          gap: .35rem;
        }

        @media (max-width: 767px) {
          .leave-forward-page .leave-forward-toolbar {
            width: 100%;
          }

          .leave-forward-page .leave-forward-toolbar .form-control {
            width: 100% !important;
            margin-right: 0 !important;
          }

          .leave-forward-page .leave-forward-toolbar .btn {
            width: 100%;
          }

          .leave-forward-page .leave-forward-action-buttons {
            flex-direction: column;
          }

          .leave-forward-page .leave-forward-action-buttons .btn {
            width: 100%;
          }

          .leave-forward-page .card-header .d-flex {
            align-items: stretch !important;
          }
        }
      `}</style>

      {/* PAGE HEADER */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Faculty
          </li>

          <li className="breadcrumb-item">
            Leave
          </li>

          <li className="breadcrumb-item active">
            Forward Panel
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">

          {scopeError && (
            <div className="col-12">
              <div className="alert alert-danger">
                {scopeError}
              </div>
            </div>
          )}

          {/* ===================================================
              PAGE INFO
          =================================================== */}

          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">

              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap leave-forward-toolbar">

                  <div>
                    <div className="card-title">
                      <u>
                        {isSuperAdmin
                          ? "Leave Forward Administration"
                          : isFacultyRole
                            ? "My Leave Forward Panel"
                            : `${activeRole || "Staff"} Leave Forward Panel`}
                      </u>
                    </div>

                    <small className="text-muted">
                      {isSuperAdmin
                        ? "Super Admin can view all colleges. Use College → Department → Branch → Faculty filters to narrow the list."
                        : isFacultyRole
                          ? "Faculty view: only leave requests related to your login are shown. Forwarding actions follow Add/Edit permissions."
                          : `College is locked to your ERP profile. ${activeRole || "Staff"} can view records only inside the assigned college.`}
                    </small>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleRefresh}
                    disabled={
                      loadingRecords ||
                      loadingUsers
                    }
                  >
                    {loadingRecords ||
                    loadingUsers
                      ? "Refreshing..."
                      : "Refresh"}
                  </button>
                </div>
              </div>

              <div className="card-body">

                {!authReady ? (
                  <div className="alert alert-warning mb-0">
                    Loading logged-in user...
                  </div>
                ) : !currentUser ? (
                  <div className="alert alert-danger mb-0">
                    Logged-in user information could not be loaded.
                  </div>
                ) : (
                  <div className="row">

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-2">
                      <div className="alert alert-primary mb-0">
                        <b>
                          Logged In
                        </b>
                        <br />
                        {currentUser.name ||
                          "-"}
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-2">
                      <div className="alert alert-secondary mb-0">
                        <b>
                          Faculty Code
                        </b>
                        <br />
                        {currentUser.facultyCode ||
                          "-"}
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-2">
                      <div className="alert alert-info mb-0">
                        <b>
                          View Mode
                        </b>
                        <br />
                        {getViewerLabel()}
                      </div>
                    </div>

                    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-2">
                      <div className="alert alert-success mb-0">
                        <b>
                          Available Forward Users
                        </b>
                        <br />
                        {users.length}
                      </div>
                    </div>

                  </div>
                )}
              </div>
            </div>
          </div>


          {/* ===================================================
              ADMINISTRATIVE DEPENDENT FILTERS
          =================================================== */}

          {authReady &&
            currentUser &&
            isManagementView && (
              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
                <div className="card mb-3">

                  <div className="card-header">
                    <div className="d-flex justify-content-between align-items-center flex-wrap leave-forward-toolbar">

                      <div>
                        <div className="card-title">
                          <u>
                            Leave Filters
                          </u>
                        </div>

                        <small className="text-muted">
                          All records are shown by default. Filters are dependent: College → Department → Branch → Faculty.
                        </small>
                      </div>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={
                          resetAdminFilters
                        }
                      >
                        Reset Filters
                      </button>

                    </div>
                  </div>

                  <div className="card-body">
                    <div className="row">

                      <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                        <label>
                          College
                        </label>

                        {isSuperAdmin ? (
                          <select
                            className="form-control"
                            value={
                              filterCollegeId
                            }
                            onChange={e =>
                              handleFilterCollegeChange(
                                e.target.value
                              )
                            }
                          >
                            <option value="">
                              All Colleges
                            </option>

                            {filterColleges.map(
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
                                    college.name
                                  }
                                </option>
                              )
                            )}
                          </select>
                        ) : (
                          <input
                            className="form-control"
                            value={
                              filterColleges.find(
                                college =>
                                  college.id ===
                                  scopedCollegeId
                              )?.name ||
                              currentUser?.collegeName ||
                              "-"
                            }
                            readOnly
                          />
                        )}
                      </div>

                      <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                        <label>
                          Department
                        </label>

                        <select
                          className="form-control"
                          value={
                            filterDepartmentId
                          }
                          disabled={
                            !filterCollegeId
                          }
                          onChange={e =>
                            handleFilterDepartmentChange(
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            All Departments
                          </option>

                          {availableFilterDepartments.map(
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
                                  department.name
                                }
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                        <label>
                          Branch
                        </label>

                        <select
                          className="form-control"
                          value={
                            filterBranchId
                          }
                          disabled={
                            !filterDepartmentId
                          }
                          onChange={e =>
                            handleFilterBranchChange(
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            All Branches
                          </option>

                          {availableFilterBranches.map(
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
                                  branch.name
                                }
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">
                        <label>
                          Faculty
                        </label>

                        <select
                          className="form-control"
                          value={
                            filterFacultyId
                          }
                          disabled={
                            !filterDepartmentId
                          }
                          onChange={e =>
                            setFilterFacultyId(
                              e.target.value
                            )
                          }
                        >
                          <option value="">
                            All Faculty
                          </option>

                          {availableFilterFaculty.map(
                            faculty => (
                              <option
                                key={
                                  faculty.id
                                }
                                value={
                                  faculty.id
                                }
                              >
                                {faculty.name ||
                                  "Unknown"}

                                {faculty.facultyCode
                                  ? ` (${faculty.facultyCode})`
                                  : ""}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                    </div>

                    {loadingFilters && (
                      <div className="alert alert-warning mb-0">
                        Loading filter masters...
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

          {/* ===================================================
              SUMMARY
          =================================================== */}

          {authReady && currentUser && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="row">

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-primary mb-0">
                    <b>
                      Total Visible
                    </b>
                    <br />
                    {summary.total}
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-secondary mb-0">
                    <b>
                      New / Unforwarded
                    </b>
                    <br />
                    {summary.unforwarded}
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-warning mb-0">
                    <b>
                      Assigned To Me
                    </b>
                    <br />
                    {summary.assignedToMe}
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-info mb-0">
                    <b>
                      Forwarded By Me
                    </b>
                    <br />
                    {summary.forwardedByMe}
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-success mb-0">
                    <b>
                      Editable Forward
                    </b>
                    <br />
                    {summary.editable}
                  </div>
                </div>

                <div className="col-xl col-lg-4 col-md-4 col-sm-6 mb-3">
                  <div className="alert alert-secondary mb-0">
                    <b>
                      Final / Closed
                    </b>
                    <br />
                    {summary.final}
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* ===================================================
              FORWARD RECORDS
          =================================================== */}

          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">

              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">

                  <div className="card-title mb-2">
                    <u>
                      Leave Requests
                    </u>
                  </div>

                  <div className="d-flex flex-wrap leave-forward-action-buttons">

                    <input
                      type="text"
                      className="form-control me-2 mb-2"
                      placeholder="Search faculty / leave / date..."
                      value={search}
                      onChange={e =>
                        setSearch(
                          e.target.value
                        )
                      }
                    />

                    <select
                      className="form-control mb-2"
                      value={
                        statusFilter
                      }
                      onChange={e =>
                        setStatusFilter(
                          e.target.value
                        )
                      }
                    >
                      <option value="all">
                        All Status
                      </option>

                      <option value="pending">
                        Pending
                      </option>

                      <option value="forwarded">
                        Forwarded
                      </option>

                      <option value="approved">
                        Approved
                      </option>

                      <option value="rejected">
                        Rejected
                      </option>

                      <option value="cancelled">
                        Cancelled
                      </option>

                      <option value="closed">
                        Closed
                      </option>
                    </select>

                  </div>
                </div>
              </div>

              <div className="card-body">

                {!authReady ? (
                  <div className="alert alert-warning">
                    Initializing...
                  </div>
                ) : loadingRecords ? (
                  <div className="alert alert-warning">
                    Loading leave requests...
                  </div>
                ) : filteredRecords.length ===
                  0 ? (
                  <div className="alert alert-secondary mb-0">
                    No leave forward records found.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-striped leave-forward-table">

                      <thead>
                        <tr>
                          <th>
                            #
                          </th>

                          <th>
                            Faculty
                          </th>

                          <th>
                            Leave Date
                          </th>

                          <th>
                            Leave
                          </th>

                          <th>
                            Day
                          </th>

                          <th>
                            Reason
                          </th>

                          <th>
                            Current Forwarded To
                          </th>

                          <th style={{
                            minWidth: "290px"
                          }}>
                            My Forward Action
                          </th>

                          <th>
                            Forwarding Chain
                          </th>

                          <th>
                            Status
                          </th>

                          <th>
                            Posted On
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredRecords.map(
                          (
                            record,
                            index
                          ) => {
                            const myAction =
                              getMyForwardAction(
                                record
                              );

                            const isAssignedToMe =
                              record.forwardedTo
                                ?.facultyId ===
                              viewerUserId;

                            const isEditing =
                              editModeId ===
                              record.id;

                            const canEditForward =
                              canEditMyForward(
                                record
                              );

                            const finalStatus =
                              isFinalStatus(
                                record
                              );

                            const isApplicant =
                              record.facultyId ===
                                viewerUserId ||
                              (
                                !record.facultyId &&
                                Boolean(
                                  currentUser?.facultyCode
                                ) &&
                                record.facultyCode ===
                                  currentUser
                                    ?.facultyCode
                              );

                            const isUnforwarded =
                              !record.forwardedTo
                                ?.facultyId;

                            /*
                              ACTION RULE:

                              1. Applicant can make the FIRST forward while
                                 the request is still unforwarded.

                              2. A recipient can forward it onward only when
                                 forwardedTo.facultyId === logged-in user.

                              3. Department visibility does NOT automatically
                                 grant forwarding permission.
                            */
                            const firstForwardAllowed =
                              canAdd &&
                              canAccessRecord(record) &&
                              !myAction &&
                              !finalStatus &&
                              (
                                (
                                  isApplicant &&
                                  isUnforwarded
                                ) ||
                                isAssignedToMe
                              );

                            const requestBusy =
                              forwardingId ===
                              record.id;

                            return (
                              <tr
                                key={
                                  record.id
                                }
                              >
                                <td>
                                  {index +
                                    1}
                                </td>

                                {/* APPLICANT */}
                                <td>
                                  <b>
                                    {record.facultyName ||
                                      "-"}
                                  </b>

                                  <br />

                                  <small className="text-muted">
                                    {record.facultyCode ||
                                      "-"}
                                  </small>
                                </td>

                                <td>
                                  {record.date ||
                                    "-"}
                                </td>

                                <td>
                                  {record.leaveType ||
                                    "-"}
                                </td>

                                <td>
                                  {record.dayType ||
                                    "-"}
                                </td>

                                <td>
                                  {record.reason ||
                                    "-"}
                                </td>

                                {/* CURRENT TARGET */}
                                <td>
                                  {record.forwardedTo ? (
                                    <>
                                      <b>
                                        {record
                                          .forwardedTo
                                          .facultyName ||
                                          "-"}
                                      </b>

                                      <br />

                                      <small className="text-muted">
                                        {record
                                          .forwardedTo
                                          .facultyCode ||
                                          "-"}
                                      </small>
                                    </>
                                  ) : (
                                    "-"
                                  )}
                                </td>

                                {/* =================================================
                                    MY FORWARD ACTION
                                ================================================= */}
                                <td>

                                  {/* -----------------------------------------
                                      CASE 1:
                                      New inbox record.
                                      I have NOT forwarded it yet.
                                  ----------------------------------------- */}

                                  {firstForwardAllowed && (
                                    <>
                                      <select
                                        className="form-control mb-1"
                                        value={
                                          forwardSelections[
                                            record.id
                                          ] || ""
                                        }
                                        disabled={
                                          requestBusy
                                        }
                                        onChange={e =>
                                          setForwardSelections(
                                            prev => ({
                                              ...prev,

                                              [record.id]:
                                                e.target.value
                                            })
                                          )
                                        }
                                      >
                                        <option value="">
                                          Select Person
                                        </option>

                                        {users
                                          .filter(
                                            user =>
                                              user.id !==
                                              record.facultyId
                                          )
                                          .map(
                                            user => (
                                              <option
                                                key={
                                                  user.id
                                                }
                                                value={
                                                  user.id
                                                }
                                              >
                                                {user.name ||
                                                  "Unknown"}

                                                {user.facultyCode
                                                  ? ` (${user.facultyCode})`
                                                  : ""}

                                                {user.role
                                                  ? ` - ${user.role}`
                                                  : ""}
                                              </option>
                                            )
                                          )}
                                      </select>

                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm w-100"
                                        disabled={
                                          requestBusy ||
                                          !forwardSelections[
                                            record.id
                                          ]
                                        }
                                        onClick={() =>
                                          handleForward(
                                            record,
                                            "forward"
                                          )
                                        }
                                      >
                                        {requestBusy
                                          ? "Forwarding..."
                                          : "Forward"}
                                      </button>
                                    </>
                                  )}

                                  {/* -----------------------------------------
                                      CASE 2:
                                      My previous forward is LOCKED.
                                      Show Edit Forward.
                                  ----------------------------------------- */}

                                  {myAction &&
                                    !isEditing && (
                                      <>
                                        <div className="mb-1">
                                          <span className="badge bg-success me-1">
                                            LOCKED
                                          </span>

                                          <span className="badge bg-info text-dark">
                                            {myAction.editCount ||
                                              0}{" "}
                                            Edit
                                          </span>
                                        </div>

                                        <div>
                                          <b>
                                            Sent To:
                                          </b>{" "}
                                          {myAction.toFacultyName ||
                                            "-"}

                                          {myAction.toFacultyCode
                                            ? ` (${myAction.toFacultyCode})`
                                            : ""}
                                        </div>

                                        {canEditForward ? (
                                          <button
                                            type="button"
                                            className="btn btn-warning btn-sm mt-2"
                                            onClick={() =>
                                              handleStartEdit(
                                                record
                                              )
                                            }
                                          >
                                            Edit Forward
                                          </button>
                                        ) : (
                                          <small className="text-muted d-block mt-1">
                                            {finalStatus
                                              ? "Final status reached. Forwarding is permanently locked."
                                              : "Request has already moved to the next person."}
                                          </small>
                                        )}
                                      </>
                                    )}

                                  {/* -----------------------------------------
                                      CASE 3:
                                      Edit mode.
                                  ----------------------------------------- */}

                                  {myAction &&
                                    isEditing && (
                                      <>
                                        <div className="alert alert-warning py-2 mb-2">
                                          Edit mode is active. Select another person and save the change.
                                        </div>

                                        <select
                                          className="form-control mb-1"
                                          value={
                                            forwardSelections[
                                              record.id
                                            ] ||
                                            ""
                                          }
                                          disabled={
                                            requestBusy
                                          }
                                          onChange={e =>
                                            setForwardSelections(
                                              prev => ({
                                                ...prev,

                                                [record.id]:
                                                  e.target.value
                                              })
                                            )
                                          }
                                        >
                                          <option value="">
                                            Select Person
                                          </option>

                                          {users
                                            .filter(
                                              user =>
                                                user.id !==
                                                record.facultyId
                                            )
                                            .map(
                                              user => (
                                                <option
                                                  key={
                                                    user.id
                                                  }
                                                  value={
                                                    user.id
                                                  }
                                                >
                                                  {user.name ||
                                                    "Unknown"}

                                                  {user.facultyCode
                                                    ? ` (${user.facultyCode})`
                                                    : ""}

                                                  {user.role
                                                    ? ` - ${user.role}`
                                                    : ""}
                                                </option>
                                              )
                                            )}
                                        </select>

                                        <div className="d-flex">

                                          <button
                                            type="button"
                                            className="btn btn-success btn-sm me-1"
                                            disabled={
                                              requestBusy ||
                                              !forwardSelections[
                                                record.id
                                              ]
                                            }
                                            onClick={() =>
                                              handleForward(
                                                record,
                                                "edit"
                                              )
                                            }
                                          >
                                            {requestBusy
                                              ? "Saving..."
                                              : "Save Change"}
                                          </button>

                                          <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            disabled={
                                              requestBusy
                                            }
                                            onClick={() =>
                                              handleCancelEdit(
                                                record
                                              )
                                            }
                                          >
                                            Cancel
                                          </button>

                                        </div>
                                      </>
                                    )}

                                  {/* -----------------------------------------
                                      CASE 4:
                                      Record belongs to history but I neither
                                      currently own it nor have an action.
                                  ----------------------------------------- */}

                                  {!firstForwardAllowed &&
                                    !myAction && (
                                      <span className="text-muted">
                                        {isUnforwarded
                                          ? "Waiting for action owner"
                                          : "View only"}
                                      </span>
                                    )}

                                </td>

                                {/* FORWARDING CHAIN */}
                                <td>
                                  {getDisplayForwardingChain(
                                    record
                                  ).length ? (
                                    <ol className="mb-0 ps-3">
                                      {getDisplayForwardingChain(
                                        record
                                      ).map(
                                        (
                                          step,
                                          chainIndex
                                        ) => (
                                          <li
                                            key={
                                              chainIndex
                                            }
                                            className="mb-1"
                                          >
                                            <span
                                              className={
                                                step.action ===
                                                "FORWARD_EDITED"
                                                  ? "badge bg-warning text-dark me-1"
                                                  : "badge bg-info text-dark me-1"
                                              }
                                            >
                                              {step.action ===
                                              "FORWARD_EDITED"
                                                ? "EDIT"
                                                : "FORWARD"}
                                            </span>

                                            {getChainFrom(
                                              step
                                            )}{" "}
                                            →{" "}
                                            {getChainTo(
                                              step
                                            )}

                                            {step.__editCount >
                                              0 && (
                                              <small className="text-muted ms-1">
                                                ({step.__editCount} change)
                                              </small>
                                            )}
                                          </li>
                                        )
                                      )}
                                    </ol>
                                  ) : (
                                    "-"
                                  )}
                                </td>

                                {/* STATUS */}
                                <td>
                                  <span
                                    className={getStatusBadgeClass(
                                      record.status
                                    )}
                                  >
                                    {String(
                                      record.status ||
                                        "pending"
                                    ).toUpperCase()}
                                  </span>
                                </td>

                                {/* POSTED */}
                                <td>
                                  {formatDateTime(
                                    record.createdAt
                                  )}
                                </td>

                              </tr>
                            );
                          }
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
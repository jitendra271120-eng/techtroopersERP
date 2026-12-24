import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  getDoc,
  doc,
  query,
  where,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
const clean = (value) => String(value ?? "").trim();
const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");
const unique = (values) =>
  Array.from(
    new Set(
      (values || [])
        .filter(Boolean)
        .map((value) => String(value).trim())
        .filter(Boolean)
    )
  );
export const HostelDashboard = () => {
  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE
  ============================================================ */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isStudentRole = activeRoleKey === "student";
  /* ============================================================
     AUTH / ROLE SCOPE
  ============================================================ */
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  /* ============================================================
     ORIGINAL DASHBOARD STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [outpasses, setOutpasses] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [messMenus, setMessMenus] = useState([]);
  const [messAttendance, setMessAttendance] = useState([]);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  /* ============================================================
     BASIC HELPERS
  ============================================================ */
  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "";
  const getTodayDate = () =>
    new Date().toISOString().split("T")[0];
  /* ============================================================
     LOGIN PROFILE
  ============================================================ */
  useEffect(() => {
    const auth = getAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setAuthReady(false);
        setScopeError("");
        if (!firebaseUser) {
          setLoggedInUser(null);
          setScopedCollegeId("");
          clearRoleScopedData();
          setScopeError(
            "Please login to ERP to access Hostel Dashboard."
          );
          setAuthReady(true);
          return;
        }
        try {
          let profile = null;
          const directSnap = await getDoc(
            doc(db, "users", firebaseUser.uid)
          );
          if (directSnap.exists()) {
            profile = {
              id: directSnap.id,
              ...directSnap.data(),
            };
          } else if (firebaseUser.email) {
            const emailSnap = await getDocs(
              query(
                collection(db, "users"),
                where("email", "==", firebaseUser.email)
              )
            );
            if (!emailSnap.empty) {
              profile = {
                id: emailSnap.docs[0].id,
                ...emailSnap.docs[0].data(),
              };
            }
          }
          if (!profile) {
            setLoggedInUser(null);
            setScopeError(
              "ERP user profile not found for the logged-in account."
            );
          } else {
            setLoggedInUser(profile);
          }
        } catch (error) {
          console.error(
            "Hostel Dashboard profile load error:",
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
    return () => unsubscribe();
  }, []);
  /* ============================================================
     ACTIVE ROLE INITIALIZATION
  ============================================================ */
  useEffect(() => {
    if (permissionLoading || !authReady) {
      return;
    }
    clearRoleScopedData();
    if (!canView || !loggedInUser) {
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
     RESET ROLE DATA
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setOutpasses([]);
    setComplaints([]);
    setVisitors([]);
    setAttendance([]);
    setMessMenus([]);
    setMessAttendance([]);
    setScopedCollegeId("");
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterDate("");
    setSearchText("");
  };
  /* ============================================================
     COLLEGE SCOPE
  ============================================================ */
  const resolveOwnCollege = async (profile = loggedInUser) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string"
        ? profile.college
        : "") ||
      profile?.collegeName ||
      "";
    if (!collegeKey) {
      return null;
    }
    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(collegeKey))
      );
      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data(),
        };
      }
    } catch (error) {
      console.warn(
        "Direct college lookup failed:",
        error
      );
    }
    for (const field of [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName",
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
            ...snap.docs[0].data(),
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
    if (isSuperAdmin) {
      return true;
    }
    const allowedCollegeId =
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };
  /* ============================================================
     STUDENT SELF-SCOPE
     Hostel master / room / menu data may remain visible when the
     Student role has View permission, but personal operational
     records are restricted to the logged-in Student only.
  ============================================================ */
  const currentStudentIdentifiers = () => {
    const authUid = getAuth().currentUser?.uid || "";
    return {
      ids: unique([
        loggedInUser?.id,
        loggedInUser?.uid,
        authUid,
      ]),
      emails: unique([
        clean(loggedInUser?.email).toLowerCase(),
      ]),
      rolls: unique([
        loggedInUser?.rollNumber,
        loggedInUser?.rollNo,
        loggedInUser?.registrationNumber,
        loggedInUser?.registrationCode,
        loggedInUser?.enrollmentNo,
      ]).map((value) =>
        clean(value).toLowerCase()
      ),
    };
  };
  const isOwnStudentRecord = (item) => {
    if (!isStudentRole) {
      return true;
    }
    if (!item || !loggedInUser) {
      return false;
    }
    const identifiers =
      currentStudentIdentifiers();
    const recordIds = unique([
      item.studentId,
      item.studentUid,
      item.userId,
      item.uid,
      item.erpUserId,
    ]);
    if (
      recordIds.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const recordEmails = unique([
      item.studentEmail,
      item.email,
    ]).map((value) =>
      clean(value).toLowerCase()
    );
    if (
      recordEmails.some((email) =>
        identifiers.emails.includes(email)
      )
    ) {
      return true;
    }
    const recordRolls = unique([
      item.studentRoll,
      item.rollNumber,
      item.rollNo,
      item.registrationNumber,
      item.registrationCode,
      item.enrollmentNo,
    ]).map((value) =>
      clean(value).toLowerCase()
    );
    return recordRolls.some((roll) =>
      identifiers.rolls.includes(roll)
    );
  };
  /* ============================================================
     ROLE SCOPE INITIALIZATION
  ============================================================ */
  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      if (isSuperAdmin) {
        const snap = await getDocs(
          collection(db, "colleges")
        );
        const data = snap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort((a, b) =>
            getCollegeName(a).localeCompare(
              getCollegeName(b)
            )
          );
        setColleges(data);
        setScopedCollegeId("");
        setFilterCollegeId("");
        await fetchDashboardData();
        return;
      }
      const ownCollege = await resolveOwnCollege(
        loggedInUser
      );
      if (!ownCollege) {
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }
      setColleges([ownCollege]);
      setScopedCollegeId(ownCollege.id);
      setFilterCollegeId(ownCollege.id);
      await fetchDashboardData(
        ownCollege.id,
        ownCollege.id
      );
    } catch (error) {
      console.error(
        "Hostel Dashboard role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Dashboard access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FIRESTORE DATA
  ============================================================ */
  const fetchCollectionData = async (
    collectionName,
    collegeId = ""
  ) => {
    let snap;
    if (collegeId) {
      snap = await getDocs(
        query(
          collection(db, collectionName),
          where("collegeId", "==", collegeId)
        )
      );
    } else {
      snap = await getDocs(
        collection(db, collectionName)
      );
    }
    return snap.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));
  };
  const fetchDashboardData = async (
    explicitCollegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      clearDashboardCollections();
      return;
    }
    if (
      !isSuperAdmin &&
      (!explicitCollegeId ||
        !canAccessCollege(
          explicitCollegeId,
          allowedCollegeOverride
        ))
    ) {
      clearDashboardCollections();
      if (explicitCollegeId) {
        setScopeError(
          "You cannot access Hostel Dashboard data for another college."
        );
      }
      return;
    }
    try {
      setLoading(true);
      const [
        hostelSnap,
        roomSnap,
        allocationSnap,
        outpassSnap,
        complaintSnap,
        visitorSnap,
        attendanceSnap,
        messMenuSnap,
        messAttendanceSnap,
      ] = await Promise.all([
        fetchCollectionData(
          "hostels",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_rooms",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_allocations",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_outpass_requests",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_complaints",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_visitors",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_attendance",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_mess_menu",
          explicitCollegeId
        ),
        fetchCollectionData(
          "hostel_mess_attendance",
          explicitCollegeId
        ),
      ]);
      setHostels(hostelSnap);
      setRooms(roomSnap);
      setMessMenus(messMenuSnap);
      if (isStudentRole) {
        setAllocations(
          allocationSnap.filter(
            isOwnStudentRecord
          )
        );
        setOutpasses(
          outpassSnap.filter(
            isOwnStudentRecord
          )
        );
        setComplaints(
          complaintSnap.filter(
            isOwnStudentRecord
          )
        );
        setVisitors(
          visitorSnap.filter(
            isOwnStudentRecord
          )
        );
        setAttendance(
          attendanceSnap.filter(
            isOwnStudentRecord
          )
        );
        setMessAttendance(
          messAttendanceSnap.filter(
            isOwnStudentRecord
          )
        );
      } else {
        setAllocations(allocationSnap);
        setOutpasses(outpassSnap);
        setComplaints(complaintSnap);
        setVisitors(visitorSnap);
        setAttendance(attendanceSnap);
        setMessAttendance(messAttendanceSnap);
      }
    } catch (error) {
      console.error(
        "Dashboard fetch error:",
        error
      );
      alert(
        "Failed to load hostel dashboard data"
      );
      clearDashboardCollections();
    } finally {
      setLoading(false);
    }
  };
  const clearDashboardCollections = () => {
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setOutpasses([]);
    setComplaints([]);
    setVisitors([]);
    setAttendance([]);
    setMessMenus([]);
    setMessAttendance([]);
  };
  const fetchHostelsByCollege = async (
    collegeId
  ) => {
    try {
      if (!canView) {
        setHostels([]);
        return;
      }
      if (!collegeId) {
        if (!isSuperAdmin) {
          setHostels([]);
          return;
        }
        const snap = await getDocs(
          collection(db, "hostels")
        );
        setHostels(
          snap.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );
        return;
      }
      if (
        !canAccessCollege(
          collegeId
        )
      ) {
        setHostels([]);
        return;
      }
      const snap = await getDocs(
        query(
          collection(db, "hostels"),
          where(
            "collegeId",
            "==",
            collegeId
          )
        )
      );
      setHostels(
        snap.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }))
      );
    } catch (error) {
      console.error(
        "Hostel filter error:",
        error
      );
    }
  };
  /* ============================================================
     FILTERS
  ============================================================ */
  const handleCollegeFilter = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId =
      event.target.value;
    setFilterCollegeId(
      collegeId
    );
    setFilterHostelId("");
    await fetchHostelsByCollege(
      collegeId
    );
  };
  const isCommonMatched = (item) => {
    if (!item) {
      return false;
    }
    if (
      !isSuperAdmin &&
      item.collegeId &&
      !canAccessCollege(
        item.collegeId
      )
    ) {
      return false;
    }
    const collegeMatch =
      filterCollegeId
        ? item.collegeId ===
          filterCollegeId
        : true;
    const hostelMatch =
      filterHostelId
        ? item.hostelId ===
            filterHostelId ||
          item.id ===
            filterHostelId
        : true;
    const dateValue =
      item.attendanceDate ||
      item.visitDate ||
      item.fromDate ||
      item.toDate ||
      item.menuDate ||
      item.mealDate ||
      item.joiningDate ||
      "";
    const dateMatch =
      filterDate
        ? dateValue === filterDate
        : true;
    const text = `
      ${item.collegeName || ""}
      ${item.hostelName || ""}
      ${item.hostelCode || ""}
      ${item.roomNumber || ""}
      ${item.studentName || ""}
      ${item.studentRoll || ""}
      ${item.studentEmail || ""}
      ${item.departmentName || ""}
      ${item.branchName || ""}
      ${item.visitorName || ""}
      ${item.category || ""}
      ${item.priority || ""}
      ${item.requestType || ""}
      ${item.reason || ""}
      ${item.purpose || ""}
      ${item.menuItems || ""}
      ${item.mealType || ""}
      ${item.status || ""}
      ${item.roomStatus || ""}
      ${item.allocationStatus || ""}
    `.toLowerCase();
    return (
      collegeMatch &&
      hostelMatch &&
      dateMatch &&
      text.includes(
        searchText.toLowerCase()
      )
    );
  };
  const filteredHostels = useMemo(
    () =>
      hostels.filter(
        isCommonMatched
      ),
    [
      hostels,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
    ]
  );
  const filteredRooms = useMemo(
    () =>
      rooms.filter(
        isCommonMatched
      ),
    [
      rooms,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
    ]
  );
  const filteredAllocations = useMemo(
    () =>
      allocations.filter(
        isCommonMatched
      ),
    [
      allocations,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  const filteredOutpasses = useMemo(
    () =>
      outpasses.filter(
        isCommonMatched
      ),
    [
      outpasses,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  const filteredComplaints = useMemo(
    () =>
      complaints.filter(
        isCommonMatched
      ),
    [
      complaints,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  const filteredVisitors = useMemo(
    () =>
      visitors.filter(
        isCommonMatched
      ),
    [
      visitors,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  const filteredAttendance = useMemo(
    () =>
      attendance.filter(
        isCommonMatched
      ),
    [
      attendance,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  const filteredMessMenus = useMemo(
    () =>
      messMenus.filter(
        isCommonMatched
      ),
    [
      messMenus,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
    ]
  );
  const filteredMessAttendance = useMemo(
    () =>
      messAttendance.filter(
        isCommonMatched
      ),
    [
      messAttendance,
      filterCollegeId,
      filterHostelId,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]
  );
  /* ============================================================
     ORIGINAL DASHBOARD CALCULATIONS
  ============================================================ */
  const stats = useMemo(() => {
    const totalHostels =
      filteredHostels.length;
    const activeHostels =
      filteredHostels.filter(
        (hostel) =>
          hostel.status ===
          "Active"
      ).length;
    const totalRooms =
      filteredRooms.length;
    const totalCapacity =
      filteredRooms.reduce(
        (sum, room) =>
          sum +
          Number(
            room.capacity || 0
          ),
        0
      );
    const occupiedSeats =
      filteredRooms.reduce(
        (sum, room) =>
          sum +
          Number(
            room.occupiedSeats || 0
          ),
        0
      );
    const vacantSeats =
      totalCapacity -
      occupiedSeats;
    const activeStudents =
      filteredAllocations.filter(
        (allocation) =>
          allocation.allocationStatus ===
          "Active"
      ).length;
    const pendingOutpass =
      filteredOutpasses.filter(
        (outpass) =>
          outpass.status ===
          "Pending"
      ).length;
    const approvedOutpassToday =
      filteredOutpasses.filter(
        (outpass) =>
          outpass.status ===
            "Approved" &&
          outpass.fromDate ===
            getTodayDate()
      ).length;
    const pendingComplaints =
      filteredComplaints.filter(
        (complaint) =>
          complaint.status ===
          "Pending"
      ).length;
    const inProgressComplaints =
      filteredComplaints.filter(
        (complaint) =>
          complaint.status ===
          "In Progress"
      ).length;
    const visitorsInside =
      filteredVisitors.filter(
        (visitor) =>
          visitor.status ===
          "Inside"
      ).length;
    const todayAttendance =
      filteredAttendance.filter(
        (item) =>
          item.attendanceDate ===
          getTodayDate()
      );
    const presentToday =
      todayAttendance.filter(
        (item) =>
          item.status ===
          "Present"
      ).length;
    const absentToday =
      todayAttendance.filter(
        (item) =>
          item.status ===
          "Absent"
      ).length;
    const messTakenToday =
      filteredMessAttendance.filter(
        (item) =>
          item.mealDate ===
            getTodayDate() &&
          item.status ===
            "Taken"
      ).length;
    return {
      totalHostels,
      activeHostels,
      totalRooms,
      totalCapacity,
      occupiedSeats,
      vacantSeats,
      activeStudents,
      pendingOutpass,
      approvedOutpassToday,
      pendingComplaints,
      inProgressComplaints,
      visitorsInside,
      presentToday,
      absentToday,
      messTakenToday,
    };
  }, [
    filteredHostels,
    filteredRooms,
    filteredAllocations,
    filteredOutpasses,
    filteredComplaints,
    filteredVisitors,
    filteredAttendance,
    filteredMessAttendance,
  ]);
  const occupancyPercent =
    useMemo(() => {
      if (!stats.totalCapacity) {
        return 0;
      }
      return (
        (
          stats.occupiedSeats /
          stats.totalCapacity
        ) * 100
      ).toFixed(2);
    }, [stats]);
  const recentOutpasses =
    useMemo(
      () =>
        filteredOutpasses.slice(
          0,
          5
        ),
      [filteredOutpasses]
    );
  const recentComplaints =
    useMemo(
      () =>
        filteredComplaints.slice(
          0,
          5
        ),
      [filteredComplaints]
    );
  const recentVisitors =
    useMemo(
      () =>
        filteredVisitors.slice(
          0,
          5
        ),
      [filteredVisitors]
    );
  const todayMenus =
    useMemo(
      () =>
        filteredMessMenus.filter(
          (menu) =>
            menu.menuDate ===
            getTodayDate()
        ),
      [filteredMessMenus]
    );
  const refreshDashboard = async () => {
    await fetchDashboardData(
      isSuperAdmin
        ? ""
        : scopedCollegeId,
      scopedCollegeId
    );
  };
  const clearFilters = async () => {
    setFilterCollegeId(
      isSuperAdmin
        ? ""
        : scopedCollegeId
    );
    setFilterHostelId("");
    setFilterDate("");
    setSearchText("");
    await refreshDashboard();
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
      <div className="container-fluid hostel-dashboard-page">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading Hostel Dashboard...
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
              Hostel Hub
            </li>
            <li className="breadcrumb-item active">
              Hostel Dashboard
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
  return (
    <div className="container-fluid hostel-dashboard-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">Hostel Hub</li>
          <li className="breadcrumb-item active">Hostel Dashboard</li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-warning">
            {scopeError}
          </div>
        )}
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">
                  <div className="card-title">
                    <u>Hostel Dashboard Manager</u>
                  </div>
                  <div className="text-right mt-2 mt-md-0">
                    <small className="d-block">
                      Active Role:{" "}
                      <strong>{activeRole || "-"}</strong>
                    </small>
                    {isStudentRole && (
                      <small className="text-muted">
                        Personal hostel records only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={filterCollegeId}
                        onChange={handleCollegeFilter}
                      >
                        <option value="">All Colleges</option>
                        {colleges.map((college) => (
                          <option
                            key={college.id}
                            value={college.id}
                          >
                            {getCollegeName(college)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          colleges.find(
                            (college) =>
                              college.id === filterCollegeId
                          )
                            ? getCollegeName(
                                colleges.find(
                                  (college) =>
                                    college.id === filterCollegeId
                                )
                              )
                            : loggedInUser?.collegeName || "-"
                        }
                        readOnly
                      />
                    )}
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterHostelId}
                      onChange={(e) => setFilterHostelId(e.target.value)}
                    >
                      <option value="">All Hostels</option>
                      {hostels.map((hostel) => (
                        <option key={hostel.id} value={hostel.id}>
                          {hostel.hostelName} - {hostel.hostelType}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search dashboard"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>
                  <div className="col-6 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-secondary w-100"
                      onClick={clearFilters}
                    >
                      Clear
                    </button>
                  </div>
                  <div className="col-6 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={refreshDashboard}
                    >
                      ↻
                    </button>
                  </div>
                </div>
                {loading ? (
                  <div className="alert alert-info">
                    Loading hostel dashboard...
                  </div>
                ) : (
                  <>
                    <div className="row mb-3">
                      <div className="col-md-3">
                        <div className="alert alert-info mb-0">
                          <b>Total Hostels:</b> {stats.totalHostels}
                          <br />
                          <small>Active: {stats.activeHostels}</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-success mb-0">
                          <b>Total Rooms:</b> {stats.totalRooms}
                          <br />
                          <small>Capacity: {stats.totalCapacity}</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-warning mb-0">
                          <b>Occupied Seats:</b> {stats.occupiedSeats}
                          <br />
                          <small>Occupancy: {occupancyPercent}%</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-primary mb-0">
                          <b>Vacant Seats:</b> {stats.vacantSeats}
                          <br />
                          <small>Students: {stats.activeStudents}</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-md-3">
                        <div className="alert alert-warning mb-0">
                          <b>Pending Outpass:</b> {stats.pendingOutpass}
                          <br />
                          <small>
                            Approved Today: {stats.approvedOutpassToday}
                          </small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-danger mb-0">
                          <b>Pending Complaints:</b> {stats.pendingComplaints}
                          <br />
                          <small>
                            In Progress: {stats.inProgressComplaints}
                          </small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-info mb-0">
                          <b>Visitors Inside:</b> {stats.visitorsInside}
                          <br />
                          <small>Visitor gate tracking</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-success mb-0">
                          <b>Today Present:</b> {stats.presentToday}
                          <br />
                          <small>Absent: {stats.absentToday}</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-3">
                        <div className="alert alert-primary mb-0">
                          <b>Mess Taken Today:</b> {stats.messTakenToday}
                          <br />
                          <small>Based on meal attendance</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-info mb-0">
                          <b>Menu Items Today:</b> {todayMenus.length}
                          <br />
                          <small>Breakfast/Lunch/Snacks/Dinner</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-warning mb-0">
                          <b>Room Utilization:</b> {occupancyPercent}%
                          <br />
                          <small>Occupied vs capacity</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-success mb-0">
                          <b>System Status:</b> Active
                          <br />
                          <small>Hostel operations running</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Hostel Occupancy Summary</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Hostel</th>
                                    <th>Rooms</th>
                                    <th>Capacity</th>
                                    <th>Occupied</th>
                                    <th>Vacant</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredHostels.length === 0 ? (
                                    <tr>
                                      <td colSpan="6" className="text-center">
                                        No hostel data found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredHostels.slice(0, 6).map((hostel) => (
                                      <tr key={hostel.id}>
                                        <td>
                                          {hostel.hostelName}
                                          <br />
                                          <small>{hostel.hostelCode}</small>
                                        </td>
                                        <td>{hostel.totalRooms || 0}</td>
                                        <td>{hostel.capacity || 0}</td>
                                        <td>{hostel.occupiedSeats || 0}</td>
                                        <td>
                                          {hostel.vacantSeats ??
                                            hostel.capacity ??
                                            0}
                                        </td>
                                        <td>{hostel.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Room Status Summary</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Hostel</th>
                                    <th>Room</th>
                                    <th>Type</th>
                                    <th>Capacity</th>
                                    <th>Vacant</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredRooms.length === 0 ? (
                                    <tr>
                                      <td colSpan="6" className="text-center">
                                        No room data found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRooms.slice(0, 6).map((room) => (
                                      <tr key={room.id}>
                                        <td>{room.hostelName}</td>
                                        <td>{room.roomNumber}</td>
                                        <td>{room.roomType}</td>
                                        <td>{room.capacity || 0}</td>
                                        <td>{room.vacantSeats ?? 0}</td>
                                        <td>{room.roomStatus}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent Outpass Requests</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Student</th>
                                    <th>Hostel</th>
                                    <th>Type</th>
                                    <th>From</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentOutpasses.length === 0 ? (
                                    <tr>
                                      <td colSpan="5" className="text-center">
                                        No outpass request found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentOutpasses.map((item) => (
                                      <tr key={item.id}>
                                        <td>
                                          {item.studentName}
                                          <br />
                                          <small>{item.studentRoll || "-"}</small>
                                        </td>
                                        <td>{item.hostelName}</td>
                                        <td>{item.requestType}</td>
                                        <td>{item.fromDate}</td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent Complaints</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Student</th>
                                    <th>Hostel</th>
                                    <th>Category</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentComplaints.length === 0 ? (
                                    <tr>
                                      <td colSpan="5" className="text-center">
                                        No complaint found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentComplaints.map((item) => (
                                      <tr key={item.id}>
                                        <td>
                                          {item.studentName}
                                          <br />
                                          <small>{item.studentRoll || "-"}</small>
                                        </td>
                                        <td>{item.hostelName}</td>
                                        <td>{item.category}</td>
                                        <td>{item.priority}</td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent Visitors</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Visitor</th>
                                    <th>Student</th>
                                    <th>Relation</th>
                                    <th>In Time</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentVisitors.length === 0 ? (
                                    <tr>
                                      <td colSpan="5" className="text-center">
                                        No visitor found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentVisitors.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.visitorName}</td>
                                        <td>
                                          {item.studentName}
                                          <br />
                                          <small>{item.studentRoll || "-"}</small>
                                        </td>
                                        <td>{item.relation}</td>
                                        <td>{item.inTime || "-"}</td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Today Mess Menu</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>Hostel</th>
                                    <th>Meal</th>
                                    <th>Menu</th>
                                    <th>Special</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {todayMenus.length === 0 ? (
                                    <tr>
                                      <td colSpan="5" className="text-center">
                                        No menu found for today
                                      </td>
                                    </tr>
                                  ) : (
                                    todayMenus.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.hostelName}</td>
                                        <td>{item.mealType}</td>
                                        <td>{item.menuItems}</td>
                                        <td>{item.specialItem || "-"}</td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Active Hostel Students</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover hostel-dashboard-table">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>Department</th>
                                    <th>Branch</th>
                                    <th>Student</th>
                                    <th>Hostel</th>
                                    <th>Room</th>
                                    <th>Bed</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredAllocations.length === 0 ? (
                                    <tr>
                                      <td colSpan="8" className="text-center">
                                        No student allocation found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredAllocations
                                      .filter(
                                        (item) =>
                                          item.allocationStatus === "Active"
                                      )
                                      .slice(0, 10)
                                      .map((item) => (
                                        <tr key={item.id}>
                                          <td>{item.collegeName}</td>
                                          <td>{item.departmentName}</td>
                                          <td>{item.branchName}</td>
                                          <td>
                                            {item.studentName}
                                            <br />
                                            <small>
                                              {item.studentRoll || "-"}
                                              {item.studentEmail
                                                ? ` | ${item.studentEmail}`
                                                : ""}
                                            </small>
                                          </td>
                                          <td>
                                            {item.hostelName}
                                            <br />
                                            <small>{item.hostelCode}</small>
                                          </td>
                                          <td>
                                            {item.roomNumber}
                                            <br />
                                            <small>{item.roomType}</small>
                                          </td>
                                          <td>{item.bedNumber}</td>
                                          <td>{item.allocationStatus}</td>
                                        </tr>
                                      ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .hostel-dashboard-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-dashboard-page .hostel-dashboard-table {
          min-width: 720px;
        }
        @media (max-width: 767px) {
          .hostel-dashboard-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-dashboard-page .form-control,
          .hostel-dashboard-page .btn {
            min-width: 0;
          }
          .hostel-dashboard-page .btn {
            white-space: normal;
          }
          .hostel-dashboard-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-dashboard-page .text-right {
            text-align: left !important;
          }
          .hostel-dashboard-page .alert {
            min-height: 0;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelDashboard;
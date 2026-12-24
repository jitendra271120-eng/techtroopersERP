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
const REPORT_TYPES = [
  "Hostel Summary",
  "Room Occupancy",
  "Student Allocation",
  "Outpass Report",
  "Complaint Report",
  "Visitor Report",
  "Attendance Report",
  "Mess Report",
];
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
const emptyFilters = {
  reportType: "Hostel Summary",
  collegeId: "",
  hostelId: "",
  roomId: "",
  fromDate: "",
  toDate: "",
  status: "",
  searchText: "",
};
export const HostelReport = () => {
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
     ORIGINAL PAGE STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [hostelData, setHostelData] = useState([]);
  const [roomData, setRoomData] = useState([]);
  const [allocationData, setAllocationData] = useState([]);
  const [outpassData, setOutpassData] = useState([]);
  const [complaintData, setComplaintData] = useState([]);
  const [visitorData, setVisitorData] = useState([]);
  const [attendanceData, setAttendanceData] = useState([]);
  const [messMenuData, setMessMenuData] = useState([]);
  const [messAttendanceData, setMessAttendanceData] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(false);
  /* ============================================================
     DISPLAY HELPERS
  ============================================================ */
  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "";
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
            "Please login to ERP to access Hostel Report."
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
            "Hostel Report profile load error:",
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
     RESET / COLLEGE SCOPE
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setHostelData([]);
    setRoomData([]);
    setAllocationData([]);
    setOutpassData([]);
    setComplaintData([]);
    setVisitorData([]);
    setAttendanceData([]);
    setMessMenuData([]);
    setMessAttendanceData([]);
    setScopedCollegeId("");
    setFilters(emptyFilters);
  };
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
     STUDENT SELF-SCOPE HELPERS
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
        loggedInUser?.admissionNo,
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
    const ids = unique([
      item.studentId,
      item.studentUid,
      item.userId,
      item.uid,
    ]);
    if (
      ids.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const email = clean(
      item.studentEmail ||
        item.email
    ).toLowerCase();
    if (
      email &&
      identifiers.emails.includes(email)
    ) {
      return true;
    }
    const roll = clean(
      item.studentRoll ||
        item.rollNumber ||
        item.rollNo ||
        item.registrationNumber ||
        item.registrationCode ||
        item.enrollmentNo
    ).toLowerCase();
    return Boolean(
      roll &&
      identifiers.rolls.includes(roll)
    );
  };
  /* ============================================================
     COLLECTION FETCH HELPERS
  ============================================================ */
  const fetchCollectionScoped = async (
    collectionName,
    collegeId = ""
  ) => {
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        collegeId
      )
    ) {
      return [];
    }
    let snap;
    if (collegeId) {
      snap = await getDocs(
        query(
          collection(db, collectionName),
          where("collegeId", "==", collegeId)
        )
      );
    } else if (isSuperAdmin) {
      snap = await getDocs(
        collection(db, collectionName)
      );
    } else {
      return [];
    }
    return snap.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));
  };
  const fetchHostelsByCollege = async (
    collegeId,
    explicitAllowedCollegeId = ""
  ) => {
    if (!collegeId || !canView) {
      setHostels([]);
      return [];
    }
    if (
      !canAccessCollege(
        collegeId,
        explicitAllowedCollegeId
      )
    ) {
      setHostels([]);
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "hostels"),
          where("collegeId", "==", collegeId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isStudentRole) {
        const allowedHostelIds =
          new Set(
            allocationData
              .filter(
                isOwnStudentRecord
              )
              .map(
                (item) =>
                  item.hostelId
              )
              .filter(Boolean)
          );
        data = data.filter(
          (item) =>
            allowedHostelIds.has(
              item.id
            )
        );
      }
      data.sort((a, b) =>
        String(a.hostelName || "").localeCompare(
          String(b.hostelName || "")
        )
      );
      setHostels(data);
      return data;
    } catch (error) {
      console.error(
        "Hostel filter fetch error:",
        error
      );
      alert("Failed to load hostels");
      setHostels([]);
      return [];
    }
  };
  const fetchRoomsByHostel = async (
    hostelId
  ) => {
    if (!hostelId || !canView) {
      setRooms([]);
      return [];
    }
    const allowedHostel =
      hostels.find(
        (item) =>
          item.id === hostelId
      );
    if (!allowedHostel) {
      setRooms([]);
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "hostel_rooms"),
          where("hostelId", "==", hostelId)
        )
      );
      let data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      if (isStudentRole) {
        const allowedRoomIds =
          new Set(
            allocationData
              .filter(
                isOwnStudentRecord
              )
              .map(
                (item) =>
                  item.roomId
              )
              .filter(Boolean)
          );
        data = data.filter(
          (item) =>
            allowedRoomIds.has(
              item.id
            )
        );
      } else if (!isSuperAdmin) {
        data = data.filter(
          (item) =>
            !item.collegeId ||
            canAccessCollege(
              item.collegeId
            )
        );
      }
      data.sort((a, b) =>
        String(a.roomNumber || "").localeCompare(
          String(b.roomNumber || "")
        )
      );
      setRooms(data);
      return data;
    } catch (error) {
      console.error(
        "Room filter fetch error:",
        error
      );
      alert("Failed to load rooms");
      setRooms([]);
      return [];
    }
  };
  /* ============================================================
     FETCH ALL REPORT DATA WITH ROLE SCOPE
  ============================================================ */
  const fetchAllReportsScoped = async (
    collegeId = "",
    explicitAllowedCollegeId = ""
  ) => {
    if (!canView) {
      return;
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        explicitAllowedCollegeId
      )
    ) {
      return;
    }
    try {
      setLoading(true);
      const [
        hostelsSnap,
        roomsSnap,
        allocationsSnap,
        outpassesSnap,
        complaintsSnap,
        visitorsSnap,
        attendanceSnap,
        messMenuSnap,
        messAttendanceSnap,
      ] = await Promise.all([
        fetchCollectionScoped(
          "hostels",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_rooms",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_allocations",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_outpass_requests",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_complaints",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_visitors",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_attendance",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_mess_menu",
          collegeId
        ),
        fetchCollectionScoped(
          "hostel_mess_attendance",
          collegeId
        ),
      ]);
      if (isStudentRole) {
        const ownAllocations =
          allocationsSnap.filter(
            isOwnStudentRecord
          );
        const ownHostelIds =
          new Set(
            ownAllocations
              .map(
                (item) =>
                  item.hostelId
              )
              .filter(Boolean)
          );
        const ownRoomIds =
          new Set(
            ownAllocations
              .map(
                (item) =>
                  item.roomId
              )
              .filter(Boolean)
          );
        const ownHostels =
          hostelsSnap.filter(
            (item) =>
              ownHostelIds.has(
                item.id
              )
          );
        const ownRooms =
          roomsSnap.filter(
            (item) =>
              ownRoomIds.has(
                item.id
              )
          );
        const ownOutpasses =
          outpassesSnap.filter(
            isOwnStudentRecord
          );
        const ownComplaints =
          complaintsSnap.filter(
            isOwnStudentRecord
          );
        const ownVisitors =
          visitorsSnap.filter(
            isOwnStudentRecord
          );
        const ownAttendance =
          attendanceSnap.filter(
            isOwnStudentRecord
          );
        const ownMessAttendance =
          messAttendanceSnap.filter(
            isOwnStudentRecord
          );
        const ownMessMenu =
          messMenuSnap.filter(
            (item) =>
              ownHostelIds.has(
                item.hostelId
              )
          );
        setHostelData(ownHostels);
        setRoomData(ownRooms);
        setAllocationData(
          ownAllocations
        );
        setOutpassData(
          ownOutpasses
        );
        setComplaintData(
          ownComplaints
        );
        setVisitorData(
          ownVisitors
        );
        setAttendanceData(
          ownAttendance
        );
        setMessMenuData(
          ownMessMenu
        );
        setMessAttendanceData(
          ownMessAttendance
        );
        setHostels(
          ownHostels
            .slice()
            .sort((a, b) =>
              String(
                a.hostelName || ""
              ).localeCompare(
                String(
                  b.hostelName || ""
                )
              )
            )
        );
        setRooms(
          ownRooms
            .slice()
            .sort((a, b) =>
              String(
                a.roomNumber || ""
              ).localeCompare(
                String(
                  b.roomNumber || ""
                )
              )
            )
        );
        if (
          ownAllocations.length === 0
        ) {
          setScopeError(
            "No hostel allocation was found for the logged-in Student. Student hostel reports are therefore empty."
          );
        }
        return;
      }
      setHostelData(hostelsSnap);
      setRoomData(roomsSnap);
      setAllocationData(
        allocationsSnap
      );
      setOutpassData(outpassesSnap);
      setComplaintData(
        complaintsSnap
      );
      setVisitorData(visitorsSnap);
      setAttendanceData(
        attendanceSnap
      );
      setMessMenuData(messMenuSnap);
      setMessAttendanceData(
        messAttendanceSnap
      );
    } catch (error) {
      console.error(
        "Report fetch error:",
        error
      );
      alert(
        "Failed to load hostel reports"
      );
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     INITIALIZE ROLE SCOPE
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
        setFilters(emptyFilters);
        await fetchAllReportsScoped();
        return;
      }
      const ownCollege =
        await resolveOwnCollege(
          loggedInUser
        );
      if (!ownCollege) {
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }
      setColleges([ownCollege]);
      setScopedCollegeId(
        ownCollege.id
      );
      setFilters({
        ...emptyFilters,
        collegeId:
          ownCollege.id,
      });
      await fetchAllReportsScoped(
        ownCollege.id,
        ownCollege.id
      );
      if (!isStudentRole) {
        await fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        );
      }
    } catch (error) {
      console.error(
        "Hostel Report role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Report access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FILTER HANDLERS
  ============================================================ */
  const handleFilterChange = async (
    event
  ) => {
    const { name, value } =
      event.target;
    if (
      name === "collegeId" &&
      !isSuperAdmin
    ) {
      return;
    }
    if (
      name === "collegeId" &&
      value &&
      !canAccessCollege(value)
    ) {
      return;
    }
    if (
      name === "hostelId" &&
      value &&
      !hostels.some(
        (item) =>
          item.id === value
      )
    ) {
      return;
    }
    if (
      name === "roomId" &&
      value &&
      !rooms.some(
        (item) =>
          item.id === value
      )
    ) {
      return;
    }
    const updated = {
      ...filters,
      [name]: value,
    };
    if (name === "collegeId") {
      updated.hostelId = "";
      updated.roomId = "";
      setHostels([]);
      setRooms([]);
      if (value) {
        await fetchHostelsByCollege(
          value
        );
      }
    }
    if (name === "hostelId") {
      updated.roomId = "";
      setRooms([]);
      if (value) {
        await fetchRoomsByHostel(
          value
        );
      }
    }
    setFilters(updated);
  };
  const clearFilters = async () => {
    const next = {
      ...emptyFilters,
      collegeId:
        isSuperAdmin
          ? ""
          : scopedCollegeId,
    };
    setFilters(next);
    setRooms([]);
    if (isSuperAdmin) {
      setHostels([]);
      return;
    }
    if (isStudentRole) {
      setHostels(
        hostelData
          .slice()
          .sort((a, b) =>
            String(
              a.hostelName || ""
            ).localeCompare(
              String(
                b.hostelName || ""
              )
            )
          )
      );
      setRooms(
        roomData
          .slice()
          .sort((a, b) =>
            String(
              a.roomNumber || ""
            ).localeCompare(
              String(
                b.roomNumber || ""
              )
            )
          )
      );
      return;
    }
    if (scopedCollegeId) {
      await fetchHostelsByCollege(
        scopedCollegeId,
        scopedCollegeId
      );
    }
  };
  const refreshReports = async () => {
    if (!canView) {
      return;
    }
    if (isSuperAdmin) {
      await fetchAllReportsScoped();
      if (filters.collegeId) {
        await fetchHostelsByCollege(
          filters.collegeId
        );
        if (filters.hostelId) {
          await fetchRoomsByHostel(
            filters.hostelId
          );
        }
      }
      return;
    }
    await fetchAllReportsScoped(
      scopedCollegeId,
      scopedCollegeId
    );
    if (!isStudentRole) {
      await fetchHostelsByCollege(
        scopedCollegeId,
        scopedCollegeId
      );
      if (filters.hostelId) {
        await fetchRoomsByHostel(
          filters.hostelId
        );
      }
    }
  };
  /* ============================================================
     COMMON FILTERS
  ============================================================ */
  const isDateMatched = (
    item
  ) => {
    if (
      !filters.fromDate &&
      !filters.toDate
    ) {
      return true;
    }
    const dateValue =
      item.attendanceDate ||
      item.visitDate ||
      item.fromDate ||
      item.toDate ||
      item.menuDate ||
      item.mealDate ||
      item.joiningDate ||
      "";
    if (!dateValue) {
      return false;
    }
    if (
      filters.fromDate &&
      dateValue <
        filters.fromDate
    ) {
      return false;
    }
    if (
      filters.toDate &&
      dateValue >
        filters.toDate
    ) {
      return false;
    }
    return true;
  };
  const isCommonMatched = (
    item
  ) => {
    const collegeMatch =
      filters.collegeId
        ? item.collegeId ===
          filters.collegeId
        : true;
    const hostelMatch =
      filters.hostelId
        ? item.hostelId ===
          filters.hostelId
        : true;
    const roomMatch =
      filters.roomId
        ? item.roomId ===
          filters.roomId
        : true;
    const statusMatch =
      filters.status
        ? (
            item.status ||
            item.roomStatus ||
            item.allocationStatus ||
            ""
          ) === filters.status
        : true;
    const searchText =
      filters.searchText.toLowerCase();
    const text = `
      ${item.collegeName || ""}
      ${item.hostelName || ""}
      ${item.hostelCode || ""}
      ${item.roomNumber || ""}
      ${item.roomType || ""}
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
      roomMatch &&
      statusMatch &&
      isDateMatched(item) &&
      text.includes(searchText)
    );
  };
  const filteredHostels =
    useMemo(() => {
      return hostelData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hostelData, filters]);
  const filteredRooms =
    useMemo(() => {
      return roomData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roomData, filters]);
  const filteredAllocations =
    useMemo(() => {
      return allocationData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allocationData, filters]);
  const filteredOutpasses =
    useMemo(() => {
      return outpassData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outpassData, filters]);
  const filteredComplaints =
    useMemo(() => {
      return complaintData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [complaintData, filters]);
  const filteredVisitors =
    useMemo(() => {
      return visitorData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visitorData, filters]);
  const filteredAttendance =
    useMemo(() => {
      return attendanceData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attendanceData, filters]);
  const filteredMessMenu =
    useMemo(() => {
      return messMenuData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messMenuData, filters]);
  const filteredMessAttendance =
    useMemo(() => {
      return messAttendanceData.filter(
        isCommonMatched
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messAttendanceData, filters]);
  /* ============================================================
     STATISTICS
  ============================================================ */
  const stats = useMemo(() => {
    const totalHostels =
      filteredHostels.length;
    const totalRooms =
      filteredRooms.length;
    const totalCapacity =
      filteredRooms.reduce(
        (sum, room) =>
          sum +
          Number(
            room.capacity ||
              0
          ),
        0
      );
    const occupiedSeats =
      filteredRooms.reduce(
        (sum, room) =>
          sum +
          Number(
            room.occupiedSeats ||
              0
          ),
        0
      );
    const vacantSeats =
      totalCapacity -
      occupiedSeats;
    const activeStudents =
      filteredAllocations.filter(
        (item) =>
          item.allocationStatus ===
          "Active"
      ).length;
    const pendingOutpass =
      filteredOutpasses.filter(
        (item) =>
          item.status ===
          "Pending"
      ).length;
    const pendingComplaints =
      filteredComplaints.filter(
        (item) =>
          item.status ===
          "Pending"
      ).length;
    const visitorsInside =
      filteredVisitors.filter(
        (item) =>
          item.status ===
          "Inside"
      ).length;
    return {
      totalHostels,
      totalRooms,
      totalCapacity,
      occupiedSeats,
      vacantSeats,
      activeStudents,
      pendingOutpass,
      pendingComplaints,
      visitorsInside,
    };
  }, [
    filteredHostels,
    filteredRooms,
    filteredAllocations,
    filteredOutpasses,
    filteredComplaints,
    filteredVisitors,
  ]);
  /* ============================================================
     EXPORT
  ============================================================ */
  const getCurrentReportData = () => {
    switch (
      filters.reportType
    ) {
      case "Hostel Summary":
        return filteredHostels;
      case "Room Occupancy":
        return filteredRooms;
      case "Student Allocation":
        return filteredAllocations;
      case "Outpass Report":
        return filteredOutpasses;
      case "Complaint Report":
        return filteredComplaints;
      case "Visitor Report":
        return filteredVisitors;
      case "Attendance Report":
        return filteredAttendance;
      case "Mess Report":
        return [
          ...filteredMessMenu,
          ...filteredMessAttendance,
        ];
      default:
        return [];
    }
  };
  const exportToCSV = () => {
    if (!canExport) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    const data =
      getCurrentReportData();
    if (data.length === 0) {
      alert(
        "No data available to export"
      );
      return;
    }
    let headers = [];
    if (
      filters.reportType ===
      "Hostel Summary"
    ) {
      headers = [
        "collegeName",
        "hostelName",
        "hostelCode",
        "hostelType",
        "wardenName",
        "totalFloors",
        "totalRooms",
        "capacity",
        "occupiedSeats",
        "vacantSeats",
        "status",
        "location",
      ];
    } else if (
      filters.reportType ===
      "Room Occupancy"
    ) {
      headers = [
        "collegeName",
        "hostelName",
        "hostelCode",
        "roomNumber",
        "floorNumber",
        "roomType",
        "capacity",
        "occupiedSeats",
        "vacantSeats",
        "roomStatus",
      ];
    } else if (
      filters.reportType ===
      "Student Allocation"
    ) {
      headers = [
        "collegeName",
        "departmentName",
        "branchName",
        "studentName",
        "studentRoll",
        "studentEmail",
        "hostelName",
        "roomNumber",
        "bedNumber",
        "joiningDate",
        "allocationStatus",
      ];
    } else if (
      filters.reportType ===
      "Outpass Report"
    ) {
      headers = [
        "studentName",
        "studentRoll",
        "hostelName",
        "roomNumber",
        "requestType",
        "fromDate",
        "toDate",
        "destination",
        "status",
        "reason",
      ];
    } else if (
      filters.reportType ===
      "Complaint Report"
    ) {
      headers = [
        "studentName",
        "studentRoll",
        "hostelName",
        "roomNumber",
        "category",
        "priority",
        "complaintTitle",
        "status",
        "assignedToName",
        "expectedResolutionDate",
      ];
    } else if (
      filters.reportType ===
      "Visitor Report"
    ) {
      headers = [
        "visitorName",
        "studentName",
        "studentRoll",
        "hostelName",
        "roomNumber",
        "relation",
        "mobileNo",
        "idProofType",
        "visitDate",
        "inTime",
        "outTime",
        "status",
      ];
    } else if (
      filters.reportType ===
      "Attendance Report"
    ) {
      headers = [
        "attendanceDate",
        "attendanceType",
        "studentName",
        "studentRoll",
        "hostelName",
        "roomNumber",
        "status",
        "lateEntryTime",
        "remarks",
      ];
    } else {
      headers = [
        "collegeName",
        "hostelName",
        "studentName",
        "studentRoll",
        "mealDate",
        "menuDate",
        "mealType",
        "menuItems",
        "status",
        "remarks",
      ];
    }
    const csvRows = [];
    csvRows.push(
      headers.join(",")
    );
    data.forEach((row) => {
      const values =
        headers.map(
          (header) => {
            const value =
              row[header] ?? "";
            return `"${String(
              value
            ).replace(
              /"/g,
              '""'
            )}"`;
          }
        );
      csvRows.push(
        values.join(",")
      );
    });
    const csvContent =
      csvRows.join("\n");
    const blob = new Blob(
      [csvContent],
      {
        type: "text/csv;charset=utf-8;",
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
    link.href = url;
    link.download =
      `${filters.reportType.replaceAll(
        " ",
        "_"
      )}_Report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  /* ============================================================
     TABLE RENDERERS
  ============================================================ */
  const renderHostelSummaryTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>College</th>
          <th>Hostel</th>
          <th>Code</th>
          <th>Type</th>
          <th>Warden</th>
          <th>Floors</th>
          <th>Rooms</th>
          <th>Capacity</th>
          <th>Occupied</th>
          <th>Vacant</th>
          <th>Status</th>
          <th>Location</th>
        </tr>
      </thead>
      <tbody>
        {filteredHostels.length ===
        0 ? (
          <tr>
            <td
              colSpan="12"
              className="text-center"
            >
              No hostel record found
            </td>
          </tr>
        ) : (
          filteredHostels.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.collegeName}
                </td>
                <td>
                  {item.hostelName}
                </td>
                <td>
                  {item.hostelCode}
                </td>
                <td>
                  {item.hostelType}
                </td>
                <td>
                  {item.wardenName}
                  <br />
                  <small>
                    {item.wardenEmail}
                  </small>
                </td>
                <td>
                  {item.totalFloors}
                </td>
                <td>
                  {item.totalRooms}
                </td>
                <td>
                  {item.capacity}
                </td>
                <td>
                  {item.occupiedSeats ||
                    0}
                </td>
                <td>
                  {item.vacantSeats ??
                    item.capacity ??
                    0}
                </td>
                <td>
                  {item.status}
                </td>
                <td>
                  {item.location ||
                    "-"}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderRoomOccupancyTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>College</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Floor</th>
          <th>Type</th>
          <th>Capacity</th>
          <th>Occupied</th>
          <th>Vacant</th>
          <th>Status</th>
          <th>Facilities</th>
        </tr>
      </thead>
      <tbody>
        {filteredRooms.length ===
        0 ? (
          <tr>
            <td
              colSpan="10"
              className="text-center"
            >
              No room record found
            </td>
          </tr>
        ) : (
          filteredRooms.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.collegeName}
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber}
                </td>
                <td>
                  {item.floorNumber}
                </td>
                <td>
                  {item.roomType}
                </td>
                <td>
                  {item.capacity}
                </td>
                <td>
                  {item.occupiedSeats ||
                    0}
                </td>
                <td>
                  {item.vacantSeats ??
                    0}
                </td>
                <td>
                  {item.roomStatus}
                </td>
                <td>
                  {(item.facilities ||
                    []).length >
                  0
                    ? item.facilities.join(
                        ", "
                      )
                    : "-"}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderAllocationTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>College</th>
          <th>Department</th>
          <th>Branch</th>
          <th>Student</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Bed</th>
          <th>Joining</th>
          <th>Guardian</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {filteredAllocations.length ===
        0 ? (
          <tr>
            <td
              colSpan="10"
              className="text-center"
            >
              No allocation record found
            </td>
          </tr>
        ) : (
          filteredAllocations.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.collegeName}
                </td>
                <td>
                  {item.departmentName}
                </td>
                <td>
                  {item.branchName}
                </td>
                <td>
                  {item.studentName}
                  <br />
                  <small>
                    {item.studentRoll ||
                      "-"}
                    {item.studentEmail
                      ? ` | ${item.studentEmail}`
                      : ""}
                  </small>
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber}
                  <br />
                  <small>
                    {item.roomType}
                  </small>
                </td>
                <td>
                  {item.bedNumber}
                </td>
                <td>
                  {item.joiningDate}
                </td>
                <td>
                  {item.guardianName ||
                    "-"}
                  <br />
                  <small>
                    {item.guardianContact ||
                      ""}
                  </small>
                </td>
                <td>
                  {
                    item.allocationStatus
                  }
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderOutpassTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>Student</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Type</th>
          <th>From</th>
          <th>To</th>
          <th>Destination</th>
          <th>Parent Contact</th>
          <th>Status</th>
          <th>Reason</th>
        </tr>
      </thead>
      <tbody>
        {filteredOutpasses.length ===
        0 ? (
          <tr>
            <td
              colSpan="10"
              className="text-center"
            >
              No outpass record found
            </td>
          </tr>
        ) : (
          filteredOutpasses.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.studentName}
                  <br />
                  <small>
                    {item.studentRoll ||
                      "-"}
                    {item.studentEmail
                      ? ` | ${item.studentEmail}`
                      : ""}
                  </small>
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber ||
                    "-"}
                  <br />
                  <small>
                    {item.roomType ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.requestType}
                </td>
                <td>
                  {item.fromDate}
                  <br />
                  <small>
                    {item.fromTime ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.toDate}
                  <br />
                  <small>
                    {item.toTime ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.destination}
                </td>
                <td>
                  {item.parentContact}
                </td>
                <td>
                  {item.status}
                </td>
                <td>
                  {item.reason}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderComplaintTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>Student</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Category</th>
          <th>Priority</th>
          <th>Complaint</th>
          <th>Assigned To</th>
          <th>Expected Date</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {filteredComplaints.length ===
        0 ? (
          <tr>
            <td
              colSpan="9"
              className="text-center"
            >
              No complaint record found
            </td>
          </tr>
        ) : (
          filteredComplaints.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.studentName}
                  <br />
                  <small>
                    {item.studentRoll ||
                      "-"}
                    {item.studentEmail
                      ? ` | ${item.studentEmail}`
                      : ""}
                  </small>
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber ||
                    "-"}
                  <br />
                  <small>
                    {item.roomType ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.category}
                </td>
                <td>
                  {item.priority}
                </td>
                <td>
                  <b>
                    {
                      item.complaintTitle
                    }
                  </b>
                  <br />
                  <small>
                    {
                      item.complaintDescription
                    }
                  </small>
                </td>
                <td>
                  {item.assignedToName ||
                    "-"}
                  <br />
                  <small>
                    {item.assignedToEmail ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.expectedResolutionDate ||
                    "-"}
                </td>
                <td>
                  {item.status}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderVisitorTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>Visitor</th>
          <th>Student</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Relation</th>
          <th>Mobile</th>
          <th>ID Proof</th>
          <th>Date</th>
          <th>In / Out</th>
          <th>Purpose</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {filteredVisitors.length ===
        0 ? (
          <tr>
            <td
              colSpan="11"
              className="text-center"
            >
              No visitor record found
            </td>
          </tr>
        ) : (
          filteredVisitors.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {item.visitorName}
                </td>
                <td>
                  {item.studentName}
                  <br />
                  <small>
                    {item.studentRoll ||
                      "-"}
                    {item.studentEmail
                      ? ` | ${item.studentEmail}`
                      : ""}
                  </small>
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber ||
                    "-"}
                  <br />
                  <small>
                    {item.roomType ||
                      ""}
                  </small>
                </td>
                <td>
                  {item.relation}
                </td>
                <td>
                  {item.mobileNo}
                </td>
                <td>
                  {item.idProofType}
                  <br />
                  <small>
                    {item.idProofNo}
                  </small>
                </td>
                <td>
                  {item.visitDate}
                </td>
                <td>
                  {item.inTime ||
                    "-"}
                  <br />
                  <small>
                    {item.outTime ||
                      "Not Out"}
                  </small>
                </td>
                <td>
                  {item.purpose}
                </td>
                <td>
                  {item.status}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderAttendanceTable = () => (
    <table className="table table-bordered table-hover hostel-report-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Student</th>
          <th>Hostel</th>
          <th>Room</th>
          <th>Status</th>
          <th>Late Time</th>
          <th>Remarks</th>
        </tr>
      </thead>
      <tbody>
        {filteredAttendance.length ===
        0 ? (
          <tr>
            <td
              colSpan="8"
              className="text-center"
            >
              No attendance record found
            </td>
          </tr>
        ) : (
          filteredAttendance.map(
            (item) => (
              <tr key={item.id}>
                <td>
                  {
                    item.attendanceDate
                  }
                </td>
                <td>
                  {
                    item.attendanceType
                  }
                </td>
                <td>
                  {item.studentName}
                  <br />
                  <small>
                    {item.studentRoll ||
                      "-"}
                    {item.studentEmail
                      ? ` | ${item.studentEmail}`
                      : ""}
                  </small>
                </td>
                <td>
                  {item.hostelName}
                  <br />
                  <small>
                    {item.hostelCode}
                  </small>
                </td>
                <td>
                  {item.roomNumber}
                  <br />
                  <small>
                    {item.roomType}
                  </small>
                </td>
                <td>
                  {item.status}
                </td>
                <td>
                  {item.lateEntryTime ||
                    "-"}
                </td>
                <td>
                  {item.remarks ||
                    "-"}
                </td>
              </tr>
            )
          )
        )}
      </tbody>
    </table>
  );
  const renderMessTable = () => (
    <>
      <h6 className="mb-2">
        Mess Menu Report
      </h6>
      <table className="table table-bordered table-hover hostel-report-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>College</th>
            <th>Hostel</th>
            <th>Meal</th>
            <th>Menu Items</th>
            <th>Special Item</th>
            <th>Estimated Cost</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {filteredMessMenu.length ===
          0 ? (
            <tr>
              <td
                colSpan="8"
                className="text-center"
              >
                No mess menu found
              </td>
            </tr>
          ) : (
            filteredMessMenu.map(
              (item) => (
                <tr key={item.id}>
                  <td>
                    {item.menuDate}
                  </td>
                  <td>
                    {item.collegeName}
                  </td>
                  <td>
                    {item.hostelName}
                    <br />
                    <small>
                      {item.hostelCode}
                    </small>
                  </td>
                  <td>
                    {item.mealType}
                  </td>
                  <td>
                    {item.menuItems}
                  </td>
                  <td>
                    {item.specialItem ||
                      "-"}
                  </td>
                  <td>
                    {item.estimatedCost ||
                      0}
                  </td>
                  <td>
                    {item.status}
                  </td>
                </tr>
              )
            )
          )}
        </tbody>
      </table>
      <h6 className="mt-4 mb-2">
        Meal Attendance Report
      </h6>
      <table className="table table-bordered table-hover hostel-report-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Meal</th>
            <th>Student</th>
            <th>Hostel</th>
            <th>Room</th>
            <th>Status</th>
            <th>Extra Meal</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {filteredMessAttendance.length ===
          0 ? (
            <tr>
              <td
                colSpan="8"
                className="text-center"
              >
                No meal attendance found
              </td>
            </tr>
          ) : (
            filteredMessAttendance.map(
              (item) => (
                <tr key={item.id}>
                  <td>
                    {item.mealDate}
                  </td>
                  <td>
                    {item.mealType}
                  </td>
                  <td>
                    {item.studentName}
                    <br />
                    <small>
                      {item.studentRoll ||
                        "-"}
                      {item.studentEmail
                        ? ` | ${item.studentEmail}`
                        : ""}
                    </small>
                  </td>
                  <td>
                    {item.hostelName}
                    <br />
                    <small>
                      {item.hostelCode}
                    </small>
                  </td>
                  <td>
                    {item.roomNumber}
                    <br />
                    <small>
                      {item.roomType}
                    </small>
                  </td>
                  <td>
                    {item.status}
                  </td>
                  <td>
                    {item.extraMealCount ||
                      0}
                  </td>
                  <td>
                    {item.remarks ||
                      "-"}
                  </td>
                </tr>
              )
            )
          )}
        </tbody>
      </table>
    </>
  );
  const renderReportTable = () => {
    if (
      filters.reportType ===
      "Hostel Summary"
    ) {
      return renderHostelSummaryTable();
    }
    if (
      filters.reportType ===
      "Room Occupancy"
    ) {
      return renderRoomOccupancyTable();
    }
    if (
      filters.reportType ===
      "Student Allocation"
    ) {
      return renderAllocationTable();
    }
    if (
      filters.reportType ===
      "Outpass Report"
    ) {
      return renderOutpassTable();
    }
    if (
      filters.reportType ===
      "Complaint Report"
    ) {
      return renderComplaintTable();
    }
    if (
      filters.reportType ===
      "Visitor Report"
    ) {
      return renderVisitorTable();
    }
    if (
      filters.reportType ===
      "Attendance Report"
    ) {
      return renderAttendanceTable();
    }
    if (
      filters.reportType ===
      "Mess Report"
    ) {
      return renderMessTable();
    }
    return null;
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
              Loading Hostel Report...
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
              Hostel Report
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
    <div className="container-fluid hostel-report-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Report
          </li>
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
                    <u>
                      Hostel Report Manager
                    </u>
                  </div>
                  <div className="text-right mt-2 mt-md-0">
                    <small className="d-block">
                      Active Role:{" "}
                      <strong>
                        {activeRole || "-"}
                      </strong>
                    </small>
                    {isStudentRole && (
                      <small className="text-muted">
                        Own hostel / room / student records only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {/* =================================================
                    FILTERS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="reportType"
                      value={
                        filters.reportType
                      }
                      onChange={
                        handleFilterChange
                      }
                    >
                      {REPORT_TYPES.map(
                        (
                          type,
                          index
                        ) => (
                          <option
                            key={index}
                            value={type}
                          >
                            {type}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        name="collegeId"
                        value={
                          filters.collegeId
                        }
                        onChange={
                          handleFilterChange
                        }
                      >
                        <option value="">
                          All Colleges
                        </option>
                        {colleges.map(
                          (college) => (
                            <option
                              key={college.id}
                              value={college.id}
                            >
                              {getCollegeName(
                                college
                              )}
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
                              filters.collegeId
                          )
                            ? getCollegeName(
                                colleges.find(
                                  (college) =>
                                    college.id ===
                                    filters.collegeId
                                )
                              )
                            : loggedInUser?.collegeName ||
                              "-"
                        }
                        readOnly
                      />
                    )}
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="hostelId"
                      value={
                        filters.hostelId
                      }
                      onChange={
                        handleFilterChange
                      }
                    >
                      <option value="">
                        All Hostels
                      </option>
                      {hostels.map(
                        (hostel) => (
                          <option
                            key={hostel.id}
                            value={hostel.id}
                          >
                            {
                              hostel.hostelName
                            }{" "}
                            -{" "}
                            {
                              hostel.hostelType
                            }
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="roomId"
                      value={
                        filters.roomId
                      }
                      onChange={
                        handleFilterChange
                      }
                    >
                      <option value="">
                        All Rooms
                      </option>
                      {rooms.map(
                        (room) => (
                          <option
                            key={room.id}
                            value={room.id}
                          >
                            Room{" "}
                            {
                              room.roomNumber
                            }
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>
                <div className="row mb-3">
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      name="fromDate"
                      value={
                        filters.fromDate
                      }
                      onChange={
                        handleFilterChange
                      }
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      name="toDate"
                      value={
                        filters.toDate
                      }
                      onChange={
                        handleFilterChange
                      }
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="status"
                      value={
                        filters.status
                      }
                      onChange={
                        handleFilterChange
                      }
                    >
                      <option value="">
                        All Status
                      </option>
                      <option value="Active">
                        Active
                      </option>
                      <option value="Inactive">
                        Inactive
                      </option>
                      <option value="Available">
                        Available
                      </option>
                      <option value="Partially Occupied">
                        Partially Occupied
                      </option>
                      <option value="Full">
                        Full
                      </option>
                      <option value="Pending">
                        Pending
                      </option>
                      <option value="Approved">
                        Approved
                      </option>
                      <option value="Rejected">
                        Rejected
                      </option>
                      <option value="Resolved">
                        Resolved
                      </option>
                      <option value="Inside">
                        Inside
                      </option>
                      <option value="Checked Out">
                        Checked Out
                      </option>
                      <option value="Present">
                        Present
                      </option>
                      <option value="Absent">
                        Absent
                      </option>
                      <option value="Leave">
                        Leave
                      </option>
                      <option value="Outpass">
                        Outpass
                      </option>
                      <option value="Taken">
                        Taken
                      </option>
                      <option value="Skipped">
                        Skipped
                      </option>
                      <option value="Extra Meal">
                        Extra Meal
                      </option>
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      name="searchText"
                      placeholder="Search report data"
                      value={
                        filters.searchText
                      }
                      onChange={
                        handleFilterChange
                      }
                    />
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-secondary w-100"
                      onClick={
                        clearFilters
                      }
                    >
                      Clear
                    </button>
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={
                        refreshReports
                      }
                    >
                      ↻
                    </button>
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    {canExport ? (
                      <button
                        type="button"
                        className="btn btn-success w-100"
                        onClick={
                          exportToCSV
                        }
                      >
                        CSV
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        disabled
                        title="Export permission required"
                      >
                        CSV
                      </button>
                    )}
                  </div>
                </div>
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Hostels:</b>{" "}
                      {stats.totalHostels}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Rooms:</b>{" "}
                      {stats.totalRooms}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Occupied Seats:</b>{" "}
                      {stats.occupiedSeats}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Vacant Seats:</b>{" "}
                      {stats.vacantSeats}
                    </div>
                  </div>
                </div>
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Active Students:</b>{" "}
                      {stats.activeStudents}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Pending Outpass:</b>{" "}
                      {stats.pendingOutpass}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-danger mb-0">
                      <b>Pending Complaints:</b>{" "}
                      {stats.pendingComplaints}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Visitors Inside:</b>{" "}
                      {stats.visitorsInside}
                    </div>
                  </div>
                </div>
                {/* =================================================
                    REPORT TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading hostel report data...
                  </div>
                ) : (
                  <div className="table-responsive hostel-report-scroll">
                    {renderReportTable()}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .hostel-report-page .hostel-report-scroll {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-report-page .hostel-report-table {
          min-width: 1200px;
        }
        @media (max-width: 767px) {
          .hostel-report-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-report-page .form-control,
          .hostel-report-page .btn {
            min-width: 0;
          }
          .hostel-report-page .btn {
            white-space: normal;
          }
          .hostel-report-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-report-page .text-right {
            text-align: left !important;
          }
          .hostel-report-page .alert {
            height: 100%;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelReport;
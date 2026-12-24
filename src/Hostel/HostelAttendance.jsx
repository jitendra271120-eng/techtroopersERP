import React, { useEffect, useMemo, useState } from "react";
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
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
const ATTENDANCE_STATUS = [
  "Present",
  "Absent",
  "Leave",
  "Outpass",
  "Late Entry",
  "Medical",
];
const emptyForm = {
  collegeId: "",
  hostelId: "",
  roomId: "",
  attendanceDate: "",
  attendanceType: "Night Attendance",
  remarks: "",
};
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
export const HostelAttendance = () => {
  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE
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
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isStudentRole = activeRoleKey === "student";
  // Hostel attendance marking is an administrative workflow.
  // Student role is intentionally self-view only.
  const canManageAttendance = !isStudentRole;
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
  const [allocations, setAllocations] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [studentAttendance, setStudentAttendance] = useState({});
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterRoomId, setFilterRoomId] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  /* ============================================================
     DISPLAY HELPERS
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
            "Please login to ERP to access Hostel Attendance."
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
            "Hostel Attendance profile load error:",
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
     RESET / SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setAttendanceRecords([]);
    setScopedCollegeId("");
    setForm(emptyForm);
    setStudentAttendance({});
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterRoomId("");
    setFilterDate("");
    setFilterStatus("");
    setSearchText("");
    setDeletingId("");
  };
  const resetMarkingForm = () => {
    const collegeForForm = isSuperAdmin
      ? ""
      : scopedCollegeId;
    setForm({
      ...emptyForm,
      collegeId: collegeForForm,
      attendanceDate: getTodayDate(),
    });
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setStudentAttendance({});
    if (collegeForForm && canManageAttendance) {
      fetchHostelsByCollege(collegeForForm);
    }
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
     STUDENT SELF-SCOPE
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
  const isOwnAllocation = (allocation) => {
    if (!isStudentRole) {
      return true;
    }
    if (!allocation || !loggedInUser) {
      return false;
    }
    const identifiers =
      currentStudentIdentifiers();
    const ids = unique([
      allocation.studentId,
      allocation.studentUid,
      allocation.userId,
      allocation.uid,
    ]);
    if (
      ids.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const email = clean(
      allocation.studentEmail ||
        allocation.email
    ).toLowerCase();
    if (
      email &&
      identifiers.emails.includes(email)
    ) {
      return true;
    }
    const roll = clean(
      allocation.studentRoll ||
        allocation.rollNumber ||
        allocation.rollNo ||
        allocation.registrationNumber ||
        allocation.registrationCode ||
        allocation.enrollmentNo
    ).toLowerCase();
    return Boolean(
      roll &&
      identifiers.rolls.includes(roll)
    );
  };
  const isOwnAttendance = (record) => {
    if (!isStudentRole) {
      return true;
    }
    if (!record || !loggedInUser) {
      return false;
    }
    const identifiers =
      currentStudentIdentifiers();
    const ids = unique([
      record.studentId,
      record.studentUid,
      record.userId,
      record.uid,
    ]);
    if (
      ids.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const email = clean(
      record.studentEmail ||
        record.email
    ).toLowerCase();
    if (
      email &&
      identifiers.emails.includes(email)
    ) {
      return true;
    }
    const roll = clean(
      record.studentRoll ||
        record.rollNumber ||
        record.rollNo ||
        record.registrationNumber ||
        record.registrationCode ||
        record.enrollmentNo
    ).toLowerCase();
    return Boolean(
      roll &&
      identifiers.rolls.includes(roll)
    );
  };
  /* ============================================================
     RECORD ACCESS
  ============================================================ */
  const canAccessHostel = (
    hostel,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !hostel) {
      return false;
    }
    const targetCollegeId =
      clean(hostel.collegeId) ||
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    if (!targetCollegeId) {
      return isSuperAdmin;
    }
    return canAccessCollege(
      targetCollegeId,
      explicitScopedCollegeId
    );
  };
  const canAccessRoom = (
    room,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !room) {
      return false;
    }
    const targetCollegeId =
      clean(room.collegeId) ||
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    if (!targetCollegeId) {
      return isSuperAdmin;
    }
    return canAccessCollege(
      targetCollegeId,
      explicitScopedCollegeId
    );
  };
  const canAccessAllocation = (
    allocation,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !allocation) {
      return false;
    }
    const targetCollegeId =
      clean(allocation.collegeId) ||
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    if (
      targetCollegeId &&
      !canAccessCollege(
        targetCollegeId,
        explicitScopedCollegeId
      )
    ) {
      return false;
    }
    if (
      isStudentRole &&
      !isOwnAllocation(allocation)
    ) {
      return false;
    }
    return true;
  };
  const canAccessAttendance = (
    record,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !record) {
      return false;
    }
    const targetCollegeId =
      clean(record.collegeId) ||
      clean(explicitScopedCollegeId) ||
      clean(scopedCollegeId);
    if (
      targetCollegeId &&
      !canAccessCollege(
        targetCollegeId,
        explicitScopedCollegeId
      )
    ) {
      return false;
    }
    if (
      isStudentRole &&
      !isOwnAttendance(record)
    ) {
      return false;
    }
    return true;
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
        setFilterCollegeId("");
        setForm({
          ...emptyForm,
          attendanceDate: getTodayDate(),
        });
        await fetchAttendanceScoped({
          collegeId: "",
          hostelId: "",
          roomId: "",
          attendanceDate: "",
        });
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
      setScopedCollegeId(ownCollege.id);
      setFilterCollegeId(ownCollege.id);
      setForm({
        ...emptyForm,
        collegeId: ownCollege.id,
        attendanceDate: getTodayDate(),
      });
      await Promise.all([
        fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
        fetchAttendanceScoped(
          {
            collegeId: ownCollege.id,
            hostelId: "",
            roomId: "",
            attendanceDate: "",
          },
          ownCollege.id
        ),
      ]);
      if (isStudentRole) {
        await loadStudentOwnAllocation(
          ownCollege.id,
          ownCollege.id
        );
      }
    } catch (error) {
      console.error(
        "Hostel Attendance role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Attendance access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     HOSTELS / ROOMS / ALLOCATIONS
  ============================================================ */
  const fetchHostelsByCollege = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!collegeId || !canView) {
      setHostels([]);
      return [];
    }
    if (
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setHostels([]);
      return [];
    }
    try {
      setMasterLoading(true);
      const snap = await getDocs(
        query(
          collection(db, "hostels"),
          where("collegeId", "==", collegeId)
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((hostel) =>
          canAccessHostel(
            hostel,
            allowedCollegeOverride
          )
        )
        .sort((a, b) =>
          String(a.hostelName || "").localeCompare(
            String(b.hostelName || "")
          )
        );
      setHostels(data);
      return data;
    } catch (error) {
      console.error(
        "Hostel fetch error:",
        error
      );
      alert("Failed to load hostels");
      setHostels([]);
      return [];
    } finally {
      setMasterLoading(false);
    }
  };
  const fetchRoomsByHostel = async (
    hostelId,
    explicitHostel = null
  ) => {
    if (!hostelId || !canView) {
      setRooms([]);
      return [];
    }
    const hostel =
      explicitHostel ||
      hostels.find(
        (item) =>
          item.id === hostelId
      );
    if (!hostel || !canAccessHostel(hostel)) {
      setRooms([]);
      alert(
        "You cannot access rooms for this hostel."
      );
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "hostel_rooms"),
          where("hostelId", "==", hostelId)
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(canAccessRoom)
        .sort((a, b) =>
          String(a.roomNumber || "").localeCompare(
            String(b.roomNumber || "")
          )
        );
      setRooms(data);
      return data;
    } catch (error) {
      console.error(
        "Room fetch error:",
        error
      );
      alert("Failed to load rooms");
      setRooms([]);
      return [];
    }
  };
  const fetchAllocationsByHostel = async (
    hostelId,
    explicitHostel = null
  ) => {
    if (!hostelId || !canView) {
      setAllocations([]);
      setStudentAttendance({});
      return [];
    }
    const hostel =
      explicitHostel ||
      hostels.find(
        (item) =>
          item.id === hostelId
      );
    if (!hostel || !canAccessHostel(hostel)) {
      setAllocations([]);
      setStudentAttendance({});
      alert(
        "You cannot access allocated students for this hostel."
      );
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "hostel_allocations"),
          where("hostelId", "==", hostelId),
          where(
            "allocationStatus",
            "==",
            "Active"
          )
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(canAccessAllocation);
      setAllocations(data);
      await prepareAttendanceState(
        data,
        form.attendanceDate ||
          getTodayDate()
      );
      return data;
    } catch (error) {
      console.error(
        "Allocation fetch error:",
        error
      );
      alert(
        "Failed to load allocated students"
      );
      setAllocations([]);
      setStudentAttendance({});
      return [];
    }
  };
  const fetchAllocationsByRoom = async (
    roomId
  ) => {
    if (!roomId) {
      if (form.hostelId) {
        return fetchAllocationsByHostel(
          form.hostelId
        );
      }
      setAllocations([]);
      setStudentAttendance({});
      return [];
    }
    const room =
      rooms.find(
        (item) =>
          item.id === roomId
      );
    if (!room || !canAccessRoom(room)) {
      setAllocations([]);
      setStudentAttendance({});
      alert(
        "You cannot access allocated students for this room."
      );
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "hostel_allocations"),
          where("roomId", "==", roomId),
          where(
            "allocationStatus",
            "==",
            "Active"
          )
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(canAccessAllocation);
      setAllocations(data);
      await prepareAttendanceState(
        data,
        form.attendanceDate ||
          getTodayDate()
      );
      return data;
    } catch (error) {
      console.error(
        "Room allocation fetch error:",
        error
      );
      alert(
        "Failed to load room students"
      );
      setAllocations([]);
      setStudentAttendance({});
      return [];
    }
  };
  const loadStudentOwnAllocation = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!isStudentRole || !collegeId) {
      return null;
    }
    try {
      setMasterLoading(true);
      const snap = await getDocs(
        query(
          collection(db, "hostel_allocations"),
          where("collegeId", "==", collegeId)
        )
      );
      const ownActive = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(
          (allocation) =>
            allocation.allocationStatus === "Active"
        )
        .filter((allocation) =>
          canAccessAllocation(
            allocation,
            allowedCollegeOverride
          )
        );
      setAllocations(ownActive);
      if (ownActive.length === 0) {
        setScopeError(
          "No active hostel allocation was found for the logged-in Student."
        );
        return null;
      }
      const allocation = ownActive[0];
      const hostelData =
        await fetchHostelsByCollege(
          collegeId,
          allowedCollegeOverride
        );
      const hostel =
        hostelData.find(
          (item) =>
            item.id === allocation.hostelId
        );
      if (hostel) {
        setHostels([hostel]);
        const roomData =
          await fetchRoomsByHostel(
            allocation.hostelId,
            hostel
          );
        const ownRoom =
          roomData.find(
            (room) =>
              room.id ===
              allocation.roomId
          );
        if (ownRoom) {
          setRooms([ownRoom]);
        }
      }
      setFilterHostelId(
        allocation.hostelId || ""
      );
      setFilterRoomId(
        allocation.roomId || ""
      );
      return allocation;
    } catch (error) {
      console.error(
        "Student allocation load error:",
        error
      );
      setScopeError(
        "Unable to load the logged-in Student's hostel allocation."
      );
      setAllocations([]);
      return null;
    } finally {
      setMasterLoading(false);
    }
  };
  /* ============================================================
     ATTENDANCE FETCH
  ============================================================ */
  const fetchAttendanceScoped = async (
    {
      collegeId = "",
      hostelId = "",
      roomId = "",
      attendanceDate = "",
    } = {},
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setAttendanceRecords([]);
      return [];
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setAttendanceRecords([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (roomId) {
        snap = await getDocs(
          query(
            collection(db, "hostel_attendance"),
            where("roomId", "==", roomId)
          )
        );
      } else if (hostelId) {
        snap = await getDocs(
          query(
            collection(db, "hostel_attendance"),
            where("hostelId", "==", hostelId)
          )
        );
      } else if (collegeId) {
        snap = await getDocs(
          query(
            collection(db, "hostel_attendance"),
            where("collegeId", "==", collegeId)
          )
        );
      } else if (isSuperAdmin) {
        snap = await getDocs(
          collection(db, "hostel_attendance")
        );
      } else {
        setAttendanceRecords([]);
        return [];
      }
      let data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessAttendance(
            item,
            allowedCollegeOverride
          )
        );
      if (hostelId) {
        data = data.filter(
          (item) =>
            clean(item.hostelId) ===
            clean(hostelId)
        );
      }
      if (roomId) {
        data = data.filter(
          (item) =>
            clean(item.roomId) ===
            clean(roomId)
        );
      }
      if (attendanceDate) {
        data = data.filter(
          (item) =>
            clean(item.attendanceDate) ===
            clean(attendanceDate)
        );
      }
      data.sort((a, b) =>
        String(
          b.attendanceDate || ""
        ).localeCompare(
          String(
            a.attendanceDate || ""
          )
        )
      );
      setAttendanceRecords(data);
      return data;
    } catch (error) {
      console.error(
        "Attendance fetch error:",
        error
      );
      alert(
        "Failed to load attendance records"
      );
      setAttendanceRecords([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     ATTENDANCE STATE FOR MARKING
  ============================================================ */
  const fetchExistingAttendanceForDate = async (
    attendanceDate,
    allocationData = allocations
  ) => {
    if (
      !attendanceDate ||
      !form.collegeId ||
      !canAccessCollege(form.collegeId)
    ) {
      return [];
    }
    const snap = await getDocs(
      query(
        collection(db, "hostel_attendance"),
        where(
          "collegeId",
          "==",
          form.collegeId
        )
      )
    );
    const allocationIds =
      new Set(
        (allocationData || []).map(
          (item) => item.id
        )
      );
    return snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((item) =>
        canAccessAttendance(item)
      )
      .filter(
        (item) =>
          clean(item.attendanceDate) ===
          clean(attendanceDate)
      )
      .filter((item) =>
        allocationIds.has(
          item.allocationId
        )
      );
  };
  const prepareAttendanceState = async (
    allocationData,
    attendanceDate =
      form.attendanceDate ||
      getTodayDate()
  ) => {
    if (
      !canManageAttendance ||
      !form.collegeId ||
      !attendanceDate
    ) {
      setStudentAttendance({});
      return;
    }
    try {
      const existingRecords =
        await fetchExistingAttendanceForDate(
          attendanceDate,
          allocationData
        );
      const state = {};
      allocationData.forEach(
        (student) => {
          const existing =
            existingRecords.find(
              (record) =>
                record.allocationId ===
                student.id
            );
          state[student.id] = {
            attendanceId:
              existing?.id || "",
            status:
              existing?.status ||
              "Present",
            lateEntryTime:
              existing?.lateEntryTime ||
              "",
            remarks:
              existing?.remarks || "",
          };
        }
      );
      setStudentAttendance(state);
    } catch (error) {
      console.error(
        "Attendance state preparation error:",
        error
      );
      alert(
        "Failed to load existing attendance for selected date"
      );
      setStudentAttendance({});
    }
  };
  const rowCanWrite = (
    allocationId
  ) => {
    if (!canManageAttendance) {
      return false;
    }
    const attendanceId =
      studentAttendance[
        allocationId
      ]?.attendanceId;
    return attendanceId
      ? canEdit
      : canAdd;
  };
  /* ============================================================
     FORM HANDLERS
  ============================================================ */
  const handleCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      collegeId,
      hostelId: "",
      roomId: "",
      attendanceDate:
        previous.attendanceDate ||
        getTodayDate(),
    }));
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setStudentAttendance({});
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
  };
  const handleHostelChange = async (
    event
  ) => {
    const hostelId =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      hostelId,
      roomId: "",
      attendanceDate:
        previous.attendanceDate ||
        getTodayDate(),
    }));
    setRooms([]);
    setAllocations([]);
    setStudentAttendance({});
    if (hostelId) {
      const hostel =
        hostels.find(
          (item) =>
            item.id === hostelId
        );
      await Promise.all([
        fetchRoomsByHostel(
          hostelId,
          hostel
        ),
        fetchAllocationsByHostel(
          hostelId,
          hostel
        ),
      ]);
    }
  };
  const handleRoomChange = async (
    event
  ) => {
    const roomId =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      roomId,
      attendanceDate:
        previous.attendanceDate ||
        getTodayDate(),
    }));
    await fetchAllocationsByRoom(
      roomId
    );
  };
  const handleAttendanceDateChange = async (
    event
  ) => {
    const attendanceDate =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      attendanceDate,
    }));
    if (
      allocations.length > 0 &&
      attendanceDate
    ) {
      await prepareAttendanceState(
        allocations,
        attendanceDate
      );
    } else {
      setStudentAttendance({});
    }
  };
  const handleAttendanceChange = (
    allocationId,
    field,
    value
  ) => {
    if (!rowCanWrite(allocationId)) {
      return;
    }
    setStudentAttendance(
      (previous) => ({
        ...previous,
        [allocationId]: {
          ...previous[
            allocationId
          ],
          [field]: value,
        },
      })
    );
  };
  const markAll = (status) => {
    if (!canManageAttendance) {
      return;
    }
    const updated = {
      ...studentAttendance,
    };
    allocations.forEach(
      (student) => {
        if (!rowCanWrite(student.id)) {
          return;
        }
        updated[student.id] = {
          ...updated[student.id],
          status,
          lateEntryTime:
            status === "Late Entry"
              ? updated[student.id]
                  ?.lateEntryTime ||
                ""
              : "",
          remarks:
            updated[student.id]
              ?.remarks || "",
        };
      }
    );
    setStudentAttendance(updated);
  };
  /* ============================================================
     VALIDATION
  ============================================================ */
  const validateForm = () => {
    if (!form.collegeId) {
      alert("Please select college");
      return false;
    }
    if (!canAccessCollege(form.collegeId)) {
      alert(
        "You cannot manage hostel attendance for another college."
      );
      return false;
    }
    if (!form.hostelId) {
      alert("Please select hostel");
      return false;
    }
    const hostel =
      hostels.find(
        (item) =>
          item.id ===
          form.hostelId
      );
    if (
      !hostel ||
      !canAccessHostel(hostel)
    ) {
      alert(
        "The selected hostel is outside your permitted scope."
      );
      return false;
    }
    if (!form.attendanceDate) {
      alert(
        "Please select attendance date"
      );
      return false;
    }
    if (allocations.length === 0) {
      alert(
        "No active allocated students found"
      );
      return false;
    }
    const invalidAllocation =
      allocations.find(
        (allocation) =>
          !canAccessAllocation(
            allocation
          )
      );
    if (invalidAllocation) {
      alert(
        "One or more students are outside your permitted scope."
      );
      return false;
    }
    return true;
  };
  const checkDuplicateAttendance = async (
    allocationId,
    attendanceDate
  ) => {
    const snap = await getDocs(
      query(
        collection(db, "hostel_attendance"),
        where(
          "allocationId",
          "==",
          allocationId
        ),
        where(
          "attendanceDate",
          "==",
          attendanceDate
        )
      )
    );
    if (snap.empty) {
      return null;
    }
    const record = {
      id: snap.docs[0].id,
      ...snap.docs[0].data(),
    };
    if (!canAccessAttendance(record)) {
      throw new Error(
        "Existing attendance record is outside your permitted scope."
      );
    }
    return record;
  };
  /* ============================================================
     SAVE ATTENDANCE
  ============================================================ */
  const handleSaveAttendance = async (
    event
  ) => {
    event.preventDefault();
    if (!canManageAttendance) {
      alert(
        "Student role has read-only access to Hostel Attendance."
      );
      return;
    }
    if (!canAdd && !canEdit) {
      alert(
        "You do not have Add or Edit permission."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const college =
        colleges.find(
          (item) =>
            item.id ===
            form.collegeId
        );
      const hostel =
        hostels.find(
          (item) =>
            item.id ===
            form.hostelId
        );
      const selectedRoom =
        rooms.find(
          (item) =>
            item.id ===
            form.roomId
        );
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      for (const allocation of allocations) {
        if (
          !canAccessAllocation(
            allocation
          )
        ) {
          skippedCount += 1;
          continue;
        }
        const attendance =
          studentAttendance[
            allocation.id
          ] || {};
        const status =
          attendance.status ||
          "Present";
        const existing =
          await checkDuplicateAttendance(
            allocation.id,
            form.attendanceDate
          );
        if (existing && !canEdit) {
          skippedCount += 1;
          continue;
        }
        if (!existing && !canAdd) {
          skippedCount += 1;
          continue;
        }
        const payload = {
          collegeId:
            form.collegeId,
          collegeName:
            getCollegeName(
              college
            ),
          hostelId:
            form.hostelId,
          hostelName:
            hostel?.hostelName ||
            allocation?.hostelName ||
            "",
          hostelCode:
            hostel?.hostelCode ||
            allocation?.hostelCode ||
            "",
          roomId:
            allocation.roomId ||
            form.roomId ||
            "",
          roomNumber:
            allocation.roomNumber ||
            selectedRoom?.roomNumber ||
            "",
          roomType:
            allocation.roomType ||
            selectedRoom?.roomType ||
            "",
          allocationId:
            allocation.id,
          studentId:
            allocation.studentId ||
            "",
          studentName:
            allocation.studentName ||
            "",
          studentEmail:
            allocation.studentEmail ||
            "",
          studentMobile:
            allocation.studentMobile ||
            "",
          studentRoll:
            allocation.studentRoll ||
            "",
          departmentId:
            allocation.departmentId ||
            "",
          departmentName:
            allocation.departmentName ||
            "",
          branchId:
            allocation.branchId ||
            "",
          branchName:
            allocation.branchName ||
            "",
          attendanceDate:
            form.attendanceDate,
          attendanceType:
            form.attendanceType,
          status,
          lateEntryTime:
            status === "Late Entry"
              ? attendance.lateEntryTime ||
                ""
              : "",
          remarks:
            attendance.remarks ||
            form.remarks ||
            "",
          updatedAt:
            serverTimestamp(),
        };
        if (existing) {
          await updateDoc(
            doc(
              db,
              "hostel_attendance",
              existing.id
            ),
            payload
          );
          updatedCount += 1;
        } else {
          await addDoc(
            collection(
              db,
              "hostel_attendance"
            ),
            {
              ...payload,
              createdAt:
                serverTimestamp(),
            }
          );
          createdCount += 1;
        }
      }
      if (
        createdCount === 0 &&
        updatedCount === 0
      ) {
        alert(
          "No attendance row could be saved with your current Add/Edit permissions."
        );
      } else {
        alert(
          `Hostel attendance saved successfully. Added: ${createdCount}, Updated: ${updatedCount}${
            skippedCount
              ? `, Skipped: ${skippedCount}`
              : ""
          }`
        );
      }
      await refreshRecords();
      await prepareAttendanceState(
        allocations,
        form.attendanceDate
      );
    } catch (error) {
      console.error(
        "Attendance save error:",
        error
      );
      alert(
        "Failed to save attendance: " +
          error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     FILTER HANDLERS
  ============================================================ */
  const handleFilterCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId =
      event.target.value;
    setFilterCollegeId(collegeId);
    setFilterHostelId("");
    setFilterRoomId("");
    setFilterDate("");
    setFilterStatus("");
    setSearchText("");
    setHostels([]);
    setRooms([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
    await fetchAttendanceScoped({
      collegeId,
      hostelId: "",
      roomId: "",
      attendanceDate: "",
    });
  };
  const handleFilterHostelChange = async (
    event
  ) => {
    const hostelId =
      event.target.value;
    setFilterHostelId(hostelId);
    setFilterRoomId("");
    setFilterDate("");
    setFilterStatus("");
    setRooms([]);
    if (hostelId) {
      const hostel =
        hostels.find(
          (item) =>
            item.id === hostelId
        );
      if (
        !hostel ||
        !canAccessHostel(hostel)
      ) {
        return;
      }
      await fetchRoomsByHostel(
        hostelId,
        hostel
      );
    }
    await fetchAttendanceScoped({
      collegeId:
        filterCollegeId,
      hostelId,
      roomId: "",
      attendanceDate: "",
    });
  };
  const handleFilterRoomChange = async (
    event
  ) => {
    const roomId =
      event.target.value;
    setFilterRoomId(roomId);
    setFilterDate("");
    setFilterStatus("");
    await fetchAttendanceScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      roomId,
      attendanceDate: "",
    });
  };
  const handleFilterDateChange = async (
    event
  ) => {
    const attendanceDate =
      event.target.value;
    setFilterDate(
      attendanceDate
    );
    await fetchAttendanceScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      roomId:
        filterRoomId,
      attendanceDate,
    });
  };
  const refreshRecords = async () => {
    await fetchAttendanceScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      roomId:
        filterRoomId,
      attendanceDate:
        filterDate,
    });
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (
    item
  ) => {
    if (!canManageAttendance) {
      alert(
        "Student role has read-only access to Hostel Attendance."
      );
      return;
    }
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (
      !item ||
      !canAccessAttendance(item)
    ) {
      alert(
        "You cannot delete this attendance record."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this attendance record?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(item.id);
      await deleteDoc(
        doc(
          db,
          "hostel_attendance",
          item.id
        )
      );
      alert(
        "Attendance deleted successfully"
      );
      await refreshRecords();
      if (
        allocations.some(
          (allocation) =>
            allocation.id ===
            item.allocationId
        )
      ) {
        await prepareAttendanceState(
          allocations,
          form.attendanceDate ||
            getTodayDate()
        );
      }
    } catch (error) {
      console.error(
        "Attendance delete error:",
        error
      );
      alert(
        "Failed to delete attendance"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredAttendanceRecords =
    useMemo(() => {
      return attendanceRecords.filter(
        (item) => {
          if (
            !canAccessAttendance(
              item
            )
          ) {
            return false;
          }
          const statusMatch =
            filterStatus
              ? item.status ===
                filterStatus
              : true;
          const text = `
            ${item.collegeName || ""}
            ${item.departmentName || ""}
            ${item.branchName || ""}
            ${item.studentName || ""}
            ${item.studentRoll || ""}
            ${item.studentEmail || ""}
            ${item.hostelName || ""}
            ${item.hostelCode || ""}
            ${item.roomNumber || ""}
            ${item.attendanceDate || ""}
            ${item.attendanceType || ""}
            ${item.status || ""}
            ${item.remarks || ""}
          `.toLowerCase();
          return (
            statusMatch &&
            text.includes(
              searchText.toLowerCase()
            )
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      attendanceRecords,
      searchText,
      filterStatus,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);
  const stats = useMemo(() => {
    return {
      total:
        attendanceRecords.length,
      present:
        attendanceRecords.filter(
          (item) =>
            item.status ===
            "Present"
        ).length,
      absent:
        attendanceRecords.filter(
          (item) =>
            item.status ===
            "Absent"
        ).length,
      leave:
        attendanceRecords.filter(
          (item) =>
            item.status ===
            "Leave"
        ).length,
      outpass:
        attendanceRecords.filter(
          (item) =>
            item.status ===
            "Outpass"
        ).length,
    };
  }, [attendanceRecords]);
  const actionableRows =
    useMemo(() => {
      if (!canManageAttendance) {
        return 0;
      }
      return allocations.filter(
        (allocation) =>
          rowCanWrite(
            allocation.id
          )
      ).length;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      allocations,
      studentAttendance,
      canAdd,
      canEdit,
      canManageAttendance,
    ]);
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
              Loading Hostel Attendance...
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
              Hostel Attendance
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
    <div className="container-fluid hostel-attendance-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Attendance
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
                      Hostel Attendance Manager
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
                        Own attendance records only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {canManageAttendance &&
                (canAdd || canEdit) ? (
                  <form
                    onSubmit={
                      handleSaveAttendance
                    }
                  >
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        {isSuperAdmin ? (
                          <select
                            className="form-control defineDrop"
                            name="collegeId"
                            required
                            value={form.collegeId}
                            onChange={
                              handleCollegeChange
                            }
                          >
                            <option value="">
                              Select College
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
                                  form.collegeId
                              )
                                ? getCollegeName(
                                    colleges.find(
                                      (college) =>
                                        college.id ===
                                        form.collegeId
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
                          required
                          value={form.hostelId}
                          onChange={
                            handleHostelChange
                          }
                          disabled={
                            !form.collegeId ||
                            masterLoading
                          }
                        >
                          <option value="">
                            Select Hostel
                          </option>
                          {hostels.map(
                            (hostel) => (
                              <option
                                key={hostel.id}
                                value={hostel.id}
                              >
                                {hostel.hostelName} -{" "}
                                {hostel.hostelType}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="roomId"
                          value={form.roomId}
                          onChange={
                            handleRoomChange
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
                                {room.roomNumber}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="date"
                          className="form-control"
                          name="attendanceDate"
                          required
                          value={
                            form.attendanceDate
                          }
                          onChange={
                            handleAttendanceDateChange
                          }
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="attendanceType"
                          value={
                            form.attendanceType
                          }
                          onChange={(event) =>
                            setForm(
                              (previous) => ({
                                ...previous,
                                attendanceType:
                                  event.target
                                    .value,
                              })
                            )
                          }
                        >
                          <option value="Night Attendance">
                            Night Attendance
                          </option>
                          <option value="Morning Attendance">
                            Morning Attendance
                          </option>
                          <option value="Special Checking">
                            Special Checking
                          </option>
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="remarks"
                          placeholder="Common Remarks"
                          value={form.remarks}
                          onChange={(event) =>
                            setForm(
                              (previous) => ({
                                ...previous,
                                remarks:
                                  event.target
                                    .value,
                              })
                            )
                          }
                        />
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <button
                          type="button"
                          className="btn btn-success w-100"
                          onClick={() =>
                            markAll(
                              "Present"
                            )
                          }
                          disabled={
                            actionableRows === 0
                          }
                        >
                          All Present
                        </button>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <button
                          type="button"
                          className="btn btn-warning w-100"
                          onClick={() =>
                            markAll(
                              "Absent"
                            )
                          }
                          disabled={
                            actionableRows === 0
                          }
                        >
                          All Absent
                        </button>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <button
                          className="btn btn-primary w-100 defineButton"
                          disabled={
                            saving ||
                            actionableRows === 0
                          }
                        >
                          {saving
                            ? "Saving..."
                            : "Save Attendance"}
                        </button>
                      </div>
                    </div>
                    <div className="table-responsive mb-4">
                      <table className="table table-bordered table-hover hostel-attendance-marking-table">
                        <thead>
                          <tr>
                            <th>Student</th>
                            <th>Hostel</th>
                            <th>Room</th>
                            <th>Bed</th>
                            <th>Status</th>
                            <th>
                              Late Entry Time
                            </th>
                            <th>Remarks</th>
                            <th>Permission</th>
                          </tr>
                        </thead>
                        <tbody>
                          {allocations.length ===
                          0 ? (
                            <tr>
                              <td
                                colSpan="8"
                                className="text-center"
                              >
                                Select hostel to load active allocated students
                              </td>
                            </tr>
                          ) : (
                            allocations.map(
                              (student) => {
                                const rowState =
                                  studentAttendance[
                                    student.id
                                  ] || {};
                                const writable =
                                  rowCanWrite(
                                    student.id
                                  );
                                const actionLabel =
                                  rowState.attendanceId
                                    ? canEdit
                                      ? "Edit"
                                      : "Read only"
                                    : canAdd
                                      ? "Add"
                                      : "Read only";
                                return (
                                  <tr
                                    key={
                                      student.id
                                    }
                                  >
                                    <td>
                                      {
                                        student.studentName
                                      }
                                      <br />
                                      <small>
                                        {student.studentRoll ||
                                          "-"}
                                        {student.studentEmail
                                          ? ` | ${student.studentEmail}`
                                          : ""}
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        student.hostelName
                                      }
                                      <br />
                                      <small>
                                        {
                                          student.hostelCode
                                        }
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        student.roomNumber
                                      }
                                      <br />
                                      <small>
                                        {
                                          student.roomType
                                        }
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        student.bedNumber
                                      }
                                    </td>
                                    <td>
                                      <select
                                        className="form-control"
                                        value={
                                          rowState.status ||
                                          "Present"
                                        }
                                        disabled={
                                          !writable
                                        }
                                        onChange={(
                                          event
                                        ) =>
                                          handleAttendanceChange(
                                            student.id,
                                            "status",
                                            event
                                              .target
                                              .value
                                          )
                                        }
                                      >
                                        {ATTENDANCE_STATUS.map(
                                          (
                                            status,
                                            index
                                          ) => (
                                            <option
                                              key={
                                                index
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
                                    </td>
                                    <td>
                                      <input
                                        type="time"
                                        className="form-control"
                                        value={
                                          rowState.lateEntryTime ||
                                          ""
                                        }
                                        disabled={
                                          !writable ||
                                          rowState.status !==
                                            "Late Entry"
                                        }
                                        onChange={(
                                          event
                                        ) =>
                                          handleAttendanceChange(
                                            student.id,
                                            "lateEntryTime",
                                            event
                                              .target
                                              .value
                                          )
                                        }
                                      />
                                    </td>
                                    <td>
                                      <input
                                        className="form-control"
                                        placeholder="Remarks"
                                        value={
                                          rowState.remarks ||
                                          ""
                                        }
                                        disabled={
                                          !writable
                                        }
                                        onChange={(
                                          event
                                        ) =>
                                          handleAttendanceChange(
                                            student.id,
                                            "remarks",
                                            event
                                              .target
                                              .value
                                          )
                                        }
                                      />
                                    </td>
                                    <td>
                                      <small
                                        className={
                                          writable
                                            ? "text-success"
                                            : "text-muted"
                                        }
                                      >
                                        {
                                          actionLabel
                                        }
                                      </small>
                                    </td>
                                  </tr>
                                );
                              }
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  </form>
                ) : (
                  <div className="alert alert-info">
                    {isStudentRole
                      ? "Student role has read-only access and can see only the student's own hostel attendance records."
                      : "You have view-only access. Attendance marking is disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 col-lg-2 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Records:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 col-lg-2 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Present:</b>{" "}
                      {stats.present}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 col-lg-2 mb-2">
                    <div className="alert alert-danger mb-0">
                      <b>Absent:</b>{" "}
                      {stats.absent}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 col-lg-2 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Leave:</b>{" "}
                      {stats.leave}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 col-lg-2 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Outpass:</b>{" "}
                      {stats.outpass}
                    </div>
                  </div>
                </div>
                {/* =================================================
                    FILTERS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-3 col-lg-2 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={
                          filterCollegeId
                        }
                        onChange={
                          handleFilterCollegeChange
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
                              filterCollegeId
                          )
                            ? getCollegeName(
                                colleges.find(
                                  (college) =>
                                    college.id ===
                                    filterCollegeId
                                )
                              )
                            : loggedInUser?.collegeName ||
                              "-"
                        }
                        readOnly
                      />
                    )}
                  </div>
                  <div className="col-12 col-md-3 col-lg-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterHostelId}
                      onChange={
                        handleFilterHostelChange
                      }
                      disabled={
                        isStudentRole &&
                        hostels.length <= 1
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
                            {hostel.hostelName}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 col-lg-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterRoomId}
                      onChange={
                        handleFilterRoomChange
                      }
                      disabled={
                        isStudentRole &&
                        rooms.length <= 1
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
                            {room.roomNumber}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 col-lg-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={filterDate}
                      onChange={
                        handleFilterDateChange
                      }
                    />
                  </div>
                  <div className="col-12 col-md-3 col-lg-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterStatus}
                      onChange={(event) =>
                        setFilterStatus(
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        All Status
                      </option>
                      {ATTENDANCE_STATUS.map(
                        (status, index) => (
                          <option
                            key={index}
                            value={status}
                          >
                            {status}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 col-lg-1 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-3 col-lg-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={refreshRecords}
                    >
                      ↻
                    </button>
                  </div>
                </div>
                {/* =================================================
                    RECORD TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading attendance records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover hostel-attendance-record-table">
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
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAttendanceRecords.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="9"
                              className="text-center"
                            >
                              No attendance record found
                            </td>
                          </tr>
                        ) : (
                          filteredAttendanceRecords.map(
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
                                <td>
                                  {canManageAttendance &&
                                  canDelete ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-danger"
                                      disabled={
                                        deletingId ===
                                        item.id
                                      }
                                      onClick={() =>
                                        handleDelete(
                                          item
                                        )
                                      }
                                    >
                                      {deletingId ===
                                      item.id
                                        ? "..."
                                        : "🗑"}
                                    </button>
                                  ) : (
                                    <span className="text-muted small">
                                      View only
                                    </span>
                                  )}
                                </td>
                              </tr>
                            )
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
      <style>{`
        .hostel-attendance-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-attendance-page .hostel-attendance-marking-table {
          min-width: 1200px;
        }
        .hostel-attendance-page .hostel-attendance-record-table {
          min-width: 1200px;
        }
        @media (max-width: 767px) {
          .hostel-attendance-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-attendance-page .form-control,
          .hostel-attendance-page .btn {
            min-width: 0;
          }
          .hostel-attendance-page .btn {
            white-space: normal;
          }
          .hostel-attendance-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-attendance-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelAttendance;
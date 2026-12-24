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
const MEAL_TYPES = ["Breakfast", "Lunch", "Snacks", "Dinner"];
const MENU_STATUS = ["Active", "Inactive"];
const ATTENDANCE_STATUS = ["Taken", "Skipped", "Extra Meal"];
const emptyMenuForm = {
  collegeId: "",
  hostelId: "",
  menuDate: "",
  mealType: "Breakfast",
  menuItems: "",
  specialItem: "",
  estimatedCost: "",
  status: "Active",
  remarks: "",
};
const emptyAttendanceForm = {
  collegeId: "",
  hostelId: "",
  roomId: "",
  mealDate: "",
  mealType: "Breakfast",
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
export const MessManagement = () => {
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
  // Mess Menu creation/editing and Meal Attendance marking are
  // administrative workflows. Student role is self-view only.
  const canManageMess = !isStudentRole;
  /* ============================================================
     AUTH / ROLE SCOPE
  ============================================================ */
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [studentAllocation, setStudentAllocation] = useState(null);
  /* ============================================================
     ORIGINAL PAGE STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [menus, setMenus] = useState([]);
  const [mealRecords, setMealRecords] = useState([]);
  const [menuForm, setMenuForm] = useState(emptyMenuForm);
  const [attendanceForm, setAttendanceForm] = useState(emptyAttendanceForm);
  const [studentMeals, setStudentMeals] = useState({});
  const [editMenuId, setEditMenuId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterMealType, setFilterMealType] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [searchText, setSearchText] = useState("");
  const [activeTab, setActiveTab] = useState("menu");
  const [loading, setLoading] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [savingMenu, setSavingMenu] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [deletingMenuId, setDeletingMenuId] = useState("");
  const [deletingMealId, setDeletingMealId] = useState("");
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
            "Please login to ERP to access Mess Management."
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
            "Mess Management profile load error:",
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
  useEffect(() => {
    if ((!canEdit || !canManageMess) && editMenuId) {
      resetMenuForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canManageMess, editMenuId]);
  /* ============================================================
     RESET / SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setMenus([]);
    setMealRecords([]);
    setScopedCollegeId("");
    setStudentAllocation(null);
    setMenuForm(emptyMenuForm);
    setAttendanceForm(emptyAttendanceForm);
    setStudentMeals({});
    setEditMenuId(null);
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterMealType("");
    setFilterDate("");
    setSearchText("");
    setActiveTab("menu");
    setDeletingMenuId("");
    setDeletingMealId("");
  };
  const resetMenuForm = () => {
    const collegeForForm = isSuperAdmin
      ? ""
      : scopedCollegeId;
    setMenuForm({
      ...emptyMenuForm,
      collegeId: collegeForForm,
      menuDate: getTodayDate(),
    });
    setEditMenuId(null);
    if (collegeForForm && canManageMess) {
      fetchHostelsByCollege(collegeForForm);
    }
  };
  const resetAttendanceForm = () => {
    const collegeForForm = isSuperAdmin
      ? ""
      : scopedCollegeId;
    setAttendanceForm({
      ...emptyAttendanceForm,
      collegeId: collegeForForm,
      mealDate: getTodayDate(),
    });
    setRooms([]);
    setAllocations([]);
    setStudentMeals({});
    if (collegeForForm && canManageMess) {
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
  const isOwnMealRecord = (record) => {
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
  const canAccessMenu = (
    item,
    explicitScopedCollegeId = "",
    explicitStudentHostelId = ""
  ) => {
    if (!canView || !item) {
      return false;
    }
    const targetCollegeId =
      clean(item.collegeId) ||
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
    if (isStudentRole) {
      const ownHostelId =
        clean(explicitStudentHostelId) ||
        clean(studentAllocation?.hostelId);
      if (!ownHostelId) {
        return false;
      }
      return (
        clean(item.hostelId) ===
        ownHostelId
      );
    }
    return true;
  };
  const canAccessMealRecord = (
    item,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView || !item) {
      return false;
    }
    const targetCollegeId =
      clean(item.collegeId) ||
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
      !isOwnMealRecord(item)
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
        setMenuForm({
          ...emptyMenuForm,
          menuDate: getTodayDate(),
        });
        setAttendanceForm({
          ...emptyAttendanceForm,
          mealDate: getTodayDate(),
        });
        await Promise.all([
          fetchMenusScoped(),
          fetchMealRecordsScoped(),
        ]);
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
      setMenuForm({
        ...emptyMenuForm,
        collegeId: ownCollege.id,
        menuDate: getTodayDate(),
      });
      setAttendanceForm({
        ...emptyAttendanceForm,
        collegeId: ownCollege.id,
        mealDate: getTodayDate(),
      });
      const hostelData =
        await fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        );
      if (isStudentRole) {
        const ownAllocation =
          await loadStudentOwnAllocation(
            ownCollege.id,
            ownCollege.id,
            hostelData
          );
        const ownHostelId =
          ownAllocation?.hostelId || "";
        setFilterHostelId(ownHostelId);
        await Promise.all([
          fetchMenusScoped(
            ownCollege.id,
            ownCollege.id,
            ownHostelId
          ),
          fetchMealRecordsScoped(
            ownCollege.id,
            ownCollege.id
          ),
        ]);
        return;
      }
      await Promise.all([
        fetchMenusScoped(
          ownCollege.id,
          ownCollege.id
        ),
        fetchMealRecordsScoped(
          ownCollege.id,
          ownCollege.id
        ),
      ]);
    } catch (error) {
      console.error(
        "Mess Management role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Mess Management access."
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
      setStudentMeals({});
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
      setStudentMeals({});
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
      if (canManageMess) {
        await prepareMealState(
          data,
          attendanceForm.mealDate ||
            getTodayDate(),
          attendanceForm.mealType ||
            "Breakfast"
        );
      }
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
      setStudentMeals({});
      return [];
    }
  };
  const fetchAllocationsByRoom = async (
    roomId
  ) => {
    if (!roomId) {
      if (attendanceForm.hostelId) {
        return fetchAllocationsByHostel(
          attendanceForm.hostelId
        );
      }
      setAllocations([]);
      setStudentMeals({});
      return [];
    }
    const room =
      rooms.find(
        (item) =>
          item.id === roomId
      );
    if (!room || !canAccessRoom(room)) {
      setAllocations([]);
      setStudentMeals({});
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
      if (canManageMess) {
        await prepareMealState(
          data,
          attendanceForm.mealDate ||
            getTodayDate(),
          attendanceForm.mealType ||
            "Breakfast"
        );
      }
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
      setStudentMeals({});
      return [];
    }
  };
  const loadStudentOwnAllocation = async (
    collegeId,
    allowedCollegeOverride = "",
    knownHostels = null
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
        setStudentAllocation(null);
        setScopeError(
          "No active hostel allocation was found for the logged-in Student."
        );
        return null;
      }
      const allocation = ownActive[0];
      setStudentAllocation(
        allocation
      );
      const hostelData =
        knownHostels ||
        (await fetchHostelsByCollege(
          collegeId,
          allowedCollegeOverride
        ));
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
      return allocation;
    } catch (error) {
      console.error(
        "Student allocation load error:",
        error
      );
      setStudentAllocation(null);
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
     MESS MENU FETCH
  ============================================================ */
  const fetchMenusScoped = async (
    collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = "",
    explicitStudentHostelId = ""
  ) => {
    if (!canView) {
      setMenus([]);
      return [];
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setMenus([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (collegeId) {
        snap = await getDocs(
          query(
            collection(
              db,
              "hostel_mess_menu"
            ),
            where(
              "collegeId",
              "==",
              collegeId
            )
          )
        );
      } else if (isSuperAdmin) {
        snap = await getDocs(
          collection(
            db,
            "hostel_mess_menu"
          )
        );
      } else {
        setMenus([]);
        return [];
      }
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessMenu(
            item,
            allowedCollegeOverride,
            explicitStudentHostelId
          )
        );
      setMenus(data);
      return data;
    } catch (error) {
      console.error(
        "Menu fetch error:",
        error
      );
      alert("Failed to load mess menu");
      setMenus([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     MEAL RECORD FETCH
  ============================================================ */
  const fetchMealRecordsScoped = async (
    collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setMealRecords([]);
      return [];
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setMealRecords([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (collegeId) {
        snap = await getDocs(
          query(
            collection(
              db,
              "hostel_mess_attendance"
            ),
            where(
              "collegeId",
              "==",
              collegeId
            )
          )
        );
      } else if (isSuperAdmin) {
        snap = await getDocs(
          collection(
            db,
            "hostel_mess_attendance"
          )
        );
      } else {
        setMealRecords([]);
        return [];
      }
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessMealRecord(
            item,
            allowedCollegeOverride
          )
        );
      setMealRecords(data);
      return data;
    } catch (error) {
      console.error(
        "Meal attendance fetch error:",
        error
      );
      alert(
        "Failed to load meal records"
      );
      setMealRecords([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  const refreshMessData = async () => {
    const collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId;
    const ownHostelId =
      isStudentRole
        ? studentAllocation?.hostelId ||
          ""
        : "";
    await Promise.all([
      fetchMenusScoped(
        collegeId,
        scopedCollegeId,
        ownHostelId
      ),
      fetchMealRecordsScoped(
        collegeId,
        scopedCollegeId
      ),
    ]);
  };
  /* ============================================================
     FORM HANDLERS
  ============================================================ */
  const handleMenuCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId =
      event.target.value;
    setMenuForm((previous) => ({
      ...previous,
      collegeId,
      hostelId: "",
    }));
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
  };
  const handleAttendanceCollegeChange = async (
    event
  ) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId =
      event.target.value;
    setAttendanceForm(
      (previous) => ({
        ...previous,
        collegeId,
        hostelId: "",
        roomId: "",
        mealDate:
          previous.mealDate ||
          getTodayDate(),
      })
    );
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setStudentMeals({});
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
  };
  const handleAttendanceHostelChange = async (
    event
  ) => {
    const hostelId =
      event.target.value;
    setAttendanceForm(
      (previous) => ({
        ...previous,
        hostelId,
        roomId: "",
        mealDate:
          previous.mealDate ||
          getTodayDate(),
      })
    );
    setRooms([]);
    setAllocations([]);
    setStudentMeals({});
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
  const handleAttendanceRoomChange = async (
    event
  ) => {
    const roomId =
      event.target.value;
    setAttendanceForm(
      (previous) => ({
        ...previous,
        roomId,
        mealDate:
          previous.mealDate ||
          getTodayDate(),
      })
    );
    await fetchAllocationsByRoom(
      roomId
    );
  };
  const handleMenuChange = (
    event
  ) => {
    setMenuForm((previous) => ({
      ...previous,
      [event.target.name]:
        event.target.value,
    }));
  };
  const handleAttendanceChange = (
    event
  ) => {
    setAttendanceForm(
      (previous) => ({
        ...previous,
        [event.target.name]:
          event.target.value,
      })
    );
  };
  /* ============================================================
     MEAL STATE / ADD-EDIT ROW PERMISSION
  ============================================================ */
  const fetchExistingMealRecords = async (
    allocationData,
    mealDate,
    mealType
  ) => {
    if (
      !attendanceForm.collegeId ||
      !mealDate ||
      !mealType ||
      !canAccessCollege(
        attendanceForm.collegeId
      )
    ) {
      return [];
    }
    const snap = await getDocs(
      query(
        collection(
          db,
          "hostel_mess_attendance"
        ),
        where(
          "collegeId",
          "==",
          attendanceForm.collegeId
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
      .filter(canAccessMealRecord)
      .filter(
        (item) =>
          clean(item.mealDate) ===
            clean(mealDate) &&
          clean(item.mealType) ===
            clean(mealType)
      )
      .filter((item) =>
        allocationIds.has(
          item.allocationId
        )
      );
  };
  const prepareMealState = async (
    allocationData,
    mealDate =
      attendanceForm.mealDate ||
      getTodayDate(),
    mealType =
      attendanceForm.mealType ||
      "Breakfast"
  ) => {
    if (
      !canManageMess ||
      !attendanceForm.collegeId ||
      !mealDate ||
      !mealType
    ) {
      setStudentMeals({});
      return;
    }
    try {
      const existingRecords =
        await fetchExistingMealRecords(
          allocationData,
          mealDate,
          mealType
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
            recordId:
              existing?.id || "",
            status:
              existing?.status ||
              "Taken",
            extraMealCount:
              existing?.extraMealCount ||
              0,
            remarks:
              existing?.remarks || "",
          };
        }
      );
      setStudentMeals(state);
    } catch (error) {
      console.error(
        "Meal state preparation error:",
        error
      );
      alert(
        "Failed to load existing meal attendance"
      );
      setStudentMeals({});
    }
  };
  const mealRowCanWrite = (
    allocationId
  ) => {
    if (!canManageMess) {
      return false;
    }
    const recordId =
      studentMeals[
        allocationId
      ]?.recordId;
    return recordId
      ? canEdit
      : canAdd;
  };
  const handleMealDateChange = async (
    event
  ) => {
    const mealDate =
      event.target.value;
    setAttendanceForm(
      (previous) => ({
        ...previous,
        mealDate,
      })
    );
    if (
      allocations.length > 0 &&
      mealDate
    ) {
      await prepareMealState(
        allocations,
        mealDate,
        attendanceForm.mealType ||
          "Breakfast"
      );
    } else {
      setStudentMeals({});
    }
  };
  const handleMealTypeChange = async (
    event
  ) => {
    const mealType =
      event.target.value;
    setAttendanceForm(
      (previous) => ({
        ...previous,
        mealType,
      })
    );
    if (
      allocations.length > 0 &&
      mealType
    ) {
      await prepareMealState(
        allocations,
        attendanceForm.mealDate ||
          getTodayDate(),
        mealType
      );
    } else {
      setStudentMeals({});
    }
  };
  const handleStudentMealChange = (
    allocationId,
    field,
    value
  ) => {
    if (
      !mealRowCanWrite(
        allocationId
      )
    ) {
      return;
    }
    setStudentMeals(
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
  const markAllMeals = (
    status
  ) => {
    if (!canManageMess) {
      return;
    }
    const updated = {
      ...studentMeals,
    };
    allocations.forEach(
      (student) => {
        if (
          !mealRowCanWrite(
            student.id
          )
        ) {
          return;
        }
        updated[student.id] = {
          ...updated[student.id],
          status,
          extraMealCount:
            status === "Extra Meal"
              ? Number(
                  updated[student.id]
                    ?.extraMealCount ||
                    1
                )
              : 0,
          remarks:
            updated[student.id]
              ?.remarks || "",
        };
      }
    );
    setStudentMeals(updated);
  };
  /* ============================================================
     VALIDATION
  ============================================================ */
  const validateMenuForm = () => {
    if (!menuForm.collegeId) {
      alert("Please select college");
      return false;
    }
    if (
      !canAccessCollege(
        menuForm.collegeId
      )
    ) {
      alert(
        "You cannot manage mess menu for another college."
      );
      return false;
    }
    if (!menuForm.hostelId) {
      alert("Please select hostel");
      return false;
    }
    const hostel =
      hostels.find(
        (item) =>
          item.id ===
          menuForm.hostelId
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
    if (
      hostel.collegeId &&
      clean(hostel.collegeId) !==
        clean(menuForm.collegeId)
    ) {
      alert(
        "Selected hostel does not belong to the selected college."
      );
      return false;
    }
    if (!menuForm.menuDate) {
      alert(
        "Please select menu date"
      );
      return false;
    }
    if (!menuForm.mealType) {
      alert(
        "Please select meal type"
      );
      return false;
    }
    if (!menuForm.menuItems.trim()) {
      alert(
        "Please enter menu items"
      );
      return false;
    }
    return true;
  };
  const validateAttendanceForm = () => {
    if (!attendanceForm.collegeId) {
      alert("Please select college");
      return false;
    }
    if (
      !canAccessCollege(
        attendanceForm.collegeId
      )
    ) {
      alert(
        "You cannot manage meal attendance for another college."
      );
      return false;
    }
    if (!attendanceForm.hostelId) {
      alert("Please select hostel");
      return false;
    }
    const hostel =
      hostels.find(
        (item) =>
          item.id ===
          attendanceForm.hostelId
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
    if (!attendanceForm.mealDate) {
      alert(
        "Please select meal date"
      );
      return false;
    }
    if (!attendanceForm.mealType) {
      alert(
        "Please select meal type"
      );
      return false;
    }
    if (allocations.length === 0) {
      alert(
        "No active hostel students found"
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
  /* ============================================================
     DUPLICATE CHECKS
  ============================================================ */
  const checkDuplicateMenu = async () => {
    const snap = await getDocs(
      query(
        collection(
          db,
          "hostel_mess_menu"
        ),
        where(
          "hostelId",
          "==",
          menuForm.hostelId
        ),
        where(
          "menuDate",
          "==",
          menuForm.menuDate
        ),
        where(
          "mealType",
          "==",
          menuForm.mealType
        )
      )
    );
    const duplicate =
      snap.docs.find(
        (item) =>
          item.id !== editMenuId
      );
    if (!duplicate) {
      return false;
    }
    const record = {
      id: duplicate.id,
      ...duplicate.data(),
    };
    if (!canAccessMenu(record)) {
      throw new Error(
        "Duplicate menu exists outside your permitted scope."
      );
    }
    return true;
  };
  const checkDuplicateMealRecord = async (
    allocationId,
    mealDate,
    mealType
  ) => {
    const snap = await getDocs(
      query(
        collection(
          db,
          "hostel_mess_attendance"
        ),
        where(
          "allocationId",
          "==",
          allocationId
        ),
        where(
          "mealDate",
          "==",
          mealDate
        ),
        where(
          "mealType",
          "==",
          mealType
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
    if (
      !canAccessMealRecord(
        record
      )
    ) {
      throw new Error(
        "Existing meal record is outside your permitted scope."
      );
    }
    return record;
  };
  /* ============================================================
     SAVE MENU
  ============================================================ */
  const handleSaveMenu = async (
    event
  ) => {
    event.preventDefault();
    if (!canManageMess) {
      alert(
        "Student role has read-only access to Mess Management."
      );
      return;
    }
    if (
      editMenuId
        ? !canEdit
        : !canAdd
    ) {
      alert(
        editMenuId
          ? "You do not have Edit permission."
          : "You do not have Add permission."
      );
      return;
    }
    const oldRecord =
      editMenuId
        ? menus.find(
            (item) =>
              item.id === editMenuId
          )
        : null;
    if (
      oldRecord &&
      !canAccessMenu(oldRecord)
    ) {
      alert(
        "You cannot update this menu."
      );
      return;
    }
    if (!validateMenuForm()) {
      return;
    }
    try {
      setSavingMenu(true);
      const duplicate =
        await checkDuplicateMenu();
      if (duplicate) {
        alert(
          "Menu already exists for this hostel, date and meal type"
        );
        return;
      }
      const college =
        colleges.find(
          (item) =>
            item.id ===
            menuForm.collegeId
        );
      const hostel =
        hostels.find(
          (item) =>
            item.id ===
            menuForm.hostelId
        );
      const payload = {
        ...menuForm,
        menuItems:
          menuForm.menuItems.trim(),
        specialItem:
          menuForm.specialItem ||
          "",
        estimatedCost:
          Number(
            menuForm.estimatedCost ||
              0
          ),
        collegeName:
          getCollegeName(
            college
          ),
        hostelName:
          hostel?.hostelName ||
          oldRecord?.hostelName ||
          "",
        hostelCode:
          hostel?.hostelCode ||
          oldRecord?.hostelCode ||
          "",
        updatedAt:
          serverTimestamp(),
      };
      if (editMenuId) {
        await updateDoc(
          doc(
            db,
            "hostel_mess_menu",
            editMenuId
          ),
          payload
        );
        alert(
          "Mess menu updated successfully"
        );
      } else {
        await addDoc(
          collection(
            db,
            "hostel_mess_menu"
          ),
          {
            ...payload,
            createdAt:
              serverTimestamp(),
          }
        );
        alert(
          "Mess menu added successfully"
        );
      }
      resetMenuForm();
      await refreshMessData();
    } catch (error) {
      console.error(
        "Menu save error:",
        error
      );
      alert(
        "Failed to save menu: " +
          error.message
      );
    } finally {
      setSavingMenu(false);
    }
  };
  /* ============================================================
     EDIT / DELETE MENU
  ============================================================ */
  const handleEditMenu = async (
    item
  ) => {
    if (!canManageMess) {
      alert(
        "Student role has read-only access to Mess Management."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (
      !item ||
      !canAccessMenu(item)
    ) {
      alert(
        "You cannot edit this menu."
      );
      return;
    }
    const hostelData =
      await fetchHostelsByCollege(
        item.collegeId
      );
    const hostel =
      hostelData.find(
        (record) =>
          record.id ===
          item.hostelId
      );
    if (!hostel) {
      alert(
        "The menu hostel is outside your permitted scope."
      );
      return;
    }
    setEditMenuId(item.id);
    setMenuForm({
      collegeId:
        item.collegeId || "",
      hostelId:
        item.hostelId || "",
      menuDate:
        item.menuDate || "",
      mealType:
        item.mealType ||
        "Breakfast",
      menuItems:
        item.menuItems || "",
      specialItem:
        item.specialItem || "",
      estimatedCost:
        item.estimatedCost || "",
      status:
        item.status || "Active",
      remarks:
        item.remarks || "",
    });
    setActiveTab("menu");
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  const handleDeleteMenu = async (
    item
  ) => {
    if (!canManageMess) {
      alert(
        "Student role has read-only access to Mess Management."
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
      !canAccessMenu(item)
    ) {
      alert(
        "You cannot delete this menu."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this mess menu?"
      )
    ) {
      return;
    }
    try {
      setDeletingMenuId(
        item.id
      );
      await deleteDoc(
        doc(
          db,
          "hostel_mess_menu",
          item.id
        )
      );
      alert(
        "Mess menu deleted successfully"
      );
      if (
        editMenuId === item.id
      ) {
        resetMenuForm();
      }
      await refreshMessData();
    } catch (error) {
      console.error(
        "Menu delete error:",
        error
      );
      alert(
        "Failed to delete menu"
      );
    } finally {
      setDeletingMenuId("");
    }
  };
  /* ============================================================
     SAVE MEAL ATTENDANCE
  ============================================================ */
  const handleSaveMealAttendance = async (
    event
  ) => {
    event.preventDefault();
    if (!canManageMess) {
      alert(
        "Student role has read-only access to Mess Management."
      );
      return;
    }
    if (!canAdd && !canEdit) {
      alert(
        "You do not have Add or Edit permission."
      );
      return;
    }
    if (
      !validateAttendanceForm()
    ) {
      return;
    }
    try {
      setSavingAttendance(true);
      const college =
        colleges.find(
          (item) =>
            item.id ===
            attendanceForm.collegeId
        );
      const hostel =
        hostels.find(
          (item) =>
            item.id ===
            attendanceForm.hostelId
        );
      const selectedRoom =
        rooms.find(
          (item) =>
            item.id ===
            attendanceForm.roomId
        );
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      for (
        const allocation of allocations
      ) {
        if (
          !canAccessAllocation(
            allocation
          )
        ) {
          skippedCount += 1;
          continue;
        }
        const meal =
          studentMeals[
            allocation.id
          ] || {};
        const status =
          meal.status || "Taken";
        const existing =
          await checkDuplicateMealRecord(
            allocation.id,
            attendanceForm.mealDate,
            attendanceForm.mealType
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
            attendanceForm.collegeId,
          collegeName:
            getCollegeName(
              college
            ),
          hostelId:
            attendanceForm.hostelId,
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
            attendanceForm.roomId ||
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
          mealDate:
            attendanceForm.mealDate,
          mealType:
            attendanceForm.mealType,
          status,
          extraMealCount:
            status === "Extra Meal"
              ? Number(
                  meal.extraMealCount ||
                    1
                )
              : 0,
          remarks:
            meal.remarks ||
            attendanceForm.remarks ||
            "",
          updatedAt:
            serverTimestamp(),
        };
        if (existing) {
          await updateDoc(
            doc(
              db,
              "hostel_mess_attendance",
              existing.id
            ),
            payload
          );
          updatedCount += 1;
        } else {
          await addDoc(
            collection(
              db,
              "hostel_mess_attendance"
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
          "No meal row could be saved with your current Add/Edit permissions."
        );
      } else {
        alert(
          `Meal attendance saved successfully. Added: ${createdCount}, Updated: ${updatedCount}${
            skippedCount
              ? `, Skipped: ${skippedCount}`
              : ""
          }`
        );
      }
      await fetchMealRecordsScoped(
        isSuperAdmin
          ? ""
          : scopedCollegeId,
        scopedCollegeId
      );
      await prepareMealState(
        allocations,
        attendanceForm.mealDate,
        attendanceForm.mealType
      );
    } catch (error) {
      console.error(
        "Meal attendance save error:",
        error
      );
      alert(
        "Failed to save meal attendance: " +
          error.message
      );
    } finally {
      setSavingAttendance(false);
    }
  };
  /* ============================================================
     DELETE MEAL RECORD
  ============================================================ */
  const handleDeleteMealRecord = async (
    item
  ) => {
    if (!canManageMess) {
      alert(
        "Student role has read-only access to Mess Management."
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
      !canAccessMealRecord(item)
    ) {
      alert(
        "You cannot delete this meal record."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this meal record?"
      )
    ) {
      return;
    }
    try {
      setDeletingMealId(
        item.id
      );
      await deleteDoc(
        doc(
          db,
          "hostel_mess_attendance",
          item.id
        )
      );
      alert(
        "Meal record deleted successfully"
      );
      await fetchMealRecordsScoped(
        isSuperAdmin
          ? ""
          : scopedCollegeId,
        scopedCollegeId
      );
      if (
        allocations.some(
          (allocation) =>
            allocation.id ===
            item.allocationId
        )
      ) {
        await prepareMealState(
          allocations,
          attendanceForm.mealDate ||
            getTodayDate(),
          attendanceForm.mealType ||
            "Breakfast"
        );
      }
    } catch (error) {
      console.error(
        "Meal record delete error:",
        error
      );
      alert(
        "Failed to delete meal record"
      );
    } finally {
      setDeletingMealId("");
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
    setFilterCollegeId(
      collegeId
    );
    setFilterHostelId("");
    setFilterMealType("");
    setFilterDate("");
    setSearchText("");
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
  };
  const handleFilterHostelChange = (
    event
  ) => {
    const hostelId =
      event.target.value;
    if (isStudentRole) {
      const ownHostelId =
        studentAllocation?.hostelId ||
        "";
      if (
        hostelId &&
        clean(hostelId) !==
          clean(ownHostelId)
      ) {
        return;
      }
    }
    setFilterHostelId(
      hostelId
    );
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredMenus =
    useMemo(() => {
      return menus.filter(
        (item) => {
          if (
            !canAccessMenu(item)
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
                filterHostelId
              : true;
          const mealMatch =
            filterMealType
              ? item.mealType ===
                filterMealType
              : true;
          const dateMatch =
            filterDate
              ? item.menuDate ===
                filterDate
              : true;
          const text = `
            ${item.collegeName || ""}
            ${item.hostelName || ""}
            ${item.hostelCode || ""}
            ${item.mealType || ""}
            ${item.menuItems || ""}
            ${item.specialItem || ""}
            ${item.status || ""}
            ${item.remarks || ""}
          `.toLowerCase();
          return (
            collegeMatch &&
            hostelMatch &&
            mealMatch &&
            dateMatch &&
            text.includes(
              searchText.toLowerCase()
            )
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      menus,
      filterCollegeId,
      filterHostelId,
      filterMealType,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      studentAllocation?.id,
    ]);
  const filteredMealRecords =
    useMemo(() => {
      return mealRecords.filter(
        (item) => {
          if (
            !canAccessMealRecord(
              item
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
                filterHostelId
              : true;
          const mealMatch =
            filterMealType
              ? item.mealType ===
                filterMealType
              : true;
          const dateMatch =
            filterDate
              ? item.mealDate ===
                filterDate
              : true;
          const text = `
            ${item.collegeName || ""}
            ${item.hostelName || ""}
            ${item.hostelCode || ""}
            ${item.studentName || ""}
            ${item.studentRoll || ""}
            ${item.studentEmail || ""}
            ${item.roomNumber || ""}
            ${item.mealType || ""}
            ${item.status || ""}
            ${item.remarks || ""}
          `.toLowerCase();
          return (
            collegeMatch &&
            hostelMatch &&
            mealMatch &&
            dateMatch &&
            text.includes(
              searchText.toLowerCase()
            )
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      mealRecords,
      filterCollegeId,
      filterHostelId,
      filterMealType,
      filterDate,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);
  const stats = useMemo(() => {
    return {
      totalMenus:
        filteredMenus.length,
      totalMeals:
        filteredMealRecords.length,
      taken:
        filteredMealRecords.filter(
          (item) =>
            item.status === "Taken"
        ).length,
      skipped:
        filteredMealRecords.filter(
          (item) =>
            item.status === "Skipped"
        ).length,
      extra:
        filteredMealRecords.filter(
          (item) =>
            item.status ===
            "Extra Meal"
        ).length,
    };
  }, [
    filteredMenus,
    filteredMealRecords,
  ]);
  const actionableMealRows =
    useMemo(() => {
      if (!canManageMess) {
        return 0;
      }
      return allocations.filter(
        (allocation) =>
          mealRowCanWrite(
            allocation.id
          )
      ).length;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      allocations,
      studentMeals,
      canAdd,
      canEdit,
      canManageMess,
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
              Loading Mess Management...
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
              Mess Management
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
    <div className="container-fluid mess-management-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Mess Management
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
                      Mess Management Manager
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
                        Own hostel menu and own meal records only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {/* =================================================
                    TABS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    <button
                      type="button"
                      className={
                        activeTab === "menu"
                          ? "btn btn-primary w-100 defineButton"
                          : "btn btn-secondary w-100"
                      }
                      onClick={() =>
                        setActiveTab(
                          "menu"
                        )
                      }
                    >
                      Mess Menu
                    </button>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <button
                      type="button"
                      className={
                        activeTab === "attendance"
                          ? "btn btn-primary w-100 defineButton"
                          : "btn btn-secondary w-100"
                      }
                      onClick={() =>
                        setActiveTab(
                          "attendance"
                        )
                      }
                    >
                      Meal Attendance
                    </button>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <button
                      type="button"
                      className={
                        activeTab === "records"
                          ? "btn btn-primary w-100 defineButton"
                          : "btn btn-secondary w-100"
                      }
                      onClick={() =>
                        setActiveTab(
                          "records"
                        )
                      }
                    >
                      Mess Records
                    </button>
                  </div>
                </div>
                {/* =================================================
                    MENU FORM
                ================================================= */}
                {activeTab === "menu" &&
                  (canManageMess &&
                  (canAdd ||
                    (canEdit &&
                      editMenuId)) ? (
                    <form
                      onSubmit={
                        handleSaveMenu
                      }
                    >
                      <div className="row mb-3">
                        <div className="col-12 col-md-3 mb-2">
                          {isSuperAdmin ? (
                            <select
                              className="form-control defineDrop"
                              name="collegeId"
                              required
                              value={
                                menuForm.collegeId
                              }
                              onChange={
                                handleMenuCollegeChange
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
                                    menuForm.collegeId
                                )
                                  ? getCollegeName(
                                      colleges.find(
                                        (
                                          college
                                        ) =>
                                          college.id ===
                                          menuForm.collegeId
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
                            value={
                              menuForm.hostelId
                            }
                            onChange={
                              handleMenuChange
                            }
                          >
                            <option value="">
                              Select Hostel
                            </option>
                            {hostels.map(
                              (hostel) => (
                                <option
                                  key={
                                    hostel.id
                                  }
                                  value={
                                    hostel.id
                                  }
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
                          <input
                            type="date"
                            className="form-control"
                            name="menuDate"
                            required
                            value={
                              menuForm.menuDate
                            }
                            onChange={
                              handleMenuChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <select
                            className="form-control defineDrop"
                            name="mealType"
                            value={
                              menuForm.mealType
                            }
                            onChange={
                              handleMenuChange
                            }
                          >
                            {MEAL_TYPES.map(
                              (
                                meal,
                                index
                              ) => (
                                <option
                                  key={
                                    index
                                  }
                                  value={
                                    meal
                                  }
                                >
                                  {meal}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="row mb-3">
                        <div className="col-12 col-md-3 mb-2">
                          <input
                            className="form-control"
                            name="menuItems"
                            placeholder="Menu Items"
                            required
                            value={
                              menuForm.menuItems
                            }
                            onChange={
                              handleMenuChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <input
                            className="form-control"
                            name="specialItem"
                            placeholder="Special Item"
                            value={
                              menuForm.specialItem
                            }
                            onChange={
                              handleMenuChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <input
                            type="number"
                            className="form-control"
                            name="estimatedCost"
                            placeholder="Estimated Cost"
                            value={
                              menuForm.estimatedCost
                            }
                            onChange={
                              handleMenuChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <select
                            className="form-control"
                            name="status"
                            value={
                              menuForm.status
                            }
                            onChange={
                              handleMenuChange
                            }
                          >
                            {MENU_STATUS.map(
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
                                  {status}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="row mb-4">
                        <div className="col-12 col-md-9 mb-2">
                          <input
                            className="form-control"
                            name="remarks"
                            placeholder="Remarks"
                            value={
                              menuForm.remarks
                            }
                            onChange={
                              handleMenuChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={
                              savingMenu
                            }
                          >
                            {savingMenu
                              ? "Saving..."
                              : editMenuId
                                ? "Update Menu"
                                : "Add Menu"}
                          </button>
                        </div>
                      </div>
                      {editMenuId &&
                        canEdit && (
                          <div className="row mb-4">
                            <div className="col-12 col-md-3 mb-2">
                              <button
                                type="button"
                                className="btn btn-secondary w-100"
                                onClick={
                                  resetMenuForm
                                }
                              >
                                Cancel Edit
                              </button>
                            </div>
                          </div>
                        )}
                    </form>
                  ) : (
                    <div className="alert alert-info">
                      {isStudentRole
                        ? "Student role can view only the menu of the student's own active hostel. Menu management is read-only."
                        : canEdit
                          ? "Use Edit from the menu table to modify an existing Mess Menu."
                          : "You have view-only access. Mess Menu creation and editing are disabled."}
                    </div>
                  ))}
                {/* =================================================
                    MEAL ATTENDANCE FORM
                ================================================= */}
                {activeTab ===
                  "attendance" &&
                  (canManageMess &&
                  (canAdd ||
                    canEdit) ? (
                    <form
                      onSubmit={
                        handleSaveMealAttendance
                      }
                    >
                      <div className="row mb-3">
                        <div className="col-12 col-md-3 mb-2">
                          {isSuperAdmin ? (
                            <select
                              className="form-control defineDrop"
                              name="collegeId"
                              required
                              value={
                                attendanceForm.collegeId
                              }
                              onChange={
                                handleAttendanceCollegeChange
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
                                    attendanceForm.collegeId
                                )
                                  ? getCollegeName(
                                      colleges.find(
                                        (
                                          college
                                        ) =>
                                          college.id ===
                                          attendanceForm.collegeId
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
                            value={
                              attendanceForm.hostelId
                            }
                            onChange={
                              handleAttendanceHostelChange
                            }
                            disabled={
                              masterLoading
                            }
                          >
                            <option value="">
                              Select Hostel
                            </option>
                            {hostels.map(
                              (hostel) => (
                                <option
                                  key={
                                    hostel.id
                                  }
                                  value={
                                    hostel.id
                                  }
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
                              attendanceForm.roomId
                            }
                            onChange={
                              handleAttendanceRoomChange
                            }
                          >
                            <option value="">
                              All Rooms
                            </option>
                            {rooms.map(
                              (room) => (
                                <option
                                  key={
                                    room.id
                                  }
                                  value={
                                    room.id
                                  }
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
                        <div className="col-12 col-md-3 mb-2">
                          <input
                            type="date"
                            className="form-control"
                            name="mealDate"
                            required
                            value={
                              attendanceForm.mealDate
                            }
                            onChange={
                              handleMealDateChange
                            }
                          />
                        </div>
                      </div>
                      <div className="row mb-3">
                        <div className="col-12 col-md-3 mb-2">
                          <select
                            className="form-control defineDrop"
                            name="mealType"
                            value={
                              attendanceForm.mealType
                            }
                            onChange={
                              handleMealTypeChange
                            }
                          >
                            {MEAL_TYPES.map(
                              (
                                meal,
                                index
                              ) => (
                                <option
                                  key={
                                    index
                                  }
                                  value={
                                    meal
                                  }
                                >
                                  {meal}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                        <div className="col-12 col-md-3 mb-2">
                          <input
                            className="form-control"
                            name="remarks"
                            placeholder="Common Remarks"
                            value={
                              attendanceForm.remarks
                            }
                            onChange={
                              handleAttendanceChange
                            }
                          />
                        </div>
                        <div className="col-12 col-md-2 mb-2">
                          <button
                            type="button"
                            className="btn btn-success w-100"
                            onClick={() =>
                              markAllMeals(
                                "Taken"
                              )
                            }
                            disabled={
                              actionableMealRows ===
                              0
                            }
                          >
                            All Taken
                          </button>
                        </div>
                        <div className="col-12 col-md-2 mb-2">
                          <button
                            type="button"
                            className="btn btn-warning w-100"
                            onClick={() =>
                              markAllMeals(
                                "Skipped"
                              )
                            }
                            disabled={
                              actionableMealRows ===
                              0
                            }
                          >
                            All Skipped
                          </button>
                        </div>
                        <div className="col-12 col-md-2 mb-2">
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={
                              savingAttendance ||
                              actionableMealRows ===
                                0
                            }
                          >
                            {savingAttendance
                              ? "Saving..."
                              : "Save Meals"}
                          </button>
                        </div>
                      </div>
                      <div className="table-responsive mb-4">
                        <table className="table table-bordered table-hover mess-meal-marking-table">
                          <thead>
                            <tr>
                              <th>
                                Student
                              </th>
                              <th>
                                Hostel
                              </th>
                              <th>
                                Room
                              </th>
                              <th>
                                Bed
                              </th>
                              <th>
                                Status
                              </th>
                              <th>
                                Extra Meal Count
                              </th>
                              <th>
                                Remarks
                              </th>
                              <th>
                                Permission
                              </th>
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
                                  Select hostel to load active hostel students
                                </td>
                              </tr>
                            ) : (
                              allocations.map(
                                (
                                  student
                                ) => {
                                  const rowState =
                                    studentMeals[
                                      student.id
                                    ] ||
                                    {};
                                  const writable =
                                    mealRowCanWrite(
                                      student.id
                                    );
                                  const actionLabel =
                                    rowState.recordId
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
                                            "Taken"
                                          }
                                          disabled={
                                            !writable
                                          }
                                          onChange={(
                                            event
                                          ) =>
                                            handleStudentMealChange(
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
                                          type="number"
                                          min="0"
                                          className="form-control"
                                          value={
                                            rowState.extraMealCount ||
                                            0
                                          }
                                          disabled={
                                            !writable ||
                                            rowState.status !==
                                              "Extra Meal"
                                          }
                                          onChange={(
                                            event
                                          ) =>
                                            handleStudentMealChange(
                                              student.id,
                                              "extraMealCount",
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
                                            handleStudentMealChange(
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
                        ? "Student role can view only the student's own meal records. Meal attendance marking is read-only."
                        : "You have view-only access. Meal attendance marking is disabled."}
                    </div>
                  ))}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Menus:</b>{" "}
                      {stats.totalMenus}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Meal Taken:</b>{" "}
                      {stats.taken}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Skipped:</b>{" "}
                      {stats.skipped}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Extra Meals:</b>{" "}
                      {stats.extra}
                    </div>
                  </div>
                </div>
                {/* =================================================
                    FILTERS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-2 mb-2">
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
                  <div className="col-12 col-md-2 mb-2">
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
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={
                        filterMealType
                      }
                      onChange={(event) =>
                        setFilterMealType(
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        All Meals
                      </option>
                      {MEAL_TYPES.map(
                        (
                          meal,
                          index
                        ) => (
                          <option
                            key={index}
                            value={meal}
                          >
                            {meal}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={filterDate}
                      onChange={(event) =>
                        setFilterDate(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search menu, student, room"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={
                        refreshMessData
                      }
                    >
                      ↻
                    </button>
                  </div>
                </div>
                {/* =================================================
                    MENU TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading mess records...
                  </div>
                ) : (
                  <>
                    {(activeTab === "menu" ||
                      activeTab ===
                        "records") && (
                      <div className="table-responsive mb-4">
                        <table className="table table-bordered table-hover mess-menu-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>
                                College
                              </th>
                              <th>
                                Hostel
                              </th>
                              <th>Meal</th>
                              <th>
                                Menu Items
                              </th>
                              <th>
                                Special Item
                              </th>
                              <th>
                                Estimated Cost
                              </th>
                              <th>
                                Status
                              </th>
                              <th>
                                Remarks
                              </th>
                              <th>
                                Action
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredMenus.length ===
                            0 ? (
                              <tr>
                                <td
                                  colSpan="10"
                                  className="text-center"
                                >
                                  No menu record found
                                </td>
                              </tr>
                            ) : (
                              filteredMenus.map(
                                (
                                  item
                                ) => (
                                  <tr
                                    key={
                                      item.id
                                    }
                                  >
                                    <td>
                                      {
                                        item.menuDate
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.collegeName
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.hostelName
                                      }
                                      <br />
                                      <small>
                                        {
                                          item.hostelCode
                                        }
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        item.mealType
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.menuItems
                                      }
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
                                      {
                                        item.status
                                      }
                                    </td>
                                    <td>
                                      {item.remarks ||
                                        "-"}
                                    </td>
                                    <td>
                                      <div className="d-flex flex-wrap mess-management-actions">
                                        {canManageMess &&
                                          canEdit && (
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-warning mr-2 mb-1"
                                              onClick={() =>
                                                handleEditMenu(
                                                  item
                                                )
                                              }
                                            >
                                              ✏️
                                            </button>
                                          )}
                                        {canManageMess &&
                                          canDelete && (
                                            <button
                                              type="button"
                                              className="btn btn-sm btn-danger mb-1"
                                              disabled={
                                                deletingMenuId ===
                                                item.id
                                              }
                                              onClick={() =>
                                                handleDeleteMenu(
                                                  item
                                                )
                                              }
                                            >
                                              {deletingMenuId ===
                                              item.id
                                                ? "..."
                                                : "🗑"}
                                            </button>
                                          )}
                                        {(!canManageMess ||
                                          (!canEdit &&
                                            !canDelete)) && (
                                          <span className="text-muted small">
                                            View only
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
                    {/* =============================================
                        MEAL RECORD TABLE
                    ============================================= */}
                    {(activeTab ===
                      "attendance" ||
                      activeTab ===
                        "records") && (
                      <div className="table-responsive">
                        <table className="table table-bordered table-hover mess-record-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Meal</th>
                              <th>
                                Student
                              </th>
                              <th>
                                Hostel
                              </th>
                              <th>
                                Room
                              </th>
                              <th>
                                Status
                              </th>
                              <th>
                                Extra Meal
                              </th>
                              <th>
                                Remarks
                              </th>
                              <th>
                                Action
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredMealRecords.length ===
                            0 ? (
                              <tr>
                                <td
                                  colSpan="9"
                                  className="text-center"
                                >
                                  No meal attendance record found
                                </td>
                              </tr>
                            ) : (
                              filteredMealRecords.map(
                                (
                                  item
                                ) => (
                                  <tr
                                    key={
                                      item.id
                                    }
                                  >
                                    <td>
                                      {
                                        item.mealDate
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.mealType
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.studentName
                                      }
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
                                      {
                                        item.hostelName
                                      }
                                      <br />
                                      <small>
                                        {
                                          item.hostelCode
                                        }
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        item.roomNumber
                                      }
                                      <br />
                                      <small>
                                        {
                                          item.roomType
                                        }
                                      </small>
                                    </td>
                                    <td>
                                      {
                                        item.status
                                      }
                                    </td>
                                    <td>
                                      {item.extraMealCount ||
                                        0}
                                    </td>
                                    <td>
                                      {item.remarks ||
                                        "-"}
                                    </td>
                                    <td>
                                      {canManageMess &&
                                      canDelete ? (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger"
                                          disabled={
                                            deletingMealId ===
                                            item.id
                                          }
                                          onClick={() =>
                                            handleDeleteMealRecord(
                                              item
                                            )
                                          }
                                        >
                                          {deletingMealId ===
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
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .mess-management-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .mess-management-page .mess-meal-marking-table {
          min-width: 1200px;
        }
        .mess-management-page .mess-menu-table {
          min-width: 1350px;
        }
        .mess-management-page .mess-record-table {
          min-width: 1250px;
        }
        .mess-management-page .mess-management-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .mess-management-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .mess-management-page .form-control,
          .mess-management-page .btn {
            min-width: 0;
          }
          .mess-management-page .btn {
            white-space: normal;
          }
          .mess-management-page .card-body {
            overflow-wrap: anywhere;
          }
          .mess-management-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default MessManagement;
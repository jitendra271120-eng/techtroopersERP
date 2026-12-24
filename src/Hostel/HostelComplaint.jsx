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
const COMPLAINT_CATEGORIES = [
  "Electricity",
  "Water",
  "Cleaning",
  "Food",
  "Room",
  "Security",
  "Furniture",
  "WiFi",
  "Maintenance",
  "Medical",
  "Other",
];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];
const COMPLAINT_STATUS = [
  "Pending",
  "In Progress",
  "Resolved",
  "Rejected",
  "Reopened",
];
const emptyForm = {
  collegeId: "",
  hostelId: "",
  roomId: "",
  allocationId: "",
  studentId: "",
  category: "",
  priority: "Medium",
  complaintTitle: "",
  complaintDescription: "",
  status: "Pending",
  assignedTo: "",
  expectedResolutionDate: "",
  wardenRemarks: "",
  resolutionRemarks: "",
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
const canonicalStatus = (value) => {
  const text = clean(value).toLowerCase();
  if (text === "in progress" || text === "inprogress") {
    return "In Progress";
  }
  if (text === "resolved") {
    return "Resolved";
  }
  if (text === "rejected") {
    return "Rejected";
  }
  if (text === "reopened") {
    return "Reopened";
  }
  return "Pending";
};
export const HostelComplaint = () => {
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
    canReject,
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
     ORIGINAL STATE
  ============================================================ */
  const [colleges, setColleges] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [users, setUsers] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [statusUpdatingId, setStatusUpdatingId] = useState("");
  /* ============================================================
     DISPLAY HELPERS
  ============================================================ */
  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "";
  const getUserName = (user) =>
    user?.name ||
    user?.fullName ||
    user?.facultyName ||
    user?.userName ||
    user?.displayName ||
    user?.email ||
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
            "Please login to ERP to access Hostel Complaint."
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
            "Hostel Complaint profile load error:",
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
    if (!canEdit && editId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, editId]);
  /* ============================================================
     RESET / SCOPE
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setUsers([]);
    setComplaints([]);
    setScopedCollegeId("");
    setForm(emptyForm);
    setEditId(null);
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterStatus("");
    setFilterPriority("");
    setSearchText("");
    setDeletingId("");
    setStatusUpdatingId("");
  };
  const resetForm = () => {
    const collegeForForm = isSuperAdmin
      ? ""
      : scopedCollegeId;
    setForm({
      ...emptyForm,
      collegeId: collegeForForm,
    });
    setEditId(null);
    setRooms([]);
    setAllocations([]);
    if (collegeForForm) {
      fetchHostelsByCollege(collegeForForm);
      if (!isStudentRole) {
        fetchUsersByCollege(collegeForForm);
      } else {
        loadStudentOwnAllocation(collegeForForm);
      }
    } else {
      setHostels([]);
      setUsers([]);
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
  const isOwnComplaint = (item) => {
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
  const canAccessComplaint = (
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
      !isOwnComplaint(item)
    ) {
      return false;
    }
    return true;
  };
  /* ============================================================
     STATUS PERMISSION
  ============================================================ */
  const canChangeStatusTo = (
    nextStatus,
    item = null
  ) => {
    const next =
      canonicalStatus(nextStatus);
    const current =
      canonicalStatus(
        item?.status ||
          (editId ? form.status : "Pending")
      );
    if (isStudentRole) {
      if (!item) {
        return next === "Pending";
      }
      if (!isOwnComplaint(item)) {
        return false;
      }
      if (next === current) {
        return true;
      }
      // Student may reopen a resolved complaint with Edit permission.
      if (
        canEdit &&
        current === "Resolved" &&
        next === "Reopened"
      ) {
        return true;
      }
      return Boolean(
        canEdit &&
        ["Pending", "Reopened"].includes(current) &&
        ["Pending", "Reopened"].includes(next)
      );
    }
    if (
      current === "Rejected" &&
      next !== current &&
      !canReject
    ) {
      return false;
    }
    if (next === "Rejected") {
      return canReject;
    }
    return canEdit;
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
        setForm(emptyForm);
        await fetchComplaintsScoped({
          collegeId: "",
          hostelId: "",
          status: "",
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
      });
      const tasks = [
        fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
        fetchComplaintsScoped(
          {
            collegeId: ownCollege.id,
            hostelId: "",
            status: "",
          },
          ownCollege.id
        ),
      ];
      if (!isStudentRole) {
        tasks.push(
          fetchUsersByCollege(
            ownCollege.id,
            ownCollege.id
          )
        );
      }
      await Promise.all(tasks);
      if (isStudentRole) {
        await loadStudentOwnAllocation(
          ownCollege.id,
          ownCollege.id
        );
      }
    } catch (error) {
      console.error(
        "Hostel Complaint role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Complaint access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     USERS / ASSIGNEE
  ============================================================ */
  const fetchUsersByCollege = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (
      !collegeId ||
      !canView ||
      isStudentRole
    ) {
      setUsers([]);
      return [];
    }
    if (
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setUsers([]);
      return [];
    }
    try {
      setMasterLoading(true);
      const snap = await getDocs(
        query(
          collection(db, "users"),
          where("collegeId", "==", collegeId)
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((user) => {
          const roles = [
            user?.role,
            ...(Array.isArray(user?.roles)
              ? user.roles.map((role) =>
                  typeof role === "object"
                    ? role?.value ||
                      role?.name ||
                      role?.label ||
                      ""
                    : role
                )
              : []),
          ]
            .map(normalizeRole)
            .filter(Boolean);
          return (
            !roles.includes("student") &&
            user?.status !== "Inactive"
          );
        })
        .sort((a, b) =>
          getUserName(a).localeCompare(
            getUserName(b)
          )
        );
      setUsers(data);
      return data;
    } catch (error) {
      console.error(
        "Users fetch error:",
        error
      );
      alert("Failed to load users");
      setUsers([]);
      return [];
    } finally {
      setMasterLoading(false);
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
      alert(
        "You cannot access allocated students for this hostel."
      );
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(
            db,
            "hostel_allocations"
          ),
          where(
            "hostelId",
            "==",
            hostelId
          ),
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
      return [];
    }
    const room = rooms.find(
      (item) =>
        item.id === roomId
    );
    if (!room || !canAccessRoom(room)) {
      setAllocations([]);
      alert(
        "You cannot access allocated students for this room."
      );
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(
            db,
            "hostel_allocations"
          ),
          where(
            "roomId",
            "==",
            roomId
          ),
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
          collection(
            db,
            "hostel_allocations"
          ),
          where(
            "collegeId",
            "==",
            collegeId
          )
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
        setForm({
          ...emptyForm,
          collegeId,
        });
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
            item.id ===
            allocation.hostelId
        );
      if (hostel) {
        await fetchRoomsByHostel(
          allocation.hostelId,
          hostel
        );
      }
      setForm({
        ...emptyForm,
        collegeId,
        hostelId:
          allocation.hostelId || "",
        roomId:
          allocation.roomId || "",
        allocationId:
          allocation.id,
        studentId:
          allocation.studentId || "",
        status: "Pending",
      });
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
     COMPLAINT FETCH
  ============================================================ */
  const fetchComplaintsScoped = async (
    {
      collegeId = "",
      hostelId = "",
      status = "",
    } = {},
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setComplaints([]);
      return [];
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setComplaints([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (hostelId) {
        snap = await getDocs(
          query(
            collection(
              db,
              "hostel_complaints"
            ),
            where(
              "hostelId",
              "==",
              hostelId
            )
          )
        );
      } else if (collegeId) {
        snap = await getDocs(
          query(
            collection(
              db,
              "hostel_complaints"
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
            "hostel_complaints"
          )
        );
      } else {
        setComplaints([]);
        return [];
      }
      let data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessComplaint(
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
      if (status) {
        data = data.filter(
          (item) =>
            canonicalStatus(item.status) ===
            canonicalStatus(status)
        );
      }
      setComplaints(data);
      return data;
    } catch (error) {
      console.error(
        "Complaint fetch error:",
        error
      );
      alert(
        "Failed to load complaint records"
      );
      setComplaints([]);
      return [];
    } finally {
      setLoading(false);
    }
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
      allocationId: "",
      studentId: "",
      assignedTo: "",
    }));
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setUsers([]);
    if (collegeId) {
      await Promise.all([
        fetchHostelsByCollege(
          collegeId
        ),
        fetchUsersByCollege(
          collegeId
        ),
      ]);
    }
  };
  const handleHostelChange = async (
    event
  ) => {
    if (isStudentRole) {
      return;
    }
    const hostelId =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      hostelId,
      roomId: "",
      allocationId: "",
      studentId: "",
    }));
    setRooms([]);
    setAllocations([]);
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
    if (isStudentRole) {
      return;
    }
    const roomId =
      event.target.value;
    setForm((previous) => ({
      ...previous,
      roomId,
      allocationId: "",
      studentId: "",
    }));
    await fetchAllocationsByRoom(
      roomId
    );
  };
  const handleAllocationChange = (
    event
  ) => {
    if (isStudentRole) {
      return;
    }
    const allocationId =
      event.target.value;
    const allocation =
      allocations.find(
        (item) =>
          item.id === allocationId
      );
    setForm((previous) => ({
      ...previous,
      allocationId,
      studentId:
        allocation?.studentId ||
        "",
      roomId:
        allocation?.roomId ||
        previous.roomId,
    }));
  };
  const handleChange = (event) => {
    if (
      isStudentRole &&
      [
        "collegeId",
        "hostelId",
        "roomId",
        "allocationId",
        "studentId",
        "status",
        "assignedTo",
        "expectedResolutionDate",
        "wardenRemarks",
        "resolutionRemarks",
      ].includes(event.target.name)
    ) {
      return;
    }
    setForm((previous) => ({
      ...previous,
      [event.target.name]:
        event.target.value,
    }));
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
    setFilterStatus("");
    setFilterPriority("");
    setSearchText("");
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
    await fetchComplaintsScoped({
      collegeId,
      hostelId: "",
      status: "",
    });
  };
  const handleFilterHostelChange = async (
    event
  ) => {
    const hostelId =
      event.target.value;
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
    }
    setFilterHostelId(hostelId);
    setFilterStatus("");
    setFilterPriority("");
    await fetchComplaintsScoped({
      collegeId:
        filterCollegeId,
      hostelId,
      status: "",
    });
  };
  const handleFilterStatusChange = async (
    event
  ) => {
    const status =
      event.target.value;
    setFilterStatus(status);
    await fetchComplaintsScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      status,
    });
  };
  const refreshRecords = async () => {
    await fetchComplaintsScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      status:
        filterStatus,
    });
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
        "You cannot manage complaints for another college."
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
    if (!hostel || !canAccessHostel(hostel)) {
      alert(
        "The selected hostel is outside your permitted scope."
      );
      return false;
    }
    if (
      hostel.collegeId &&
      clean(hostel.collegeId) !==
        clean(form.collegeId)
    ) {
      alert(
        "Selected hostel does not belong to the selected college."
      );
      return false;
    }
    if (!form.allocationId) {
      alert("Please select student");
      return false;
    }
    const allocation =
      allocations.find(
        (item) =>
          item.id ===
          form.allocationId
      );
    if (
      !allocation ||
      !canAccessAllocation(
        allocation
      )
    ) {
      alert(
        "The selected hostel allocation is outside your permitted scope."
      );
      return false;
    }
    if (
      clean(allocation.hostelId) !==
      clean(form.hostelId)
    ) {
      alert(
        "Selected student allocation does not belong to the selected hostel."
      );
      return false;
    }
    if (
      form.roomId &&
      clean(allocation.roomId) !==
        clean(form.roomId)
    ) {
      alert(
        "Selected student allocation does not belong to the selected room."
      );
      return false;
    }
    if (
      isStudentRole &&
      !isOwnAllocation(allocation)
    ) {
      alert(
        "You can create a complaint only for your own hostel allocation."
      );
      return false;
    }
    if (!form.category) {
      alert(
        "Please select complaint category"
      );
      return false;
    }
    if (!form.complaintTitle.trim()) {
      alert(
        "Please enter complaint title"
      );
      return false;
    }
    if (
      !form.complaintDescription.trim()
    ) {
      alert(
        "Please enter complaint description"
      );
      return false;
    }
    if (
      form.assignedTo &&
      !isStudentRole
    ) {
      const assignedUser =
        users.find(
          (item) =>
            item.id ===
            form.assignedTo
        );
      if (!assignedUser) {
        alert(
          "Selected assignee is outside the permitted college scope."
        );
        return false;
      }
      if (
        assignedUser.collegeId &&
        clean(assignedUser.collegeId) !==
          clean(form.collegeId)
      ) {
        alert(
          "Selected assignee does not belong to the selected college."
        );
        return false;
      }
    }
    return true;
  };
  /* ============================================================
     ADD
  ============================================================ */
  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();
    if (!canAdd) {
      alert(
        "You do not have Add permission."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    const createStatus =
      canonicalStatus(
        form.status
      );
    if (
      isStudentRole &&
      createStatus !== "Pending"
    ) {
      alert(
        "Student-created complaints must start with Pending status."
      );
      return;
    }
    if (
      !isStudentRole &&
      createStatus === "Rejected" &&
      !canReject
    ) {
      alert(
        "Reject permission is required to create a Rejected complaint."
      );
      return;
    }
    if (
      !isStudentRole &&
      createStatus !== "Pending" &&
      createStatus !== "Rejected" &&
      !canEdit
    ) {
      alert(
        "Edit permission is required to create a complaint in this status."
      );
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
      const room =
        rooms.find(
          (item) =>
            item.id ===
            form.roomId
        );
      const allocation =
        allocations.find(
          (item) =>
            item.id ===
            form.allocationId
        );
      const assignedUser =
        !isStudentRole
          ? users.find(
              (item) =>
                item.id ===
                form.assignedTo
            )
          : null;
      if (
        !allocation ||
        !canAccessAllocation(
          allocation
        )
      ) {
        alert(
          "The selected allocation is outside your permitted scope."
        );
        return;
      }
      await addDoc(
        collection(
          db,
          "hostel_complaints"
        ),
        {
          ...form,
          status:
            isStudentRole
              ? "Pending"
              : createStatus,
          assignedTo:
            isStudentRole
              ? ""
              : form.assignedTo,
          expectedResolutionDate:
            isStudentRole
              ? ""
              : form.expectedResolutionDate,
          wardenRemarks:
            isStudentRole
              ? ""
              : form.wardenRemarks,
          resolutionRemarks:
            isStudentRole
              ? ""
              : form.resolutionRemarks,
          collegeName:
            getCollegeName(college),
          hostelName:
            hostel?.hostelName ||
            allocation?.hostelName ||
            "",
          hostelCode:
            hostel?.hostelCode ||
            allocation?.hostelCode ||
            "",
          roomNumber:
            room?.roomNumber ||
            allocation?.roomNumber ||
            "",
          roomType:
            room?.roomType ||
            allocation?.roomType ||
            "",
          studentName:
            allocation?.studentName ||
            "",
          studentEmail:
            allocation?.studentEmail ||
            "",
          studentMobile:
            allocation?.studentMobile ||
            "",
          studentRoll:
            allocation?.studentRoll ||
            "",
          departmentId:
            allocation?.departmentId ||
            "",
          departmentName:
            allocation?.departmentName ||
            "",
          branchId:
            allocation?.branchId ||
            "",
          branchName:
            allocation?.branchName ||
            "",
          assignedToName:
            isStudentRole
              ? ""
              : getUserName(
                  assignedUser
                ),
          assignedToEmail:
            isStudentRole
              ? ""
              : assignedUser?.email ||
                "",
          resolvedAt: null,
          rejectedAt: null,
          createdAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Complaint created successfully"
      );
      resetForm();
      await refreshRecords();
    } catch (error) {
      console.error(
        "Complaint add error:",
        error
      );
      alert(
        "Failed to create complaint"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = async (
    item
  ) => {
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (
      !item ||
      !canAccessComplaint(item)
    ) {
      alert(
        "You cannot edit this complaint."
      );
      return;
    }
    if (
      isStudentRole &&
      ![
        "Pending",
        "Reopened",
        "Resolved",
      ].includes(
        canonicalStatus(item.status)
      )
    ) {
      alert(
        "This complaint is read-only for Student role."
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
        "The complaint hostel is outside your permitted scope."
      );
      return;
    }
    const roomData =
      await fetchRoomsByHostel(
        item.hostelId,
        hostel
      );
    let allocationData;
    if (isStudentRole) {
      const ownAllocation =
        await loadStudentOwnAllocation(
          item.collegeId
        );
      allocationData =
        ownAllocation
          ? [ownAllocation]
          : [];
    } else {
      allocationData =
        await fetchAllocationsByHostel(
          item.hostelId,
          hostel
        );
    }
    const allocation =
      allocationData.find(
        (record) =>
          record.id ===
          item.allocationId
      ) ||
      allocationData.find(
        (record) =>
          record.studentId ===
          item.studentId
      );
    if (!allocation) {
      alert(
        "The complaint allocation is outside your permitted scope."
      );
      return;
    }
    if (!isStudentRole) {
      await fetchUsersByCollege(
        item.collegeId
      );
    }
    setEditId(item.id);
    setRooms(roomData);
    setAllocations(allocationData);
    setForm({
      collegeId:
        item.collegeId || "",
      hostelId:
        item.hostelId || "",
      roomId:
        item.roomId || "",
      allocationId:
        allocation.id,
      studentId:
        item.studentId ||
        allocation.studentId ||
        "",
      category:
        item.category || "",
      priority:
        item.priority || "Medium",
      complaintTitle:
        item.complaintTitle || "",
      complaintDescription:
        item.complaintDescription ||
        "",
      status:
        canonicalStatus(
          item.status
        ),
      assignedTo:
        item.assignedTo || "",
      expectedResolutionDate:
        item.expectedResolutionDate ||
        "",
      wardenRemarks:
        item.wardenRemarks || "",
      resolutionRemarks:
        item.resolutionRemarks ||
        "",
    });
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  /* ============================================================
     UPDATE
  ============================================================ */
  const handleUpdate = async (
    event
  ) => {
    event.preventDefault();
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const oldRecord =
      complaints.find(
        (item) =>
          item.id === editId
      );
    if (
      !oldRecord ||
      !canAccessComplaint(
        oldRecord
      )
    ) {
      alert(
        "You cannot update this complaint."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    if (
      !canChangeStatusTo(
        form.status,
        oldRecord
      )
    ) {
      alert(
        "You do not have permission for this complaint status transition."
      );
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
      const room =
        rooms.find(
          (item) =>
            item.id ===
            form.roomId
        );
      const allocation =
        allocations.find(
          (item) =>
            item.id ===
            form.allocationId
        );
      const assignedUser =
        !isStudentRole
          ? users.find(
              (item) =>
                item.id ===
                form.assignedTo
            )
          : null;
      if (
        !allocation ||
        !canAccessAllocation(
          allocation
        )
      ) {
        alert(
          "The selected allocation is outside your permitted scope."
        );
        return;
      }
      const nextStatus =
        canonicalStatus(
          form.status
        );
      const currentStatus =
        canonicalStatus(
          oldRecord.status
        );
      const statusFields = {};
      if (
        currentStatus !==
          "Resolved" &&
        nextStatus ===
          "Resolved"
      ) {
        statusFields.resolvedAt =
          serverTimestamp();
      }
      if (
        currentStatus !==
          "Rejected" &&
        nextStatus ===
          "Rejected"
      ) {
        statusFields.rejectedAt =
          serverTimestamp();
      }
      await updateDoc(
        doc(
          db,
          "hostel_complaints",
          editId
        ),
        {
          ...form,
          status:
            nextStatus,
          assignedTo:
            isStudentRole
              ? oldRecord.assignedTo ||
                ""
              : form.assignedTo,
          expectedResolutionDate:
            isStudentRole
              ? oldRecord.expectedResolutionDate ||
                ""
              : form.expectedResolutionDate,
          wardenRemarks:
            isStudentRole
              ? oldRecord.wardenRemarks ||
                ""
              : form.wardenRemarks,
          resolutionRemarks:
            isStudentRole
              ? oldRecord.resolutionRemarks ||
                ""
              : form.resolutionRemarks,
          collegeName:
            getCollegeName(college) ||
            oldRecord.collegeName ||
            "",
          hostelName:
            hostel?.hostelName ||
            allocation?.hostelName ||
            oldRecord.hostelName ||
            "",
          hostelCode:
            hostel?.hostelCode ||
            allocation?.hostelCode ||
            oldRecord.hostelCode ||
            "",
          roomNumber:
            room?.roomNumber ||
            allocation?.roomNumber ||
            oldRecord.roomNumber ||
            "",
          roomType:
            room?.roomType ||
            allocation?.roomType ||
            oldRecord.roomType ||
            "",
          studentName:
            allocation?.studentName ||
            oldRecord.studentName ||
            "",
          studentEmail:
            allocation?.studentEmail ||
            oldRecord.studentEmail ||
            "",
          studentMobile:
            allocation?.studentMobile ||
            oldRecord.studentMobile ||
            "",
          studentRoll:
            allocation?.studentRoll ||
            oldRecord.studentRoll ||
            "",
          departmentId:
            allocation?.departmentId ||
            oldRecord.departmentId ||
            "",
          departmentName:
            allocation?.departmentName ||
            oldRecord.departmentName ||
            "",
          branchId:
            allocation?.branchId ||
            oldRecord.branchId ||
            "",
          branchName:
            allocation?.branchName ||
            oldRecord.branchName ||
            "",
          assignedToName:
            isStudentRole
              ? oldRecord.assignedToName ||
                ""
              : getUserName(
                  assignedUser
                ) ||
                oldRecord.assignedToName ||
                "",
          assignedToEmail:
            isStudentRole
              ? oldRecord.assignedToEmail ||
                ""
              : assignedUser?.email ||
                oldRecord.assignedToEmail ||
                "",
          ...statusFields,
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Complaint updated successfully"
      );
      resetForm();
      await refreshRecords();
    } catch (error) {
      console.error(
        "Complaint update error:",
        error
      );
      alert(
        "Failed to update complaint"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     QUICK STATUS
  ============================================================ */
  const quickStatusUpdate = async (
    item,
    status
  ) => {
    if (
      !item ||
      !canAccessComplaint(
        item
      )
    ) {
      alert(
        "You cannot update this complaint."
      );
      return;
    }
    if (isStudentRole) {
      alert(
        "Student role cannot use administrative quick-status actions."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const nextStatus =
      canonicalStatus(status);
    if (
      !canChangeStatusTo(
        nextStatus,
        item
      )
    ) {
      alert(
        "You do not have permission for this complaint status transition."
      );
      return;
    }
    try {
      setStatusUpdatingId(
        item.id
      );
      const payload = {
        status:
          nextStatus,
        updatedAt:
          serverTimestamp(),
      };
      if (
        nextStatus ===
        "Resolved"
      ) {
        payload.resolvedAt =
          serverTimestamp();
      }
      if (
        nextStatus ===
        "Rejected"
      ) {
        payload.rejectedAt =
          serverTimestamp();
      }
      await updateDoc(
        doc(
          db,
          "hostel_complaints",
          item.id
        ),
        payload
      );
      alert(
        `Complaint marked as ${nextStatus}`
      );
      await refreshRecords();
    } catch (error) {
      console.error(
        "Quick complaint update error:",
        error
      );
      alert(
        "Failed to update complaint status"
      );
    } finally {
      setStatusUpdatingId("");
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (
    item
  ) => {
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (
      !item ||
      !canAccessComplaint(
        item
      )
    ) {
      alert(
        "You cannot delete this complaint."
      );
      return;
    }
    if (
      canonicalStatus(
        item.status
      ) === "Resolved"
    ) {
      alert(
        "Resolved complaint cannot be deleted."
      );
      return;
    }
    if (
      isStudentRole &&
      ![
        "Pending",
        "Reopened",
      ].includes(
        canonicalStatus(
          item.status
        )
      )
    ) {
      alert(
        "This complaint cannot be deleted by Student role."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this complaint?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(
        item.id
      );
      await deleteDoc(
        doc(
          db,
          "hostel_complaints",
          item.id
        )
      );
      alert(
        "Complaint deleted successfully"
      );
      if (
        editId === item.id
      ) {
        resetForm();
      }
      await refreshRecords();
    } catch (error) {
      console.error(
        "Complaint delete error:",
        error
      );
      alert(
        "Failed to delete complaint"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredComplaints =
    useMemo(() => {
      return complaints.filter(
        (item) => {
          if (
            !canAccessComplaint(
              item
            )
          ) {
            return false;
          }
          const priorityMatch =
            filterPriority
              ? item.priority ===
                filterPriority
              : true;
          const text = `
            ${item.collegeName || ""}
            ${item.departmentName || ""}
            ${item.branchName || ""}
            ${item.studentName || ""}
            ${item.studentRoll || ""}
            ${item.hostelName || ""}
            ${item.hostelCode || ""}
            ${item.roomNumber || ""}
            ${item.category || ""}
            ${item.priority || ""}
            ${item.complaintTitle || ""}
            ${item.complaintDescription || ""}
            ${item.status || ""}
            ${item.assignedToName || ""}
          `.toLowerCase();
          return (
            priorityMatch &&
            text.includes(
              searchText.toLowerCase()
            )
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      complaints,
      searchText,
      filterPriority,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);
  const stats = useMemo(() => {
    return {
      total:
        complaints.length,
      pending:
        complaints.filter(
          (item) =>
            canonicalStatus(
              item.status
            ) === "Pending"
        ).length,
      progress:
        complaints.filter(
          (item) =>
            canonicalStatus(
              item.status
            ) === "In Progress"
        ).length,
      resolved:
        complaints.filter(
          (item) =>
            canonicalStatus(
              item.status
            ) === "Resolved"
        ).length,
    };
  }, [complaints]);
  const studentStatusOptions =
    useMemo(() => {
      if (!isStudentRole) {
        return COMPLAINT_STATUS;
      }
      const current =
        canonicalStatus(
          form.status
        );
      if (current === "Resolved") {
        return canEdit
          ? [
              "Resolved",
              "Reopened",
            ]
          : ["Resolved"];
      }
      if (
        ["Pending", "Reopened"].includes(
          current
        )
      ) {
        return [current];
      }
      return [current];
    }, [
      isStudentRole,
      form.status,
      canEdit,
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
              Loading Hostel Complaint...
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
              Hostel Complaint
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
    <div className="container-fluid hostel-complaint-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Complaint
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
                      {editId
                        ? "Edit Hostel Complaint"
                        : "Hostel Complaint Manager"}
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
                        Own complaint / active allocation only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {(canAdd || (canEdit && editId)) ? (
                  <form
                    onSubmit={
                      editId
                        ? handleUpdate
                        : handleSubmit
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
                            onChange={handleCollegeChange}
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
                        {isStudentRole ? (
                          <input
                            className="form-control"
                            value={
                              allocations[0]?.hostelName ||
                              hostels.find(
                                (hostel) =>
                                  hostel.id ===
                                  form.hostelId
                              )?.hostelName ||
                              "-"
                            }
                            readOnly
                          />
                        ) : (
                          <select
                            className="form-control defineDrop"
                            name="hostelId"
                            required
                            value={form.hostelId}
                            onChange={handleHostelChange}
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
                        )}
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {isStudentRole ? (
                          <input
                            className="form-control"
                            value={
                              allocations[0]?.roomNumber
                                ? `Room ${allocations[0].roomNumber}`
                                : "-"
                            }
                            readOnly
                          />
                        ) : (
                          <select
                            className="form-control defineDrop"
                            name="roomId"
                            value={form.roomId}
                            onChange={handleRoomChange}
                          >
                            <option value="">
                              All Rooms / Select Room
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
                        )}
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {isStudentRole ? (
                          <input
                            className="form-control"
                            value={
                              allocations[0]?.studentName ||
                              loggedInUser?.name ||
                              loggedInUser?.fullName ||
                              loggedInUser?.email ||
                              "-"
                            }
                            readOnly
                          />
                        ) : (
                          <select
                            className="form-control defineDrop"
                            name="allocationId"
                            required
                            value={form.allocationId}
                            onChange={handleAllocationChange}
                          >
                            <option value="">
                              Select Student
                            </option>
                            {allocations.map(
                              (allocation) => (
                                <option
                                  key={allocation.id}
                                  value={allocation.id}
                                >
                                  {allocation.studentName}
                                  {allocation.studentRoll
                                    ? ` - ${allocation.studentRoll}`
                                    : ""}
                                  {allocation.roomNumber
                                    ? ` - Room ${allocation.roomNumber}`
                                    : ""}
                                </option>
                              )
                            )}
                          </select>
                        )}
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="category"
                          required
                          value={form.category}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select Category
                          </option>
                          {COMPLAINT_CATEGORIES.map(
                            (category, index) => (
                              <option
                                key={index}
                                value={category}
                              >
                                {category}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="priority"
                          value={form.priority}
                          onChange={handleChange}
                        >
                          {PRIORITIES.map(
                            (priority, index) => (
                              <option
                                key={index}
                                value={priority}
                              >
                                {priority}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={form.status}
                          onChange={handleChange}
                          disabled={
                            isStudentRole &&
                            canonicalStatus(
                              form.status
                            ) !== "Resolved"
                          }
                        >
                          {(
                            isStudentRole
                              ? studentStatusOptions
                              : COMPLAINT_STATUS
                          ).map(
                            (status, index) => (
                              <option
                                key={index}
                                value={status}
                                disabled={
                                  !isStudentRole &&
                                  editId &&
                                  !canChangeStatusTo(
                                    status,
                                    complaints.find(
                                      (item) =>
                                        item.id ===
                                        editId
                                    )
                                  )
                                }
                              >
                                {status}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="date"
                          className="form-control"
                          name="expectedResolutionDate"
                          value={
                            form.expectedResolutionDate
                          }
                          onChange={handleChange}
                          readOnly={isStudentRole}
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="complaintTitle"
                          placeholder="Complaint Title"
                          required
                          value={form.complaintTitle}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {isStudentRole ? (
                          <input
                            className="form-control"
                            value="Assigned by Hostel Administration"
                            readOnly
                          />
                        ) : (
                          <select
                            className="form-control defineDrop"
                            name="assignedTo"
                            value={form.assignedTo}
                            onChange={handleChange}
                            disabled={masterLoading}
                          >
                            <option value="">
                              Assign To
                            </option>
                            {users.map(
                              (user) => (
                                <option
                                  key={user.id}
                                  value={user.id}
                                >
                                  {getUserName(
                                    user
                                  )}
                                </option>
                              )
                            )}
                          </select>
                        )}
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="wardenRemarks"
                          placeholder="Warden Remarks"
                          value={form.wardenRemarks}
                          onChange={handleChange}
                          readOnly={isStudentRole}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {(editId
                          ? canEdit
                          : canAdd) && (
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={
                              saving ||
                              (isStudentRole &&
                                !form.allocationId)
                            }
                          >
                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update Complaint"
                                : "Create Complaint"}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-2">
                        <input
                          className="form-control"
                          name="complaintDescription"
                          placeholder="Complaint Description"
                          required
                          value={
                            form.complaintDescription
                          }
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-6 mb-2">
                        <input
                          className="form-control"
                          name="resolutionRemarks"
                          placeholder="Resolution Remarks"
                          value={form.resolutionRemarks}
                          onChange={handleChange}
                          readOnly={isStudentRole}
                        />
                      </div>
                    </div>
                    {editId && canEdit && (
                      <div className="row mb-4">
                        <div className="col-12 col-md-3 mb-2">
                          <button
                            type="button"
                            className="btn btn-secondary w-100"
                            onClick={resetForm}
                          >
                            Cancel Edit
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                ) : (
                  <div className="alert alert-info">
                    {canEdit
                      ? "Use the Edit action from the table to modify an existing Complaint."
                      : "You have view-only access. Complaint creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Complaints:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Pending:</b>{" "}
                      {stats.pending}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>In Progress:</b>{" "}
                      {stats.progress}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Resolved:</b>{" "}
                      {stats.resolved}
                    </div>
                  </div>
                </div>
                {/* =================================================
                    FILTERS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={filterCollegeId}
                        onChange={
                          handleFilterCollegeChange
                        }
                      >
                        <option value="">
                          Show All Colleges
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
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterHostelId}
                      onChange={
                        handleFilterHostelChange
                      }
                    >
                      <option value="">
                        Show All Hostels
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
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterStatus}
                      onChange={
                        handleFilterStatusChange
                      }
                    >
                      <option value="">
                        All Status
                      </option>
                      {COMPLAINT_STATUS.map(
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
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterPriority}
                      onChange={(event) =>
                        setFilterPriority(
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        All Priority
                      </option>
                      {PRIORITIES.map(
                        (priority, index) => (
                          <option
                            key={index}
                            value={priority}
                          >
                            {priority}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div className="col-12 col-md-1 mb-2">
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
                  <div className="col-12 col-md-1 mb-2">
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
                    TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading complaint records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover hostel-complaint-table">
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
                          <th>Quick Action</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredComplaints.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="11"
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
                                    {item.complaintTitle}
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
                                <td>
                                  {!isStudentRole &&
                                  canEdit ? (
                                    <div className="d-flex flex-wrap hostel-complaint-actions">
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-primary mr-2 mb-1"
                                        disabled={
                                          canonicalStatus(
                                            item.status
                                          ) ===
                                            "In Progress" ||
                                          statusUpdatingId ===
                                            item.id
                                        }
                                        onClick={() =>
                                          quickStatusUpdate(
                                            item,
                                            "In Progress"
                                          )
                                        }
                                      >
                                        ↗
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-success mb-1"
                                        disabled={
                                          canonicalStatus(
                                            item.status
                                          ) ===
                                            "Resolved" ||
                                          statusUpdatingId ===
                                            item.id
                                        }
                                        onClick={() =>
                                          quickStatusUpdate(
                                            item,
                                            "Resolved"
                                          )
                                        }
                                      >
                                        ✓
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-muted small">
                                      -
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap hostel-complaint-actions">
                                    {canEdit &&
                                      (!isStudentRole ||
                                        [
                                          "Pending",
                                          "Reopened",
                                          "Resolved",
                                        ].includes(
                                          canonicalStatus(
                                            item.status
                                          )
                                        )) && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning mr-2 mb-1"
                                          onClick={() =>
                                            handleEdit(
                                              item
                                            )
                                          }
                                        >
                                          ✏️
                                        </button>
                                      )}
                                    {canDelete &&
                                      canonicalStatus(
                                        item.status
                                      ) !==
                                        "Resolved" &&
                                      (!isStudentRole ||
                                        [
                                          "Pending",
                                          "Reopened",
                                        ].includes(
                                          canonicalStatus(
                                            item.status
                                          )
                                        )) && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger mb-1"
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
                                      )}
                                    {!canEdit &&
                                      !canDelete && (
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
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .hostel-complaint-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-complaint-page .hostel-complaint-table {
          min-width: 1450px;
        }
        .hostel-complaint-page .hostel-complaint-actions {
          min-width: 100px;
        }
        @media (max-width: 767px) {
          .hostel-complaint-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-complaint-page .form-control,
          .hostel-complaint-page .btn {
            min-width: 0;
          }
          .hostel-complaint-page .btn {
            white-space: normal;
          }
          .hostel-complaint-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-complaint-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelComplaint;
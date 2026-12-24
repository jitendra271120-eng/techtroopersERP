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
const emptyForm = {
  collegeId: "",
  hostelId: "",
  roomId: "",
  allocationId: "",
  studentId: "",
  visitorName: "",
  relation: "",
  mobileNo: "",
  idProofType: "",
  idProofNo: "",
  purpose: "",
  visitDate: "",
  inTime: "",
  outTime: "",
  status: "Inside",
  remarks: "",
};
const RELATIONS = [
  "Father",
  "Mother",
  "Brother",
  "Sister",
  "Guardian",
  "Relative",
  "Friend",
  "Official",
  "Other",
];
const ID_PROOF_TYPES = [
  "Aadhaar Card",
  "PAN Card",
  "Driving License",
  "Voter ID",
  "College ID",
  "Passport",
  "Other",
];
const VISITOR_STATUS = ["Inside", "Checked Out", "Blocked"];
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
export const HostelVisitor = () => {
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
  // Visitor check-in/check-out is an administrative workflow.
  // Students may only view visitors linked to their own allocation.
  const canManageVisitors = !isStudentRole;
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
  const [visitors, setVisitors] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [checkoutId, setCheckoutId] = useState("");
  /* ============================================================
     DISPLAY / DATE HELPERS
  ============================================================ */
  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "";
  const getTodayDate = () =>
    new Date().toISOString().split("T")[0];
  const getCurrentTime = () => {
    const now = new Date();
    return now.toTimeString().slice(0, 5);
  };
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
            "Please login to ERP to access Hostel Visitor."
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
            "Hostel Visitor profile load error:",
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
     ROLE INITIALIZATION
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
    if ((!canEdit || !canManageVisitors) && editId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canManageVisitors, editId]);
  /* ============================================================
     RESET
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setVisitors([]);
    setScopedCollegeId("");
    setForm(emptyForm);
    setEditId(null);
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterStatus("");
    setSearchText("");
    setDeletingId("");
    setCheckoutId("");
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
    if (collegeForForm && canManageVisitors) {
      fetchHostelsByCollege(collegeForForm);
    }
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
    const identifiers = currentStudentIdentifiers();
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
  const isOwnVisitor = (item) => {
    if (!isStudentRole) {
      return true;
    }
    if (!item || !loggedInUser) {
      return false;
    }
    const identifiers = currentStudentIdentifiers();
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
  const canAccessVisitor = (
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
      !isOwnVisitor(item)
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
        setForm(emptyForm);
        await fetchVisitorsScoped({
          collegeId: "",
          hostelId: "",
          status: "",
        });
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
      setForm({
        ...emptyForm,
        collegeId: ownCollege.id,
      });
      await Promise.all([
        fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
        fetchVisitorsScoped(
          {
            collegeId: ownCollege.id,
            hostelId: "",
            status: "",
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
        "Hostel Visitor role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Visitor access."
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
        await fetchRoomsByHostel(
          allocation.hostelId,
          hostel
        );
      }
      setFilterHostelId(
        allocation.hostelId || ""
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
     VISITOR FETCH
  ============================================================ */
  const fetchVisitorsScoped = async (
    {
      collegeId = "",
      hostelId = "",
      status = "",
    } = {},
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setVisitors([]);
      return [];
    }
    if (
      collegeId &&
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setVisitors([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (hostelId) {
        snap = await getDocs(
          query(
            collection(db, "hostel_visitors"),
            where("hostelId", "==", hostelId)
          )
        );
      } else if (collegeId) {
        snap = await getDocs(
          query(
            collection(db, "hostel_visitors"),
            where("collegeId", "==", collegeId)
          )
        );
      } else if (isSuperAdmin) {
        snap = await getDocs(
          collection(db, "hostel_visitors")
        );
      } else {
        setVisitors([]);
        return [];
      }
      let data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter((item) =>
          canAccessVisitor(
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
            clean(item.status) ===
            clean(status)
        );
      }
      data.sort((a, b) => {
        const keyA =
          `${a.visitDate || ""} ${a.inTime || ""}`;
        const keyB =
          `${b.visitDate || ""} ${b.inTime || ""}`;
        return keyB.localeCompare(keyA);
      });
      setVisitors(data);
      return data;
    } catch (error) {
      console.error(
        "Visitor fetch error:",
        error
      );
      alert(
        "Failed to load visitor records"
      );
      setVisitors([]);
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
    }));
    setHostels([]);
    setRooms([]);
    setAllocations([]);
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
        allocation?.studentId || "",
      roomId:
        allocation?.roomId ||
        previous.roomId,
    }));
  };
  const handleChange = (event) => {
    setForm((previous) => ({
      ...previous,
      [event.target.name]:
        event.target.value,
    }));
  };
  const prepareDefaultEntry = () => {
    setForm((previous) => ({
      ...previous,
      visitDate:
        previous.visitDate ||
        getTodayDate(),
      inTime:
        previous.inTime ||
        getCurrentTime(),
      status:
        previous.status ||
        "Inside",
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
    setSearchText("");
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
    await fetchVisitorsScoped({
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
    if (isStudentRole) {
      const ownHostelId =
        allocations[0]?.hostelId || "";
      if (
        hostelId &&
        clean(hostelId) !==
          clean(ownHostelId)
      ) {
        return;
      }
    }
    setFilterHostelId(hostelId);
    setFilterStatus("");
    await fetchVisitorsScoped({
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
    await fetchVisitorsScoped({
      collegeId:
        filterCollegeId,
      hostelId:
        filterHostelId,
      status,
    });
  };
  const refreshRecords = async () => {
    await fetchVisitorsScoped({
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
        "You cannot manage visitors for another college."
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
    if (!form.visitorName.trim()) {
      alert("Please enter visitor name");
      return false;
    }
    if (!form.relation) {
      alert("Please select relation");
      return false;
    }
    if (!form.mobileNo.trim()) {
      alert("Please enter mobile number");
      return false;
    }
    if (!form.idProofType) {
      alert("Please select ID proof type");
      return false;
    }
    if (!form.idProofNo.trim()) {
      alert("Please enter ID proof number");
      return false;
    }
    if (!form.purpose.trim()) {
      alert("Please enter visit purpose");
      return false;
    }
    if (!form.visitDate) {
      alert("Please select visit date");
      return false;
    }
    if (!form.inTime) {
      alert("Please enter in time");
      return false;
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
    if (!canManageVisitors) {
      alert(
        "Student role has read-only access to Hostel Visitor."
      );
      return;
    }
    if (!canAdd) {
      alert(
        "You do not have Add permission."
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
          "hostel_visitors"
        ),
        {
          ...form,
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
          checkedOutAt:
            form.status === "Checked Out"
              ? serverTimestamp()
              : null,
          createdAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Visitor entry created successfully"
      );
      resetForm();
      await refreshRecords();
    } catch (error) {
      console.error(
        "Visitor add error:",
        error
      );
      alert(
        "Failed to create visitor entry"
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
    if (!canManageVisitors) {
      alert(
        "Student role has read-only access to Hostel Visitor."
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
      !canAccessVisitor(item)
    ) {
      alert(
        "You cannot edit this visitor entry."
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
        "The visitor hostel is outside your permitted scope."
      );
      return;
    }
    const roomData =
      await fetchRoomsByHostel(
        item.hostelId,
        hostel
      );
    const allocationData =
      await fetchAllocationsByHostel(
        item.hostelId,
        hostel
      );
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
        "The visitor's student allocation is outside your permitted scope."
      );
      return;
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
      visitorName:
        item.visitorName || "",
      relation:
        item.relation || "",
      mobileNo:
        item.mobileNo || "",
      idProofType:
        item.idProofType || "",
      idProofNo:
        item.idProofNo || "",
      purpose:
        item.purpose || "",
      visitDate:
        item.visitDate || "",
      inTime:
        item.inTime || "",
      outTime:
        item.outTime || "",
      status:
        item.status || "Inside",
      remarks:
        item.remarks || "",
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
    if (!canManageVisitors) {
      alert(
        "Student role has read-only access to Hostel Visitor."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const oldRecord =
      visitors.find(
        (item) =>
          item.id === editId
      );
    if (
      !oldRecord ||
      !canAccessVisitor(
        oldRecord
      )
    ) {
      alert(
        "You cannot update this visitor entry."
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
      const checkoutFields = {};
      if (
        oldRecord.status !==
          "Checked Out" &&
        form.status ===
          "Checked Out"
      ) {
        checkoutFields.checkedOutAt =
          serverTimestamp();
      }
      await updateDoc(
        doc(
          db,
          "hostel_visitors",
          editId
        ),
        {
          ...form,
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
          ...checkoutFields,
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Visitor entry updated successfully"
      );
      resetForm();
      await refreshRecords();
    } catch (error) {
      console.error(
        "Visitor update error:",
        error
      );
      alert(
        "Failed to update visitor entry"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     QUICK CHECKOUT
  ============================================================ */
  const quickCheckout = async (
    item
  ) => {
    if (!canManageVisitors) {
      alert(
        "Student role cannot checkout visitors."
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
      !canAccessVisitor(item)
    ) {
      alert(
        "You cannot update this visitor entry."
      );
      return;
    }
    if (item.status !== "Inside") {
      return;
    }
    try {
      setCheckoutId(item.id);
      await updateDoc(
        doc(
          db,
          "hostel_visitors",
          item.id
        ),
        {
          status: "Checked Out",
          outTime:
            item.outTime ||
            getCurrentTime(),
          checkedOutAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Visitor checked out successfully"
      );
      await refreshRecords();
    } catch (error) {
      console.error(
        "Checkout error:",
        error
      );
      alert(
        "Failed to checkout visitor"
      );
    } finally {
      setCheckoutId("");
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (
    item
  ) => {
    if (!canManageVisitors) {
      alert(
        "Student role has read-only access to Hostel Visitor."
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
      !canAccessVisitor(item)
    ) {
      alert(
        "You cannot delete this visitor entry."
      );
      return;
    }
    if (item.status === "Inside") {
      alert(
        "Visitor is still inside. Checkout before deleting."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this visitor entry?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(item.id);
      await deleteDoc(
        doc(
          db,
          "hostel_visitors",
          item.id
        )
      );
      alert(
        "Visitor entry deleted successfully"
      );
      if (editId === item.id) {
        resetForm();
      }
      await refreshRecords();
    } catch (error) {
      console.error(
        "Visitor delete error:",
        error
      );
      alert(
        "Failed to delete visitor entry"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredVisitors =
    useMemo(() => {
      return visitors.filter(
        (item) => {
          if (
            !canAccessVisitor(item)
          ) {
            return false;
          }
          const text = `
            ${item.collegeName || ""}
            ${item.departmentName || ""}
            ${item.branchName || ""}
            ${item.studentName || ""}
            ${item.studentRoll || ""}
            ${item.hostelName || ""}
            ${item.hostelCode || ""}
            ${item.roomNumber || ""}
            ${item.visitorName || ""}
            ${item.relation || ""}
            ${item.mobileNo || ""}
            ${item.idProofType || ""}
            ${item.idProofNo || ""}
            ${item.purpose || ""}
            ${item.status || ""}
          `.toLowerCase();
          return text.includes(
            searchText.toLowerCase()
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      visitors,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);
  const stats = useMemo(() => {
    return {
      total:
        visitors.length,
      inside:
        visitors.filter(
          (item) =>
            item.status === "Inside"
        ).length,
      checkedOut:
        visitors.filter(
          (item) =>
            item.status === "Checked Out"
        ).length,
      blocked:
        visitors.filter(
          (item) =>
            item.status === "Blocked"
        ).length,
    };
  }, [visitors]);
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
              Loading Hostel Visitor...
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
              Hostel Visitor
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
    <div className="container-fluid hostel-visitor-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Visitor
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
                        ? "Edit Hostel Visitor"
                        : "Hostel Visitor Manager"}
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
                        Own visitor records only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {canManageVisitors &&
                (canAdd || (canEdit && editId)) ? (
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
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="allocationId"
                          required
                          value={
                            form.allocationId
                          }
                          onChange={
                            handleAllocationChange
                          }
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
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="visitorName"
                          placeholder="Visitor Name"
                          required
                          value={form.visitorName}
                          onChange={handleChange}
                          onFocus={
                            prepareDefaultEntry
                          }
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="relation"
                          required
                          value={form.relation}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select Relation
                          </option>
                          {RELATIONS.map(
                            (relation, index) => (
                              <option
                                key={index}
                                value={relation}
                              >
                                {relation}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="mobileNo"
                          placeholder="Mobile Number"
                          required
                          value={form.mobileNo}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="idProofType"
                          required
                          value={form.idProofType}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select ID Proof
                          </option>
                          {ID_PROOF_TYPES.map(
                            (type, index) => (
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
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="idProofNo"
                          placeholder="ID Proof Number"
                          required
                          value={form.idProofNo}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="date"
                          className="form-control"
                          name="visitDate"
                          required
                          value={form.visitDate}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="time"
                          className="form-control"
                          name="inTime"
                          required
                          value={form.inTime}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="time"
                          className="form-control"
                          name="outTime"
                          value={form.outTime}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={form.status}
                          onChange={handleChange}
                        >
                          {VISITOR_STATUS.map(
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
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="purpose"
                          placeholder="Purpose"
                          required
                          value={form.purpose}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="remarks"
                          placeholder="Remarks"
                          value={form.remarks}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        {(editId
                          ? canEdit
                          : canAdd) && (
                          <button
                            className="btn btn-primary w-100 defineButton"
                            disabled={saving}
                          >
                            {saving
                              ? "Saving..."
                              : editId
                                ? "Update Visitor"
                                : "Add Visitor"}
                          </button>
                        )}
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
                    {isStudentRole
                      ? "Student role has read-only access and can see only visitor records linked to the student's own active hostel allocation."
                      : canEdit
                        ? "Use the Edit action from the table to modify an existing Visitor entry."
                        : "You have view-only access. Visitor creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Visitors:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Inside:</b>{" "}
                      {stats.inside}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Checked Out:</b>{" "}
                      {stats.checkedOut}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-danger mb-0">
                      <b>Blocked:</b>{" "}
                      {stats.blocked}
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
                        value={
                          filterCollegeId
                        }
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
                      disabled={
                        isStudentRole &&
                        hostels.length <= 1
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
                      {VISITOR_STATUS.map(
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
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search visitor, student, room, purpose"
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
                    Loading visitor records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover hostel-visitor-table">
                      <thead>
                        <tr>
                          <th>Visitor</th>
                          <th>Student</th>
                          <th>Hostel</th>
                          <th>Room</th>
                          <th>Relation</th>
                          <th>Mobile</th>
                          <th>ID Proof</th>
                          <th>Visit Date</th>
                          <th>In / Out</th>
                          <th>Purpose</th>
                          <th>Status</th>
                          <th>Quick Action</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredVisitors.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="13"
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
                                <td>
                                  {canManageVisitors &&
                                  canEdit ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-success"
                                      disabled={
                                        item.status !==
                                          "Inside" ||
                                        checkoutId ===
                                          item.id
                                      }
                                      onClick={() =>
                                        quickCheckout(
                                          item
                                        )
                                      }
                                    >
                                      {checkoutId ===
                                      item.id
                                        ? "..."
                                        : "Checkout"}
                                    </button>
                                  ) : (
                                    <span className="text-muted small">
                                      -
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap hostel-visitor-actions">
                                    {canManageVisitors &&
                                      canEdit && (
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
                                    {canManageVisitors &&
                                      canDelete &&
                                      item.status !==
                                        "Inside" && (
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
                                    {(!canManageVisitors ||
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
              </div>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        .hostel-visitor-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-visitor-page .hostel-visitor-table {
          min-width: 1650px;
        }
        .hostel-visitor-page .hostel-visitor-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .hostel-visitor-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-visitor-page .form-control,
          .hostel-visitor-page .btn {
            min-width: 0;
          }
          .hostel-visitor-page .btn {
            white-space: normal;
          }
          .hostel-visitor-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-visitor-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelVisitor;
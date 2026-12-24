import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  deleteDoc,
  updateDoc,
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
  departmentId: "",
  branchId: "",
  studentId: "",
  hostelId: "",
  roomId: "",
  bedNumber: "",
  joiningDate: "",
  guardianName: "",
  guardianContact: "",
  emergencyContact: "",
  allocationStatus: "Active",
  remarks: "",
};
const ALLOCATION_STATUS = [
  "Active",
  "Left",
  "Shifted",
  "Suspended",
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
export const HostelAllocation = () => {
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
  // Hostel Allocation is an administrative workflow.
  // Student role can view only its own allocation records.
  const canManageAllocation = !isStudentRole;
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
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [students, setStudents] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [filterRoomId, setFilterRoomId] = useState("");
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
  const getDepartmentName = (department) =>
    department?.name ||
    department?.departmentName ||
    "";
  const getBranchName = (branch) =>
    branch?.name ||
    branch?.branchName ||
    "";
  const getStudentName = (student) =>
    student?.name ||
    student?.fullName ||
    student?.studentName ||
    student?.userName ||
    student?.displayName ||
    student?.email ||
    "";
  const getStudentRoll = (student) =>
    student?.rollNo ||
    student?.rollNumber ||
    student?.registrationNumber ||
    student?.registrationCode ||
    student?.enrollmentNo ||
    student?.admissionNo ||
    student?.studentCode ||
    "";
  const isStudentUser = (user) => {
    const roleText = `
      ${user?.role || ""}
      ${user?.roleName || ""}
      ${user?.userRole || ""}
      ${user?.type || ""}
      ${user?.userType || ""}
      ${
        Array.isArray(user?.roles)
          ? user.roles
              .map((role) =>
                typeof role === "object"
                  ? role?.value ||
                    role?.name ||
                    role?.label ||
                    ""
                  : role
              )
              .join(" ")
          : ""
      }
    `.toLowerCase();
    return Boolean(
      roleText.includes("student") ||
        user?.isStudent === true ||
        user?.studentId ||
        user?.rollNo ||
        user?.rollNumber ||
        user?.registrationNumber ||
        user?.registrationCode ||
        user?.enrollmentNo ||
        user?.admissionNo
    );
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
            "Please login to ERP to access Hostel Allocation."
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
            "Hostel Allocation profile load error:",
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
    if ((!canEdit || !canManageAllocation) && editId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canManageAllocation, editId]);
  /* ============================================================
     RESET / ROLE SCOPE
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setStudents([]);
    setAllStudents([]);
    setHostels([]);
    setRooms([]);
    setAllocations([]);
    setScopedCollegeId("");
    setForm(emptyForm);
    setEditId(null);
    setFilterCollegeId("");
    setFilterHostelId("");
    setFilterRoomId("");
    setSearchText("");
    setDeletingId("");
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
    setDepartments([]);
    setBranches([]);
    setHostels([]);
    setRooms([]);
    setStudents([]);
    setAllStudents([]);
    if (collegeForForm && canManageAllocation) {
      loadFormCollegeMasters(collegeForForm);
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
  const isOwnStudentUser = (student) => {
    if (!isStudentRole) {
      return true;
    }
    if (!student || !loggedInUser) {
      return false;
    }
    const identifiers =
      currentStudentIdentifiers();
    const studentIds = unique([
      student.id,
      student.uid,
      student.studentId,
      student.userId,
    ]);
    if (
      studentIds.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const email =
      clean(student.email).toLowerCase();
    if (
      email &&
      identifiers.emails.includes(email)
    ) {
      return true;
    }
    const roll = clean(
      getStudentRoll(student)
    ).toLowerCase();
    return Boolean(
      roll &&
      identifiers.rolls.includes(roll)
    );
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
    const allocationIds = unique([
      allocation.studentId,
      allocation.studentUid,
      allocation.userId,
      allocation.uid,
    ]);
    if (
      allocationIds.some((id) =>
        identifiers.ids.includes(String(id))
      )
    ) {
      return true;
    }
    const email =
      clean(
        allocation.studentEmail ||
          allocation.email
      ).toLowerCase();
    if (
      email &&
      identifiers.emails.includes(email)
    ) {
      return true;
    }
    const roll =
      clean(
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
        await fetchAllocationsByCollege("");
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
      const tasks = [
        fetchAllocationsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
        fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
      ];
      if (canManageAllocation) {
        tasks.push(
          fetchDepartments(
            ownCollege.id,
            ownCollege.id
          ),
          fetchStudentsByCollege(
            ownCollege.id,
            ownCollege.id
          )
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      console.error(
        "Hostel Allocation role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Allocation access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FORM MASTER DATA
  ============================================================ */
  const loadFormCollegeMasters = async (
    collegeId
  ) => {
    if (!collegeId || !canManageAllocation) {
      return;
    }
    await Promise.all([
      fetchDepartments(collegeId),
      fetchHostelsByCollege(collegeId),
      fetchStudentsByCollege(collegeId),
    ]);
  };
  const fetchStudentsByCollege = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (
      !collegeId ||
      !canView ||
      !canManageAllocation
    ) {
      setAllStudents([]);
      setStudents([]);
      return [];
    }
    if (
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setAllStudents([]);
      setStudents([]);
      setScopeError(
        "You cannot access students from another college."
      );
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
        .filter(isStudentUser)
        .sort((a, b) =>
          getStudentName(a).localeCompare(
            getStudentName(b)
          )
        );
      setAllStudents(data);
      setStudents(data);
      return data;
    } catch (error) {
      console.error(
        "Student fetch error:",
        error
      );
      alert("Failed to load students");
      setAllStudents([]);
      setStudents([]);
      return [];
    } finally {
      setMasterLoading(false);
    }
  };
  const fetchDepartments = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!collegeId || !canView) {
      setDepartments([]);
      return [];
    }
    if (
      !canAccessCollege(
        collegeId,
        allowedCollegeOverride
      )
    ) {
      setDepartments([]);
      return [];
    }
    try {
      const snap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", collegeId)
        )
      );
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .sort((a, b) =>
          getDepartmentName(a).localeCompare(
            getDepartmentName(b)
          )
        );
      setDepartments(data);
      return data;
    } catch (error) {
      console.error(
        "Department fetch error:",
        error
      );
      alert("Failed to load departments");
      setDepartments([]);
      return [];
    }
  };
  const fetchBranches = async (
    departmentId,
    explicitDepartments = departments,
    allowedCollegeOverride = ""
  ) => {
    if (!departmentId || !canView) {
      setBranches([]);
      return [];
    }
    const department = explicitDepartments.find(
      (item) =>
        item.id === departmentId
    );
    if (!department) {
      setBranches([]);
      return [];
    }
    if (
      department.collegeId &&
      !canAccessCollege(
        department.collegeId,
        allowedCollegeOverride
      )
    ) {
      setBranches([]);
      return [];
    }
    try {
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
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .sort((a, b) =>
          getBranchName(a).localeCompare(
            getBranchName(b)
          )
        );
      setBranches(data);
      return data;
    } catch (error) {
      console.error(
        "Branch fetch error:",
        error
      );
      alert("Failed to load branches");
      setBranches([]);
      return [];
    }
  };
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
      setScopeError(
        "You cannot access hostels from another college."
      );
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
    explicitHostels = hostels,
    allowedCollegeOverride = ""
  ) => {
    if (!hostelId || !canView) {
      setRooms([]);
      return [];
    }
    const hostel = explicitHostels.find(
      (item) =>
        item.id === hostelId
    );
    if (
      !hostel ||
      !canAccessHostel(
        hostel,
        allowedCollegeOverride
      )
    ) {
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
  /* ============================================================
     ALLOCATION FETCHERS
  ============================================================ */
  const scopeAllocationData = (
    data,
    explicitScopedCollegeId = ""
  ) =>
    (data || []).filter((allocation) =>
      canAccessAllocation(
        allocation,
        explicitScopedCollegeId
      )
    );
  const fetchAllocationsByCollege = async (
    collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setAllocations([]);
      return [];
    }
    if (
      !isSuperAdmin &&
      (!collegeId ||
        !canAccessCollege(
          collegeId,
          allowedCollegeOverride
        ))
    ) {
      setAllocations([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (isSuperAdmin && !collegeId) {
        snap = await getDocs(
          collection(
            db,
            "hostel_allocations"
          )
        );
      } else {
        snap = await getDocs(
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
      }
      const data = scopeAllocationData(
        snap.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        })),
        allowedCollegeOverride
      );
      setAllocations(data);
      return data;
    } catch (error) {
      console.error(
        "Allocation fetch error:",
        error
      );
      alert(
        "Failed to load allocation records"
      );
      setAllocations([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  const fetchAllocationsByHostel = async (
    hostelId
  ) => {
    if (!hostelId) {
      return fetchAllocationsByCollege(
        filterCollegeId
      );
    }
    const hostel = hostels.find(
      (item) =>
        item.id === hostelId
    );
    if (!hostel || !canAccessHostel(hostel)) {
      setAllocations([]);
      alert(
        "You cannot access allocations for this hostel."
      );
      return [];
    }
    try {
      setLoading(true);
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
          )
        )
      );
      const data = scopeAllocationData(
        snap.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }))
      );
      setAllocations(data);
      return data;
    } catch (error) {
      console.error(
        "Hostel allocation filter error:",
        error
      );
      alert(
        "Failed to filter hostel allocation records"
      );
      setAllocations([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  const fetchAllocationsByRoom = async (
    roomId
  ) => {
    if (!roomId) {
      return fetchAllocationsByHostel(
        filterHostelId
      );
    }
    const room = rooms.find(
      (item) =>
        item.id === roomId
    );
    if (!room || !canAccessRoom(room)) {
      setAllocations([]);
      alert(
        "You cannot access allocations for this room."
      );
      return [];
    }
    try {
      setLoading(true);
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
          )
        )
      );
      const data = scopeAllocationData(
        snap.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }))
      );
      setAllocations(data);
      return data;
    } catch (error) {
      console.error(
        "Room allocation filter error:",
        error
      );
      alert(
        "Failed to filter room allocation records"
      );
      setAllocations([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FORM FILTERS / HANDLERS
  ============================================================ */
  const filterStudents = (
    collegeId,
    departmentId,
    branchId
  ) => {
    let data = [...allStudents];
    if (collegeId) {
      data = data.filter(
        (student) =>
          clean(student.collegeId) ===
          clean(collegeId)
      );
    }
    if (departmentId) {
      data = data.filter(
        (student) =>
          clean(student.departmentId) ===
          clean(departmentId)
      );
    }
    if (branchId) {
      data = data.filter(
        (student) =>
          clean(student.branchId) ===
          clean(branchId)
      );
    }
    setStudents(data);
  };
  const handleCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setForm((previous) => ({
      ...previous,
      collegeId,
      departmentId: "",
      branchId: "",
      studentId: "",
      hostelId: "",
      roomId: "",
    }));
    setDepartments([]);
    setBranches([]);
    setStudents([]);
    setAllStudents([]);
    setHostels([]);
    setRooms([]);
    if (collegeId) {
      await loadFormCollegeMasters(
        collegeId
      );
    }
  };
  const handleDepartmentChange = async (event) => {
    const departmentId = event.target.value;
    setForm((previous) => ({
      ...previous,
      departmentId,
      branchId: "",
      studentId: "",
    }));
    setBranches([]);
    filterStudents(
      form.collegeId,
      departmentId,
      ""
    );
    await fetchBranches(
      departmentId
    );
  };
  const handleBranchChange = (event) => {
    const branchId = event.target.value;
    setForm((previous) => ({
      ...previous,
      branchId,
      studentId: "",
    }));
    filterStudents(
      form.collegeId,
      form.departmentId,
      branchId
    );
  };
  const handleHostelChange = async (event) => {
    const hostelId = event.target.value;
    setForm((previous) => ({
      ...previous,
      hostelId,
      roomId: "",
    }));
    setRooms([]);
    await fetchRoomsByHostel(
      hostelId
    );
  };
  const handleFilterCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setFilterCollegeId(collegeId);
    setFilterHostelId("");
    setFilterRoomId("");
    setSearchText("");
    setHostels([]);
    setRooms([]);
    if (collegeId) {
      await fetchHostelsByCollege(
        collegeId
      );
    }
    await fetchAllocationsByCollege(
      collegeId
    );
  };
  const handleFilterHostelChange = async (event) => {
    const hostelId = event.target.value;
    setFilterHostelId(hostelId);
    setFilterRoomId("");
    setRooms([]);
    if (hostelId) {
      await fetchRoomsByHostel(
        hostelId
      );
    }
    await fetchAllocationsByHostel(
      hostelId
    );
  };
  const handleFilterRoomChange = async (event) => {
    const roomId = event.target.value;
    setFilterRoomId(roomId);
    await fetchAllocationsByRoom(
      roomId
    );
  };
  const handleChange = (event) => {
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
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
        "You cannot manage hostel allocation for another college."
      );
      return false;
    }
    if (!form.departmentId) {
      alert("Please select department");
      return false;
    }
    const department = departments.find(
      (item) =>
        item.id === form.departmentId
    );
    if (!department) {
      alert(
        "The selected department is outside your permitted scope."
      );
      return false;
    }
    if (
      department.collegeId &&
      clean(department.collegeId) !==
        clean(form.collegeId)
    ) {
      alert(
        "Selected department does not belong to the selected college."
      );
      return false;
    }
    if (!form.branchId) {
      alert("Please select branch");
      return false;
    }
    const branch = branches.find(
      (item) =>
        item.id === form.branchId
    );
    if (!branch) {
      alert(
        "The selected branch is outside your permitted scope."
      );
      return false;
    }
    if (
      branch.departmentId &&
      clean(branch.departmentId) !==
        clean(form.departmentId)
    ) {
      alert(
        "Selected branch does not belong to the selected department."
      );
      return false;
    }
    if (!form.studentId) {
      alert("Please select student");
      return false;
    }
    const student = students.find(
      (item) =>
        item.id === form.studentId
    );
    if (!student) {
      alert(
        "The selected student is outside your permitted academic scope."
      );
      return false;
    }
    if (
      student.collegeId &&
      clean(student.collegeId) !==
        clean(form.collegeId)
    ) {
      alert(
        "Selected student does not belong to the selected college."
      );
      return false;
    }
    if (
      student.departmentId &&
      clean(student.departmentId) !==
        clean(form.departmentId)
    ) {
      alert(
        "Selected student does not belong to the selected department."
      );
      return false;
    }
    if (
      student.branchId &&
      clean(student.branchId) !==
        clean(form.branchId)
    ) {
      alert(
        "Selected student does not belong to the selected branch."
      );
      return false;
    }
    if (!form.hostelId) {
      alert("Please select hostel");
      return false;
    }
    const hostel = hostels.find(
      (item) =>
        item.id === form.hostelId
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
    if (!form.roomId) {
      alert("Please select room");
      return false;
    }
    const room = rooms.find(
      (item) =>
        item.id === form.roomId
    );
    if (!room || !canAccessRoom(room)) {
      alert(
        "The selected room is outside your permitted scope."
      );
      return false;
    }
    if (
      room.hostelId &&
      clean(room.hostelId) !==
        clean(form.hostelId)
    ) {
      alert(
        "Selected room does not belong to the selected hostel."
      );
      return false;
    }
    if (!form.bedNumber.trim()) {
      alert("Please enter bed number");
      return false;
    }
    if (!form.joiningDate) {
      alert("Please select joining date");
      return false;
    }
    return true;
  };
  const checkStudentAlreadyAllocated = async () => {
    if (
      form.allocationStatus !==
      "Active"
    ) {
      return false;
    }
    const snap = await getDocs(
      query(
        collection(
          db,
          "hostel_allocations"
        ),
        where(
          "studentId",
          "==",
          form.studentId
        ),
        where(
          "allocationStatus",
          "==",
          "Active"
        )
      )
    );
    const duplicate = snap.docs.find(
      (item) =>
        item.id !== editId
    );
    return Boolean(duplicate);
  };
  const checkBedAlreadyAllocated = async () => {
    if (
      form.allocationStatus !==
      "Active"
    ) {
      return false;
    }
    const snap = await getDocs(
      query(
        collection(
          db,
          "hostel_allocations"
        ),
        where(
          "roomId",
          "==",
          form.roomId
        ),
        where(
          "bedNumber",
          "==",
          form.bedNumber.trim()
        ),
        where(
          "allocationStatus",
          "==",
          "Active"
        )
      )
    );
    const duplicate = snap.docs.find(
      (item) =>
        item.id !== editId
    );
    return Boolean(duplicate);
  };
  /* ============================================================
     ROOM / HOSTEL SUMMARY HELPERS
  ============================================================ */
  const getRoomStatus = (
    capacity,
    occupiedSeats,
    oldStatus
  ) => {
    if (
      oldStatus ===
      "Under Maintenance"
    ) {
      return "Under Maintenance";
    }
    if (
      oldStatus === "Blocked"
    ) {
      return "Blocked";
    }
    const cap = Number(
      capacity || 0
    );
    const occupied = Number(
      occupiedSeats || 0
    );
    if (occupied <= 0) {
      return "Available";
    }
    if (occupied >= cap) {
      return "Full";
    }
    return "Partially Occupied";
  };
  const updateRoomSummary = async (
    roomId
  ) => {
    if (!roomId) {
      return;
    }
    const roomSnap = await getDoc(
      doc(
        db,
        "hostel_rooms",
        roomId
      )
    );
    if (!roomSnap.exists()) {
      return;
    }
    const roomData = {
      id: roomSnap.id,
      ...roomSnap.data(),
    };
    if (!canAccessRoom(roomData)) {
      throw new Error(
        "You cannot update a room outside your permitted college."
      );
    }
    const allocationSnap = await getDocs(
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
    const activeAllocations =
      scopeAllocationData(
        allocationSnap.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        )
      );
    const occupiedSeats =
      activeAllocations.length;
    const capacity =
      Number(
        roomData.capacity || 0
      );
    const vacantSeats =
      capacity -
      occupiedSeats;
    await updateDoc(
      doc(
        db,
        "hostel_rooms",
        roomId
      ),
      {
        occupiedSeats,
        vacantSeats,
        roomStatus:
          getRoomStatus(
            capacity,
            occupiedSeats,
            roomData.roomStatus
          ),
        updatedAt:
          serverTimestamp(),
      }
    );
  };
  const updateHostelSummary = async (
    hostelId
  ) => {
    if (!hostelId) {
      return;
    }
    const hostelSnap = await getDoc(
      doc(
        db,
        "hostels",
        hostelId
      )
    );
    if (!hostelSnap.exists()) {
      return;
    }
    const hostel = {
      id: hostelSnap.id,
      ...hostelSnap.data(),
    };
    if (!canAccessHostel(hostel)) {
      throw new Error(
        "You cannot update a hostel outside your permitted college."
      );
    }
    const roomSnap = await getDocs(
      query(
        collection(db, "hostel_rooms"),
        where(
          "hostelId",
          "==",
          hostelId
        )
      )
    );
    const roomData = roomSnap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter(canAccessRoom);
    const totalRooms =
      roomData.length;
    const occupiedRooms =
      roomData.filter(
        (room) =>
          Number(
            room.occupiedSeats || 0
          ) > 0
      ).length;
    const vacantRooms =
      totalRooms -
      occupiedRooms;
    const totalCapacity =
      roomData.reduce(
        (sum, room) =>
          sum +
          Number(
            room.capacity || 0
          ),
        0
      );
    const occupiedSeats =
      roomData.reduce(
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
    await updateDoc(
      doc(
        db,
        "hostels",
        hostelId
      ),
      {
        totalRooms,
        occupiedRooms,
        vacantRooms,
        capacity:
          totalCapacity,
        occupiedSeats,
        vacantSeats,
        updatedAt:
          serverTimestamp(),
      }
    );
  };
  const checkRoomCapacity = async () => {
    if (
      form.allocationStatus !==
      "Active"
    ) {
      return true;
    }
    const roomSnap = await getDoc(
      doc(
        db,
        "hostel_rooms",
        form.roomId
      )
    );
    if (!roomSnap.exists()) {
      alert("Selected room not found");
      return false;
    }
    const roomData = {
      id: roomSnap.id,
      ...roomSnap.data(),
    };
    if (!canAccessRoom(roomData)) {
      alert(
        "Selected room is outside your permitted scope."
      );
      return false;
    }
    if (
      roomData.roomStatus ===
        "Under Maintenance" ||
      roomData.roomStatus ===
        "Blocked"
    ) {
      alert(
        "Selected room is not available for allocation"
      );
      return false;
    }
    const allocationSnap = await getDocs(
      query(
        collection(
          db,
          "hostel_allocations"
        ),
        where(
          "roomId",
          "==",
          form.roomId
        ),
        where(
          "allocationStatus",
          "==",
          "Active"
        )
      )
    );
    const activeAllocations =
      allocationSnap.docs.filter(
        (item) =>
          item.id !== editId
      ).length;
    if (
      activeAllocations >=
      Number(
        roomData.capacity || 0
      )
    ) {
      alert(
        "Selected room is already full"
      );
      return false;
    }
    return true;
  };
  /* ============================================================
     ADD
  ============================================================ */
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canManageAllocation) {
      alert(
        "Student role has read-only access to Hostel Allocation."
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
      const alreadyAllocated =
        await checkStudentAlreadyAllocated();
      if (alreadyAllocated) {
        alert(
          "This student already has an active hostel allocation"
        );
        return;
      }
      const bedAllocated =
        await checkBedAlreadyAllocated();
      if (bedAllocated) {
        alert(
          "This bed is already allocated in this room"
        );
        return;
      }
      const capacityAvailable =
        await checkRoomCapacity();
      if (!capacityAvailable) {
        return;
      }
      const college = colleges.find(
        (item) =>
          item.id ===
          form.collegeId
      );
      const department =
        departments.find(
          (item) =>
            item.id ===
            form.departmentId
        );
      const branch = branches.find(
        (item) =>
          item.id ===
          form.branchId
      );
      const student = students.find(
        (item) =>
          item.id ===
          form.studentId
      );
      const hostel = hostels.find(
        (item) =>
          item.id ===
          form.hostelId
      );
      const room = rooms.find(
        (item) =>
          item.id ===
          form.roomId
      );
      await addDoc(
        collection(
          db,
          "hostel_allocations"
        ),
        {
          ...form,
          bedNumber:
            form.bedNumber.trim(),
          collegeName:
            getCollegeName(college),
          departmentName:
            getDepartmentName(
              department
            ),
          branchName:
            getBranchName(branch),
          studentName:
            getStudentName(student),
          studentEmail:
            student?.email || "",
          studentMobile:
            student?.mobile ||
            student?.phone ||
            "",
          studentRoll:
            getStudentRoll(student),
          hostelName:
            hostel?.hostelName || "",
          hostelCode:
            hostel?.hostelCode || "",
          roomNumber:
            room?.roomNumber || "",
          roomType:
            room?.roomType || "",
          createdAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      await updateRoomSummary(
        form.roomId
      );
      await updateHostelSummary(
        form.hostelId
      );
      alert(
        "Student allocated successfully"
      );
      resetForm();
      await refreshCurrentAllocations();
    } catch (error) {
      console.error(
        "Allocation add error:",
        error
      );
      alert(
        "Failed to allocate student: " +
          error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = async (
    allocation
  ) => {
    if (!canManageAllocation) {
      alert(
        "Student role has read-only access to Hostel Allocation."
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
      !allocation ||
      !canAccessAllocation(
        allocation
      )
    ) {
      alert(
        "You cannot edit this allocation."
      );
      return;
    }
    const [
      departmentData,
      studentData,
      hostelData,
    ] = await Promise.all([
      fetchDepartments(
        allocation.collegeId
      ),
      fetchStudentsByCollege(
        allocation.collegeId
      ),
      fetchHostelsByCollege(
        allocation.collegeId
      ),
    ]);
    const department =
      departmentData.find(
        (item) =>
          item.id ===
          allocation.departmentId
      );
    if (!department) {
      alert(
        "Allocation department is outside your permitted scope."
      );
      return;
    }
    const branchData =
      await fetchBranches(
        allocation.departmentId,
        departmentData,
        allocation.collegeId
      );
    const hostel =
      hostelData.find(
        (item) =>
          item.id ===
          allocation.hostelId
      );
    if (!hostel) {
      alert(
        "Allocation hostel is outside your permitted scope."
      );
      return;
    }
    const roomData =
      await fetchRoomsByHostel(
        allocation.hostelId,
        hostelData,
        allocation.collegeId
      );
    const student =
      studentData.find(
        (item) =>
          item.id ===
          allocation.studentId
      );
    if (!student) {
      alert(
        "Allocation student is outside your permitted scope."
      );
      return;
    }
    setEditId(
      allocation.id
    );
    setForm({
      collegeId:
        allocation.collegeId || "",
      departmentId:
        allocation.departmentId || "",
      branchId:
        allocation.branchId || "",
      studentId:
        allocation.studentId || "",
      hostelId:
        allocation.hostelId || "",
      roomId:
        allocation.roomId || "",
      bedNumber:
        allocation.bedNumber || "",
      joiningDate:
        allocation.joiningDate || "",
      guardianName:
        allocation.guardianName || "",
      guardianContact:
        allocation.guardianContact || "",
      emergencyContact:
        allocation.emergencyContact || "",
      allocationStatus:
        allocation.allocationStatus ||
        "Active",
      remarks:
        allocation.remarks || "",
    });
    setBranches(branchData);
    setRooms(roomData);
    filterStudents(
      allocation.collegeId,
      allocation.departmentId,
      allocation.branchId
    );
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  /* ============================================================
     UPDATE
  ============================================================ */
  const handleUpdate = async (event) => {
    event.preventDefault();
    if (!canManageAllocation) {
      alert(
        "Student role has read-only access to Hostel Allocation."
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
      allocations.find(
        (item) =>
          item.id === editId
      );
    if (
      !oldRecord ||
      !canAccessAllocation(
        oldRecord
      )
    ) {
      alert(
        "You cannot update this allocation."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const alreadyAllocated =
        await checkStudentAlreadyAllocated();
      if (alreadyAllocated) {
        alert(
          "This student already has an active hostel allocation"
        );
        return;
      }
      const bedAllocated =
        await checkBedAlreadyAllocated();
      if (bedAllocated) {
        alert(
          "This bed is already allocated in this room"
        );
        return;
      }
      const capacityAvailable =
        await checkRoomCapacity();
      if (!capacityAvailable) {
        return;
      }
      const oldRoomId =
        oldRecord?.roomId;
      const oldHostelId =
        oldRecord?.hostelId;
      const college = colleges.find(
        (item) =>
          item.id ===
          form.collegeId
      );
      const department =
        departments.find(
          (item) =>
            item.id ===
            form.departmentId
        );
      const branch = branches.find(
        (item) =>
          item.id ===
          form.branchId
      );
      const student = students.find(
        (item) =>
          item.id ===
          form.studentId
      );
      const hostel = hostels.find(
        (item) =>
          item.id ===
          form.hostelId
      );
      const room = rooms.find(
        (item) =>
          item.id ===
          form.roomId
      );
      await updateDoc(
        doc(
          db,
          "hostel_allocations",
          editId
        ),
        {
          ...form,
          bedNumber:
            form.bedNumber.trim(),
          collegeName:
            getCollegeName(college) ||
            oldRecord.collegeName ||
            "",
          departmentName:
            getDepartmentName(
              department
            ) ||
            oldRecord.departmentName ||
            "",
          branchName:
            getBranchName(branch) ||
            oldRecord.branchName ||
            "",
          studentName:
            getStudentName(student) ||
            oldRecord.studentName ||
            "",
          studentEmail:
            student?.email ||
            oldRecord.studentEmail ||
            "",
          studentMobile:
            student?.mobile ||
            student?.phone ||
            oldRecord.studentMobile ||
            "",
          studentRoll:
            getStudentRoll(student) ||
            oldRecord.studentRoll ||
            "",
          hostelName:
            hostel?.hostelName ||
            oldRecord.hostelName ||
            "",
          hostelCode:
            hostel?.hostelCode ||
            oldRecord.hostelCode ||
            "",
          roomNumber:
            room?.roomNumber ||
            oldRecord.roomNumber ||
            "",
          roomType:
            room?.roomType ||
            oldRecord.roomType ||
            "",
          updatedAt:
            serverTimestamp(),
        }
      );
      await updateRoomSummary(
        form.roomId
      );
      await updateHostelSummary(
        form.hostelId
      );
      if (
        oldRoomId &&
        oldRoomId !==
          form.roomId
      ) {
        await updateRoomSummary(
          oldRoomId
        );
      }
      if (
        oldHostelId &&
        oldHostelId !==
          form.hostelId
      ) {
        await updateHostelSummary(
          oldHostelId
        );
      }
      alert(
        "Allocation updated successfully"
      );
      resetForm();
      await refreshCurrentAllocations();
    } catch (error) {
      console.error(
        "Allocation update error:",
        error
      );
      alert(
        "Failed to update allocation: " +
          error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (
    allocation
  ) => {
    if (!canManageAllocation) {
      alert(
        "Student role has read-only access to Hostel Allocation."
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
      !allocation ||
      !canAccessAllocation(
        allocation
      )
    ) {
      alert(
        "You cannot delete this allocation."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this allocation record?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(
        allocation.id
      );
      await deleteDoc(
        doc(
          db,
          "hostel_allocations",
          allocation.id
        )
      );
      await updateRoomSummary(
        allocation.roomId
      );
      await updateHostelSummary(
        allocation.hostelId
      );
      alert(
        "Allocation deleted successfully"
      );
      if (
        editId ===
        allocation.id
      ) {
        resetForm();
      }
      await refreshCurrentAllocations();
    } catch (error) {
      console.error(
        "Allocation delete error:",
        error
      );
      alert(
        "Failed to delete allocation: " +
          error.message
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     CURRENT FILTER REFRESH
  ============================================================ */
  const refreshCurrentAllocations =
    async () => {
      if (filterRoomId) {
        await fetchAllocationsByRoom(
          filterRoomId
        );
        return;
      }
      if (filterHostelId) {
        await fetchAllocationsByHostel(
          filterHostelId
        );
        return;
      }
      await fetchAllocationsByCollege(
        filterCollegeId
      );
    };
  /* ============================================================
     FILTERED ALLOCATIONS / STATS
  ============================================================ */
  const filteredAllocations =
    useMemo(() => {
      return allocations.filter(
        (item) => {
          if (
            !canAccessAllocation(
              item
            )
          ) {
            return false;
          }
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
            ${item.bedNumber || ""}
            ${item.allocationStatus || ""}
          `.toLowerCase();
          return text.includes(
            searchText.toLowerCase()
          );
        }
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      allocations,
      searchText,
      activeRole,
      scopedCollegeId,
      loggedInUser?.id,
    ]);
  const stats = useMemo(() => {
    const total =
      allocations.length;
    const active =
      allocations.filter(
        (allocation) =>
          allocation.allocationStatus ===
          "Active"
      ).length;
    const left =
      allocations.filter(
        (allocation) =>
          allocation.allocationStatus ===
          "Left"
      ).length;
    const shifted =
      allocations.filter(
        (allocation) =>
          allocation.allocationStatus ===
          "Shifted"
      ).length;
    return {
      total,
      active,
      left,
      shifted,
    };
  }, [allocations]);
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
              Loading Hostel Allocation...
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
              Hostel Allocation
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
    <div className="container-fluid hostel-allocation-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Allocation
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
                        ? "Edit Hostel Allocation"
                        : "Hostel Allocation Manager"}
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
                        Own allocation only
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {canManageAllocation &&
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
                          name="departmentId"
                          required
                          value={form.departmentId}
                          onChange={
                            handleDepartmentChange
                          }
                        >
                          <option value="">
                            Select Department
                          </option>
                          {departments.map(
                            (department) => (
                              <option
                                key={department.id}
                                value={department.id}
                              >
                                {getDepartmentName(
                                  department
                                )}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="branchId"
                          required
                          value={form.branchId}
                          onChange={
                            handleBranchChange
                          }
                        >
                          <option value="">
                            Select Branch
                          </option>
                          {branches.map(
                            (branch) => (
                              <option
                                key={branch.id}
                                value={branch.id}
                              >
                                {getBranchName(
                                  branch
                                )}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="studentId"
                          required
                          value={form.studentId}
                          onChange={handleChange}
                          disabled={masterLoading}
                        >
                          <option value="">
                            {masterLoading
                              ? "Loading Students..."
                              : "Select Student"}
                          </option>
                          {students.map(
                            (student) => (
                              <option
                                key={student.id}
                                value={student.id}
                              >
                                {getStudentName(
                                  student
                                )}
                                {getStudentRoll(
                                  student
                                )
                                  ? ` - ${getStudentRoll(
                                      student
                                    )}`
                                  : ""}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="hostelId"
                          required
                          value={form.hostelId}
                          onChange={
                            handleHostelChange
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
                          required
                          value={form.roomId}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select Room
                          </option>
                          {rooms.map(
                            (room) => (
                              <option
                                key={room.id}
                                value={room.id}
                              >
                                Room{" "}
                                {room.roomNumber} -{" "}
                                {room.roomType} - Vacant{" "}
                                {room.vacantSeats ??
                                  0}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="bedNumber"
                          placeholder="Bed Number"
                          required
                          value={form.bedNumber}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="date"
                          className="form-control"
                          name="joiningDate"
                          required
                          value={form.joiningDate}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="guardianName"
                          placeholder="Guardian Name"
                          value={form.guardianName}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="guardianContact"
                          placeholder="Guardian Contact"
                          value={form.guardianContact}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="emergencyContact"
                          placeholder="Emergency Contact"
                          value={form.emergencyContact}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="allocationStatus"
                          value={
                            form.allocationStatus
                          }
                          onChange={handleChange}
                        >
                          {ALLOCATION_STATUS.map(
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
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-9 mb-2">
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
                                ? "Update Allocation"
                                : "Allocate Student"}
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
                      ? "You can view only your own hostel allocation. Allocation management is read-only for Student role."
                      : canEdit
                        ? "Use the Edit action from the table to modify an existing Hostel Allocation."
                        : "You have view-only access. Hostel Allocation creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Allocations:</b>{" "}
                      {stats.total}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Active:</b>{" "}
                      {stats.active}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Left:</b>{" "}
                      {stats.left}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Shifted:</b>{" "}
                      {stats.shifted}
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
                        !filterCollegeId &&
                        !isSuperAdmin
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
                      value={filterRoomId}
                      onChange={
                        handleFilterRoomChange
                      }
                    >
                      <option value="">
                        Show All Rooms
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
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search student, roll, hostel, room, bed"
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
                        refreshCurrentAllocations
                      }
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
                    Loading allocation records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover hostel-allocation-table">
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
                          <th>Emergency</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAllocations.length ===
                        0 ? (
                          <tr>
                            <td
                              colSpan="12"
                              className="text-center"
                            >
                              No allocation record found
                            </td>
                          </tr>
                        ) : (
                          filteredAllocations.map(
                            (allocation) => (
                              <tr
                                key={allocation.id}
                              >
                                <td>
                                  {
                                    allocation.collegeName
                                  }
                                </td>
                                <td>
                                  {
                                    allocation.departmentName
                                  }
                                </td>
                                <td>
                                  {
                                    allocation.branchName
                                  }
                                </td>
                                <td>
                                  {
                                    allocation.studentName
                                  }
                                  <br />
                                  <small>
                                    {allocation.studentRoll ||
                                      "-"}
                                    {allocation.studentEmail
                                      ? ` | ${allocation.studentEmail}`
                                      : ""}
                                  </small>
                                </td>
                                <td>
                                  {
                                    allocation.hostelName
                                  }
                                  <br />
                                  <small>
                                    {
                                      allocation.hostelCode
                                    }
                                  </small>
                                </td>
                                <td>
                                  {
                                    allocation.roomNumber
                                  }
                                  <br />
                                  <small>
                                    {
                                      allocation.roomType
                                    }
                                  </small>
                                </td>
                                <td>
                                  {
                                    allocation.bedNumber
                                  }
                                </td>
                                <td>
                                  {
                                    allocation.joiningDate
                                  }
                                </td>
                                <td>
                                  {allocation.guardianName ||
                                    "-"}
                                  <br />
                                  <small>
                                    {allocation.guardianContact ||
                                      ""}
                                  </small>
                                </td>
                                <td>
                                  {allocation.emergencyContact ||
                                    "-"}
                                </td>
                                <td>
                                  {
                                    allocation.allocationStatus
                                  }
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap hostel-allocation-actions">
                                    {canManageAllocation &&
                                      canEdit && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning mr-2 mb-1"
                                          onClick={() =>
                                            handleEdit(
                                              allocation
                                            )
                                          }
                                        >
                                          ✏️
                                        </button>
                                      )}
                                    {canManageAllocation &&
                                      canDelete && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger mb-1"
                                          disabled={
                                            deletingId ===
                                            allocation.id
                                          }
                                          onClick={() =>
                                            handleDelete(
                                              allocation
                                            )
                                          }
                                        >
                                          {deletingId ===
                                          allocation.id
                                            ? "..."
                                            : "🗑"}
                                        </button>
                                      )}
                                    {(!canManageAllocation ||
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
        .hostel-allocation-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-allocation-page .hostel-allocation-table {
          min-width: 1550px;
        }
        .hostel-allocation-page .hostel-allocation-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .hostel-allocation-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-allocation-page .form-control,
          .hostel-allocation-page .btn {
            min-width: 0;
          }
          .hostel-allocation-page .btn {
            white-space: normal;
          }
          .hostel-allocation-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-allocation-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelAllocation;
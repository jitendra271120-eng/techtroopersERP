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
const ROOM_TYPES = [
  "Single Seater",
  "Double Seater",
  "Triple Seater",
  "Four Seater",
  "Dormitory",
];
const ROOM_STATUS = [
  "Available",
  "Partially Occupied",
  "Full",
  "Under Maintenance",
  "Blocked",
];
const FACILITIES = [
  "Fan",
  "Light",
  "Bed",
  "Study Table",
  "Chair",
  "Cupboard",
  "Attached Washroom",
  "WiFi",
  "AC",
  "Geyser",
];
const emptyForm = {
  collegeId: "",
  hostelId: "",
  roomNumber: "",
  floorNumber: "",
  roomType: "",
  capacity: "",
  occupiedSeats: "0",
  roomStatus: "Available",
  facilities: [],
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
export const RoomManagement = () => {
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
  // Room Management is administrative master data.
  // Student role remains read-only even if broad page permissions
  // are accidentally granted.
  const canManageRooms = !isStudentRole;
  /* ============================================================
     AUTH / COLLEGE SCOPE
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
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterHostelId, setFilterHostelId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [hostelLoading, setHostelLoading] = useState(false);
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
            "Please login to ERP to access Room Management."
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
            "Room Management profile load error:",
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
    if ((!canEdit || !canManageRooms) && editId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canManageRooms, editId]);
  /* ============================================================
     RESET / SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setHostels([]);
    setRooms([]);
    setScopedCollegeId("");
    setForm(emptyForm);
    setEditId(null);
    setFilterCollegeId("");
    setFilterHostelId("");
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
    if (collegeForForm) {
      fetchHostelsByCollege(collegeForForm);
    } else {
      setHostels([]);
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
  const canAccessHostel = (hostel) => {
    if (!canView || !hostel) {
      return false;
    }
    const targetCollegeId =
      clean(hostel.collegeId) ||
      clean(scopedCollegeId);
    if (!targetCollegeId) {
      return isSuperAdmin;
    }
    return canAccessCollege(targetCollegeId);
  };
  const canAccessRoom = (room) => {
    if (!canView || !room) {
      return false;
    }
    const targetCollegeId =
      clean(room.collegeId) ||
      clean(scopedCollegeId);
    if (!targetCollegeId) {
      return isSuperAdmin;
    }
    return canAccessCollege(targetCollegeId);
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
        setHostels([]);
        await fetchRoomsByCollege("");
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
        fetchRoomsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
      ]);
    } catch (error) {
      console.error(
        "Room Management role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Room Management access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FETCH HOSTELS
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
      setScopeError(
        "You cannot access hostels from another college."
      );
      return [];
    }
    try {
      setHostelLoading(true);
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
        .filter(canAccessHostel)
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
      setHostelLoading(false);
    }
  };
  /* ============================================================
     FETCH ROOMS
  ============================================================ */
  const fetchRoomsByCollege = async (
    collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setRooms([]);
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
      setRooms([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (isSuperAdmin && !collegeId) {
        snap = await getDocs(
          collection(db, "hostel_rooms")
        );
      } else {
        snap = await getDocs(
          query(
            collection(db, "hostel_rooms"),
            where("collegeId", "==", collegeId)
          )
        );
      }
      const data = snap.docs
        .map((item) => ({
          id: item.id,
          ...item.data(),
        }))
        .filter(canAccessRoom)
        .sort((a, b) => {
          const hostelCompare = String(
            a.hostelName || ""
          ).localeCompare(
            String(b.hostelName || "")
          );
          if (hostelCompare !== 0) {
            return hostelCompare;
          }
          return String(
            a.roomNumber || ""
          ).localeCompare(
            String(b.roomNumber || "")
          );
        });
      setRooms(data);
      return data;
    } catch (error) {
      console.error(
        "Room fetch error:",
        error
      );
      alert(
        "Failed to load room records"
      );
      setRooms([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  const fetchRoomsByHostel = async (
    hostelId
  ) => {
    if (!canView) {
      setRooms([]);
      return [];
    }
    if (!hostelId) {
      return fetchRoomsByCollege(
        filterCollegeId
      );
    }
    const hostel = hostels.find(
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
      setLoading(true);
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
        "Room filter error:",
        error
      );
      alert(
        "Failed to filter room records"
      );
      setRooms([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FORM / FILTER HANDLERS
  ============================================================ */
  const handleChange = (event) => {
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
  };
  const handleCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setForm((previous) => ({
      ...previous,
      collegeId,
      hostelId: "",
    }));
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(collegeId);
    }
  };
  const handleFilterCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setFilterCollegeId(collegeId);
    setFilterHostelId("");
    setSearchText("");
    setHostels([]);
    if (collegeId) {
      await fetchHostelsByCollege(collegeId);
    }
    await fetchRoomsByCollege(collegeId);
  };
  const handleFilterHostelChange = async (event) => {
    const hostelId = event.target.value;
    setFilterHostelId(hostelId);
    if (hostelId) {
      await fetchRoomsByHostel(hostelId);
    } else {
      await fetchRoomsByCollege(filterCollegeId);
    }
  };
  const handleFacilityChange = (facility) => {
    setForm((previous) => {
      const alreadySelected =
        previous.facilities.includes(
          facility
        );
      return {
        ...previous,
        facilities:
          alreadySelected
            ? previous.facilities.filter(
                (item) =>
                  item !== facility
              )
            : [
                ...previous.facilities,
                facility,
              ],
      };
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
        "You cannot manage rooms for another college."
      );
      return false;
    }
    if (!form.hostelId) {
      alert("Please select hostel");
      return false;
    }
    const selectedHostel = hostels.find(
      (hostel) =>
        hostel.id === form.hostelId
    );
    if (!selectedHostel) {
      alert(
        "The selected hostel is outside your permitted scope."
      );
      return false;
    }
    if (!canAccessHostel(selectedHostel)) {
      alert(
        "You cannot manage rooms for this hostel."
      );
      return false;
    }
    if (
      selectedHostel.collegeId &&
      clean(selectedHostel.collegeId) !==
        clean(form.collegeId)
    ) {
      alert(
        "Selected hostel does not belong to the selected college."
      );
      return false;
    }
    if (!form.roomNumber.trim()) {
      alert("Please enter room number");
      return false;
    }
    if (
      form.floorNumber === "" ||
      Number(form.floorNumber) < 0
    ) {
      alert(
        "Please enter valid floor number"
      );
      return false;
    }
    if (!form.roomType) {
      alert("Please select room type");
      return false;
    }
    if (
      !form.capacity ||
      Number(form.capacity) <= 0
    ) {
      alert(
        "Please enter valid capacity"
      );
      return false;
    }
    if (
      Number(
        form.occupiedSeats || 0
      ) < 0
    ) {
      alert(
        "Occupied seats cannot be negative"
      );
      return false;
    }
    if (
      Number(
        form.occupiedSeats || 0
      ) >
      Number(
        form.capacity || 0
      )
    ) {
      alert(
        "Occupied seats cannot be greater than capacity"
      );
      return false;
    }
    return true;
  };
  const getAutoRoomStatus = (
    capacity,
    occupiedSeats,
    selectedStatus
  ) => {
    if (
      selectedStatus ===
      "Under Maintenance"
    ) {
      return "Under Maintenance";
    }
    if (
      selectedStatus === "Blocked"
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
  const checkDuplicateRoom = async () => {
    const snap = await getDocs(
      query(
        collection(db, "hostel_rooms"),
        where(
          "hostelId",
          "==",
          form.hostelId
        ),
        where(
          "roomNumber",
          "==",
          form.roomNumber.trim()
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
     HOSTEL SUMMARY SYNC
  ============================================================ */
  const updateHostelSummary = async (
    hostelId
  ) => {
    if (!hostelId) {
      return;
    }
    try {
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
          "You cannot update summary for a hostel outside your permitted college."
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
        .map((item) => item.data())
        .filter((room) => {
          if (!room?.collegeId) {
            return true;
          }
          return canAccessCollege(
            room.collegeId
          );
        });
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
    } catch (error) {
      console.error(
        "Hostel summary update error:",
        error
      );
      throw error;
    }
  };
  /* ============================================================
     ADD
  ============================================================ */
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canManageRooms) {
      alert(
        "Student role has read-only access to Room Management."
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
      const isDuplicate =
        await checkDuplicateRoom();
      if (isDuplicate) {
        alert(
          "Room number already exists in this hostel"
        );
        return;
      }
      const college = colleges.find(
        (item) =>
          item.id ===
          form.collegeId
      );
      const hostel = hostels.find(
        (item) =>
          item.id ===
          form.hostelId
      );
      if (!hostel || !canAccessHostel(hostel)) {
        alert(
          "The selected hostel is outside your permitted scope."
        );
        return;
      }
      const capacity = Number(
        form.capacity || 0
      );
      const occupiedSeats =
        Number(
          form.occupiedSeats || 0
        );
      const vacantSeats =
        capacity -
        occupiedSeats;
      await addDoc(
        collection(
          db,
          "hostel_rooms"
        ),
        {
          ...form,
          roomNumber:
            form.roomNumber.trim(),
          floorNumber:
            Number(
              form.floorNumber || 0
            ),
          capacity,
          occupiedSeats,
          vacantSeats,
          roomStatus:
            getAutoRoomStatus(
              capacity,
              occupiedSeats,
              form.roomStatus
            ),
          collegeName:
            getCollegeName(college),
          hostelName:
            hostel?.hostelName || "",
          hostelCode:
            hostel?.hostelCode || "",
          createdAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      await updateHostelSummary(
        form.hostelId
      );
      alert(
        "Room added successfully"
      );
      resetForm();
      if (filterHostelId) {
        await fetchRoomsByHostel(
          filterHostelId
        );
      } else {
        await fetchRoomsByCollege(
          filterCollegeId
        );
      }
    } catch (error) {
      console.error(
        "Room add error:",
        error
      );
      alert(
        "Failed to add room: " +
          error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = async (room) => {
    if (!canManageRooms) {
      alert(
        "Student role has read-only access to Room Management."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (!room || !canAccessRoom(room)) {
      alert(
        "You cannot edit this room."
      );
      return;
    }
    const allowedHostels =
      await fetchHostelsByCollege(
        room.collegeId
      );
    const targetHostel =
      allowedHostels.find(
        (hostel) =>
          hostel.id ===
          room.hostelId
      );
    if (!targetHostel) {
      alert(
        "The room's hostel is outside your permitted scope."
      );
      return;
    }
    setForm({
      collegeId:
        room.collegeId || "",
      hostelId:
        room.hostelId || "",
      roomNumber:
        room.roomNumber || "",
      floorNumber:
        room.floorNumber ?? "",
      roomType:
        room.roomType || "",
      capacity:
        room.capacity ?? "",
      occupiedSeats:
        room.occupiedSeats ?? "0",
      roomStatus:
        room.roomStatus ||
        "Available",
      facilities:
        Array.isArray(
          room.facilities
        )
          ? room.facilities
          : [],
      remarks:
        room.remarks || "",
    });
    setEditId(room.id);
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
    if (!canManageRooms) {
      alert(
        "Student role has read-only access to Room Management."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const oldRecord = rooms.find(
      (room) =>
        room.id === editId
    );
    if (!oldRecord || !canAccessRoom(oldRecord)) {
      alert(
        "You cannot update this room."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const isDuplicate =
        await checkDuplicateRoom();
      if (isDuplicate) {
        alert(
          "Room number already exists in this hostel"
        );
        return;
      }
      const college = colleges.find(
        (item) =>
          item.id ===
          form.collegeId
      );
      const hostel = hostels.find(
        (item) =>
          item.id ===
          form.hostelId
      );
      if (!hostel || !canAccessHostel(hostel)) {
        alert(
          "The selected hostel is outside your permitted scope."
        );
        return;
      }
      const oldHostelId =
        oldRecord?.hostelId;
      const capacity = Number(
        form.capacity || 0
      );
      const occupiedSeats =
        Number(
          form.occupiedSeats || 0
        );
      const vacantSeats =
        capacity -
        occupiedSeats;
      await updateDoc(
        doc(
          db,
          "hostel_rooms",
          editId
        ),
        {
          ...form,
          roomNumber:
            form.roomNumber.trim(),
          floorNumber:
            Number(
              form.floorNumber || 0
            ),
          capacity,
          occupiedSeats,
          vacantSeats,
          roomStatus:
            getAutoRoomStatus(
              capacity,
              occupiedSeats,
              form.roomStatus
            ),
          collegeName:
            getCollegeName(college) ||
            oldRecord.collegeName ||
            "",
          hostelName:
            hostel?.hostelName ||
            oldRecord.hostelName ||
            "",
          hostelCode:
            hostel?.hostelCode ||
            oldRecord.hostelCode ||
            "",
          updatedAt:
            serverTimestamp(),
        }
      );
      await updateHostelSummary(
        form.hostelId
      );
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
        "Room updated successfully"
      );
      resetForm();
      if (filterHostelId) {
        await fetchRoomsByHostel(
          filterHostelId
        );
      } else {
        await fetchRoomsByCollege(
          filterCollegeId
        );
      }
    } catch (error) {
      console.error(
        "Room update error:",
        error
      );
      alert(
        "Failed to update room: " +
          error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (room) => {
    if (!canManageRooms) {
      alert(
        "Student role has read-only access to Room Management."
      );
      return;
    }
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (!room || !canAccessRoom(room)) {
      alert(
        "You cannot delete this room."
      );
      return;
    }
    if (
      Number(
        room.occupiedSeats || 0
      ) > 0
    ) {
      alert(
        "This room has occupied seats. You cannot delete it."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this room?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(
        room.id
      );
      await deleteDoc(
        doc(
          db,
          "hostel_rooms",
          room.id
        )
      );
      await updateHostelSummary(
        room.hostelId
      );
      alert(
        "Room deleted successfully"
      );
      if (
        editId === room.id
      ) {
        resetForm();
      }
      if (filterHostelId) {
        await fetchRoomsByHostel(
          filterHostelId
        );
      } else {
        await fetchRoomsByCollege(
          filterCollegeId
        );
      }
    } catch (error) {
      console.error(
        "Room delete error:",
        error
      );
      alert(
        "Failed to delete room: " +
          error.message
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      if (!canAccessRoom(room)) {
        return false;
      }
      const text = `
        ${room.collegeName || ""}
        ${room.hostelName || ""}
        ${room.hostelCode || ""}
        ${room.roomNumber || ""}
        ${room.floorNumber || ""}
        ${room.roomType || ""}
        ${room.roomStatus || ""}
        ${(room.facilities || []).join(" ")}
        ${room.remarks || ""}
      `.toLowerCase();
      return text.includes(
        searchText.toLowerCase()
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rooms,
    searchText,
    activeRole,
    scopedCollegeId,
  ]);
  const stats = useMemo(() => {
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
    const availableRooms =
      filteredRooms.filter(
        (room) =>
          room.roomStatus ===
          "Available"
      ).length;
    return {
      totalRooms,
      totalCapacity,
      occupiedSeats,
      vacantSeats,
      availableRooms,
    };
  }, [filteredRooms]);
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
              Loading Room Management...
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
              Room Management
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
    <div className="container-fluid room-management-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Room Management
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
                        ? "Edit Room"
                        : "Room Management Manager"}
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
                        Read-only room master access
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {canManageRooms &&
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
                        <select
                          className="form-control defineDrop"
                          name="hostelId"
                          required
                          value={form.hostelId}
                          onChange={handleChange}
                          disabled={
                            !form.collegeId ||
                            hostelLoading
                          }
                        >
                          <option value="">
                            {hostelLoading
                              ? "Loading Hostels..."
                              : "Select Hostel"}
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
                        <input
                          className="form-control"
                          name="roomNumber"
                          placeholder="Room Number"
                          required
                          value={form.roomNumber}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          className="form-control"
                          name="floorNumber"
                          placeholder="Floor Number"
                          required
                          value={form.floorNumber}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="roomType"
                          required
                          value={form.roomType}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select Room Type
                          </option>
                          {ROOM_TYPES.map(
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
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="1"
                          className="form-control"
                          name="capacity"
                          placeholder="Capacity"
                          required
                          value={form.capacity}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="0"
                          className="form-control"
                          name="occupiedSeats"
                          placeholder="Occupied Seats"
                          value={form.occupiedSeats}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="roomStatus"
                          value={form.roomStatus}
                          onChange={handleChange}
                        >
                          {ROOM_STATUS.map(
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
                    <div className="row mb-3">
                      {FACILITIES.map(
                        (facility, index) => (
                          <div
                            className="col-md-2 col-sm-4 col-6 mb-2"
                            key={index}
                          >
                            <div className="form-check">
                              <input
                                className="form-check-input"
                                type="checkbox"
                                checked={form.facilities.includes(
                                  facility
                                )}
                                onChange={() =>
                                  handleFacilityChange(
                                    facility
                                  )
                                }
                                id={`facility-${index}`}
                              />
                              <label
                                className="form-check-label"
                                htmlFor={`facility-${index}`}
                              >
                                {facility}
                              </label>
                            </div>
                          </div>
                        )
                      )}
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
                                ? "Update Room"
                                : "Add Room"}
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
                      ? "Student role has read-only access to Room Management."
                      : canEdit
                        ? "Use the Edit action from the table to modify an existing Room."
                        : "You have view-only access. Room creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Rooms:</b>{" "}
                      {stats.totalRooms}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Total Capacity:</b>{" "}
                      {stats.totalCapacity}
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
                  <div className="col-12 col-md-4 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search room, hostel, type, status, facility"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => {
                        if (filterHostelId) {
                          fetchRoomsByHostel(
                            filterHostelId
                          );
                        } else {
                          fetchRoomsByCollege(
                            filterCollegeId
                          );
                        }
                      }}
                    >
                      Refresh
                    </button>
                  </div>
                </div>
                {/* =================================================
                    TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading room records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover room-management-table">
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
                          <th>Remarks</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRooms.length === 0 ? (
                          <tr>
                            <td
                              colSpan="12"
                              className="text-center"
                            >
                              No room record found
                            </td>
                          </tr>
                        ) : (
                          filteredRooms.map(
                            (room) => (
                              <tr key={room.id}>
                                <td>
                                  {room.collegeName}
                                </td>
                                <td>
                                  {room.hostelName}
                                  <br />
                                  <small>
                                    {room.hostelCode}
                                  </small>
                                </td>
                                <td>
                                  {room.roomNumber}
                                </td>
                                <td>
                                  {room.floorNumber}
                                </td>
                                <td>
                                  {room.roomType}
                                </td>
                                <td>
                                  {room.capacity}
                                </td>
                                <td>
                                  {room.occupiedSeats ||
                                    0}
                                </td>
                                <td>
                                  {room.vacantSeats ??
                                    0}
                                </td>
                                <td>
                                  {room.roomStatus}
                                </td>
                                <td>
                                  {(room.facilities ||
                                    []).length > 0
                                    ? room.facilities.join(
                                        ", "
                                      )
                                    : "-"}
                                </td>
                                <td>
                                  {room.remarks ||
                                    "-"}
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap room-management-actions">
                                    {canManageRooms &&
                                      canEdit && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning mr-2 mb-1"
                                          onClick={() =>
                                            handleEdit(
                                              room
                                            )
                                          }
                                        >
                                          ✏️
                                        </button>
                                      )}
                                    {canManageRooms &&
                                      canDelete && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger mb-1"
                                          disabled={
                                            deletingId ===
                                            room.id
                                          }
                                          onClick={() =>
                                            handleDelete(
                                              room
                                            )
                                          }
                                        >
                                          {deletingId ===
                                          room.id
                                            ? "..."
                                            : "🗑"}
                                        </button>
                                      )}
                                    {(!canManageRooms ||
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
        .room-management-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .room-management-page .room-management-table {
          min-width: 1350px;
        }
        .room-management-page .room-management-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .room-management-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .room-management-page .form-control,
          .room-management-page .btn {
            min-width: 0;
          }
          .room-management-page .btn {
            white-space: normal;
          }
          .room-management-page .card-body {
            overflow-wrap: anywhere;
          }
          .room-management-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default RoomManagement;
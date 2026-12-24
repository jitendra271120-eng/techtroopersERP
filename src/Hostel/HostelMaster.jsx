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
const HOSTEL_TYPES = ["Boys", "Girls", "Staff", "Guest"];
const HOSTEL_STATUS = ["Active", "Inactive", "Under Maintenance"];
const emptyForm = {
  collegeId: "",
  hostelName: "",
  hostelCode: "",
  hostelType: "",
  wardenId: "",
  contactNo: "",
  totalFloors: "",
  totalRooms: "",
  capacity: "",
  location: "",
  status: "Active",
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
export const HostelMaster = () => {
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
  // Hostel Master is an administrative master-data page.
  // Student role remains read-only even if a broad permission
  // configuration accidentally grants Add/Edit/Delete.
  const canManageHostel = !isStudentRole;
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
  const [users, setUsers] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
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
            "Please login to ERP to access Hostel Master."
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
            "Hostel Master profile load error:",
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
    if ((!canEdit || !canManageHostel) && editId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canManageHostel, editId]);
  /* ============================================================
     RESET / SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setUsers([]);
    setHostels([]);
    setScopedCollegeId("");
    setFilterCollegeId("");
    setSearchText("");
    setForm(emptyForm);
    setEditId(null);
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
      fetchUsersByCollege(collegeForForm);
    } else {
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
        setUsers([]);
        await fetchHostelsByCollege("");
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
        fetchUsersByCollege(
          ownCollege.id,
          ownCollege.id
        ),
        fetchHostelsByCollege(
          ownCollege.id,
          ownCollege.id
        ),
      ]);
    } catch (error) {
      console.error(
        "Hostel Master role scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare Hostel Master access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FETCH USERS / WARDENS
  ============================================================ */
  const fetchUsersByCollege = async (
    collegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!collegeId || !canView) {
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
      setScopeError(
        "You cannot access users from another college."
      );
      return [];
    }
    try {
      setUsersLoading(true);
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
        .sort((a, b) =>
          getUserName(a).localeCompare(
            getUserName(b)
          )
        );
      setUsers(data);
      return data;
    } catch (error) {
      console.error("Users fetch error:", error);
      alert("Failed to load users");
      setUsers([]);
      return [];
    } finally {
      setUsersLoading(false);
    }
  };
  /* ============================================================
     FETCH HOSTELS
  ============================================================ */
  const fetchHostelsByCollege = async (
    collegeId =
      isSuperAdmin
        ? ""
        : scopedCollegeId,
    allowedCollegeOverride = ""
  ) => {
    if (!canView) {
      setHostels([]);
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
      setHostels([]);
      return [];
    }
    try {
      setLoading(true);
      let snap;
      if (isSuperAdmin && !collegeId) {
        snap = await getDocs(
          collection(db, "hostels")
        );
      } else {
        snap = await getDocs(
          query(
            collection(db, "hostels"),
            where("collegeId", "==", collegeId)
          )
        );
      }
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
        "Hostel fetch/filter error:",
        error
      );
      alert("Failed to load hostel records");
      setHostels([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FORM HANDLERS
  ============================================================ */
  const handleChange = (event) => {
    setForm((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));
  };
  const handleFormCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setForm((previous) => ({
      ...previous,
      collegeId,
      wardenId: "",
    }));
    setUsers([]);
    if (collegeId) {
      await fetchUsersByCollege(collegeId);
    }
  };
  const handleFilterCollegeChange = async (event) => {
    if (!isSuperAdmin) {
      return;
    }
    const collegeId = event.target.value;
    setFilterCollegeId(collegeId);
    setSearchText("");
    await fetchHostelsByCollege(collegeId);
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
        "You cannot manage a hostel for another college."
      );
      return false;
    }
    if (!form.hostelName.trim()) {
      alert("Please enter hostel name");
      return false;
    }
    if (!form.hostelCode.trim()) {
      alert("Please enter hostel code");
      return false;
    }
    if (!form.hostelType) {
      alert("Please select hostel type");
      return false;
    }
    if (!form.wardenId) {
      alert("Please select warden");
      return false;
    }
    const selectedWarden = users.find(
      (user) =>
        user.id === form.wardenId
    );
    if (!selectedWarden) {
      alert(
        "The selected warden is outside the permitted college scope."
      );
      return false;
    }
    if (
      selectedWarden.collegeId &&
      clean(selectedWarden.collegeId) !==
        clean(form.collegeId)
    ) {
      alert(
        "Selected warden does not belong to the selected college."
      );
      return false;
    }
    if (
      !form.totalFloors ||
      Number(form.totalFloors) <= 0
    ) {
      alert("Please enter valid total floors");
      return false;
    }
    if (
      !form.totalRooms ||
      Number(form.totalRooms) <= 0
    ) {
      alert("Please enter valid total rooms");
      return false;
    }
    if (
      !form.capacity ||
      Number(form.capacity) <= 0
    ) {
      alert("Please enter valid capacity");
      return false;
    }
    return true;
  };
  const checkDuplicateHostelCode = async () => {
    const snap = await getDocs(
      query(
        collection(db, "hostels"),
        where(
          "collegeId",
          "==",
          form.collegeId
        ),
        where(
          "hostelCode",
          "==",
          form.hostelCode.trim()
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
     ADD
  ============================================================ */
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canManageHostel) {
      alert(
        "Student role has read-only access to Hostel Master."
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
        await checkDuplicateHostelCode();
      if (isDuplicate) {
        alert(
          "Hostel code already exists for this college"
        );
        return;
      }
      const college = colleges.find(
        (item) =>
          item.id === form.collegeId
      );
      const warden = users.find(
        (item) =>
          item.id === form.wardenId
      );
      const totalRooms = Number(
        form.totalRooms || 0
      );
      const capacity = Number(
        form.capacity || 0
      );
      await addDoc(
        collection(db, "hostels"),
        {
          ...form,
          hostelName:
            form.hostelName.trim(),
          hostelCode:
            form.hostelCode.trim(),
          totalFloors:
            Number(
              form.totalFloors || 0
            ),
          totalRooms,
          capacity,
          occupiedRooms: 0,
          vacantRooms: totalRooms,
          occupiedSeats: 0,
          vacantSeats: capacity,
          collegeName:
            getCollegeName(college),
          wardenName:
            getUserName(warden),
          wardenEmail:
            warden?.email || "",
          createdAt:
            serverTimestamp(),
          updatedAt:
            serverTimestamp(),
        }
      );
      alert("Hostel added successfully");
      resetForm();
      await fetchHostelsByCollege(
        filterCollegeId
      );
    } catch (error) {
      console.error("Hostel add error:", error);
      alert("Failed to add hostel");
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = async (hostel) => {
    if (!canManageHostel) {
      alert(
        "Student role has read-only access to Hostel Master."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (!hostel || !canAccessHostel(hostel)) {
      alert(
        "You cannot edit this hostel."
      );
      return;
    }
    if (
      hostel.collegeId &&
      !canAccessCollege(hostel.collegeId)
    ) {
      alert(
        "You cannot edit a hostel from another college."
      );
      return;
    }
    await fetchUsersByCollege(
      hostel.collegeId
    );
    setForm({
      collegeId:
        hostel.collegeId || "",
      hostelName:
        hostel.hostelName || "",
      hostelCode:
        hostel.hostelCode || "",
      hostelType:
        hostel.hostelType || "",
      wardenId:
        hostel.wardenId || "",
      contactNo:
        hostel.contactNo || "",
      totalFloors:
        hostel.totalFloors || "",
      totalRooms:
        hostel.totalRooms || "",
      capacity:
        hostel.capacity || "",
      location:
        hostel.location || "",
      status:
        hostel.status || "Active",
      remarks:
        hostel.remarks || "",
    });
    setEditId(hostel.id);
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
    if (!canManageHostel) {
      alert(
        "Student role has read-only access to Hostel Master."
      );
      return;
    }
    if (!canEdit) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    const oldRecord = hostels.find(
      (hostel) =>
        hostel.id === editId
    );
    if (!oldRecord || !canAccessHostel(oldRecord)) {
      alert(
        "You cannot update this hostel."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    try {
      setSaving(true);
      const isDuplicate =
        await checkDuplicateHostelCode();
      if (isDuplicate) {
        alert(
          "Hostel code already exists for this college"
        );
        return;
      }
      const college = colleges.find(
        (item) =>
          item.id === form.collegeId
      );
      const warden = users.find(
        (item) =>
          item.id === form.wardenId
      );
      const totalRooms = Number(
        form.totalRooms || 0
      );
      const capacity = Number(
        form.capacity || 0
      );
      const occupiedRooms = Number(
        oldRecord?.occupiedRooms || 0
      );
      const occupiedSeats = Number(
        oldRecord?.occupiedSeats || 0
      );
      if (totalRooms < occupiedRooms) {
        alert(
          "Total rooms cannot be less than occupied rooms"
        );
        return;
      }
      if (capacity < occupiedSeats) {
        alert(
          "Capacity cannot be less than occupied seats"
        );
        return;
      }
      await updateDoc(
        doc(
          db,
          "hostels",
          editId
        ),
        {
          ...form,
          hostelName:
            form.hostelName.trim(),
          hostelCode:
            form.hostelCode.trim(),
          totalFloors:
            Number(
              form.totalFloors || 0
            ),
          totalRooms,
          capacity,
          vacantRooms:
            totalRooms -
            occupiedRooms,
          vacantSeats:
            capacity -
            occupiedSeats,
          collegeName:
            getCollegeName(college) ||
            oldRecord.collegeName ||
            "",
          wardenName:
            getUserName(warden) ||
            oldRecord.wardenName ||
            "",
          wardenEmail:
            warden?.email ||
            oldRecord.wardenEmail ||
            "",
          updatedAt:
            serverTimestamp(),
        }
      );
      alert(
        "Hostel updated successfully"
      );
      resetForm();
      await fetchHostelsByCollege(
        filterCollegeId
      );
    } catch (error) {
      console.error(
        "Hostel update error:",
        error
      );
      alert(
        "Failed to update hostel"
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (hostel) => {
    if (!canManageHostel) {
      alert(
        "Student role has read-only access to Hostel Master."
      );
      return;
    }
    if (!canDelete) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (!hostel || !canAccessHostel(hostel)) {
      alert(
        "You cannot delete this hostel."
      );
      return;
    }
    if (
      Number(
        hostel.occupiedSeats || 0
      ) > 0
    ) {
      alert(
        "This hostel has occupied students. You cannot delete it."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this hostel?"
      )
    ) {
      return;
    }
    try {
      setDeletingId(
        hostel.id
      );
      await deleteDoc(
        doc(
          db,
          "hostels",
          hostel.id
        )
      );
      alert(
        "Hostel deleted successfully"
      );
      if (
        editId === hostel.id
      ) {
        resetForm();
      }
      await fetchHostelsByCollege(
        filterCollegeId
      );
    } catch (error) {
      console.error(
        "Hostel delete error:",
        error
      );
      alert(
        "Failed to delete hostel"
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     FILTERED DATA / STATS
  ============================================================ */
  const filteredHostels = useMemo(() => {
    return hostels.filter((hostel) => {
      if (!canAccessHostel(hostel)) {
        return false;
      }
      const text = `
        ${hostel.collegeName || ""}
        ${hostel.hostelName || ""}
        ${hostel.hostelCode || ""}
        ${hostel.hostelType || ""}
        ${hostel.wardenName || ""}
        ${hostel.wardenEmail || ""}
        ${hostel.status || ""}
        ${hostel.location || ""}
      `.toLowerCase();
      return text.includes(
        searchText.toLowerCase()
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hostels,
    searchText,
    activeRole,
    scopedCollegeId,
  ]);
  const stats = useMemo(() => {
    return {
      totalHostels:
        filteredHostels.length,
      activeHostels:
        filteredHostels.filter(
          (hostel) =>
            hostel.status === "Active"
        ).length,
      totalRooms:
        filteredHostels.reduce(
          (sum, hostel) =>
            sum +
            Number(
              hostel.totalRooms || 0
            ),
          0
        ),
      totalCapacity:
        filteredHostels.reduce(
          (sum, hostel) =>
            sum +
            Number(
              hostel.capacity || 0
            ),
          0
        ),
    };
  }, [filteredHostels]);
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
              Loading Hostel Master...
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
              Hostel Master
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
    <div className="container-fluid hostel-master-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Hostel Hub
          </li>
          <li className="breadcrumb-item active">
            Hostel Master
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
                        ? "Edit Hostel"
                        : "Hostel Master Manager"}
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
                        Read-only master access
                      </small>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {canManageHostel &&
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
                            onChange={handleFormCollegeChange}
                          >
                            <option value="">
                              Select College
                            </option>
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
                        <input
                          className="form-control"
                          name="hostelName"
                          placeholder="Hostel Name"
                          required
                          value={form.hostelName}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="hostelCode"
                          placeholder="Hostel Code"
                          required
                          value={form.hostelCode}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control defineDrop"
                          name="hostelType"
                          required
                          value={form.hostelType}
                          onChange={handleChange}
                        >
                          <option value="">
                            Select Hostel Type
                          </option>
                          {HOSTEL_TYPES.map(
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
                        <select
                          className="form-control defineDrop"
                          name="wardenId"
                          required
                          value={form.wardenId}
                          onChange={handleChange}
                          disabled={
                            !form.collegeId ||
                            usersLoading
                          }
                        >
                          <option value="">
                            {usersLoading
                              ? "Loading Users..."
                              : "Select Warden"}
                          </option>
                          {users.map((user) => (
                            <option
                              key={user.id}
                              value={user.id}
                            >
                              {getUserName(user)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="contactNo"
                          placeholder="Contact Number"
                          value={form.contactNo}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="1"
                          className="form-control"
                          name="totalFloors"
                          placeholder="Total Floors"
                          required
                          value={form.totalFloors}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="1"
                          className="form-control"
                          name="totalRooms"
                          placeholder="Total Rooms"
                          required
                          value={form.totalRooms}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          type="number"
                          min="1"
                          className="form-control"
                          name="capacity"
                          placeholder="Total Capacity"
                          required
                          value={form.capacity}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <input
                          className="form-control"
                          name="location"
                          placeholder="Location / Block"
                          value={form.location}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <select
                          className="form-control"
                          name="status"
                          value={form.status}
                          onChange={handleChange}
                        >
                          {HOSTEL_STATUS.map(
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
                                ? "Update Hostel"
                                : "Add Hostel"}
                          </button>
                        )}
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
                        <button
                          type="button"
                          className="btn btn-secondary w-100"
                          onClick={resetForm}
                        >
                          {editId
                            ? "Cancel Edit"
                            : "Reset"}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="alert alert-info">
                    {isStudentRole
                      ? "Student role has read-only access to Hostel Master."
                      : canEdit
                        ? "Use the Edit action from the table to modify an existing Hostel."
                        : "You have view-only access. Hostel creation and editing are disabled."}
                  </div>
                )}
                {/* =================================================
                    SUMMARY
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-info mb-0">
                      <b>Total Hostels:</b>{" "}
                      {stats.totalHostels}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-success mb-0">
                      <b>Active Hostels:</b>{" "}
                      {stats.activeHostels}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-warning mb-0">
                      <b>Total Rooms:</b>{" "}
                      {stats.totalRooms}
                    </div>
                  </div>
                  <div className="col-6 col-md-3 mb-2">
                    <div className="alert alert-primary mb-0">
                      <b>Total Capacity:</b>{" "}
                      {stats.totalCapacity}
                    </div>
                  </div>
                </div>
                {/* =================================================
                    FILTERS
                ================================================= */}
                <div className="row mb-3">
                  <div className="col-12 col-md-4 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        value={filterCollegeId}
                        onChange={handleFilterCollegeChange}
                      >
                        <option value="">
                          Show All Colleges
                        </option>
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
                  <div className="col-12 col-md-5 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search hostel, code, warden, type, location"
                      value={searchText}
                      onChange={(event) =>
                        setSearchText(
                          event.target.value
                        )
                      }
                    />
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() =>
                        fetchHostelsByCollege(
                          filterCollegeId
                        )
                      }
                    >
                      Refresh Records
                    </button>
                  </div>
                </div>
                {/* =================================================
                    TABLE
                ================================================= */}
                {loading ? (
                  <div className="alert alert-info">
                    Loading hostel records...
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover hostel-master-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Hostel</th>
                          <th>Code</th>
                          <th>Type</th>
                          <th>Warden</th>
                          <th>Contact</th>
                          <th>Floors</th>
                          <th>Rooms</th>
                          <th>Capacity</th>
                          <th>Vacant Seats</th>
                          <th>Status</th>
                          <th>Location</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredHostels.length === 0 ? (
                          <tr>
                            <td
                              colSpan="13"
                              className="text-center"
                            >
                              No hostel record found
                            </td>
                          </tr>
                        ) : (
                          filteredHostels.map(
                            (hostel) => (
                              <tr key={hostel.id}>
                                <td>
                                  {hostel.collegeName}
                                </td>
                                <td>
                                  {hostel.hostelName}
                                </td>
                                <td>
                                  {hostel.hostelCode}
                                </td>
                                <td>
                                  {hostel.hostelType}
                                </td>
                                <td>
                                  {hostel.wardenName}
                                  <br />
                                  <small>
                                    {hostel.wardenEmail}
                                  </small>
                                </td>
                                <td>
                                  {hostel.contactNo ||
                                    "-"}
                                </td>
                                <td>
                                  {hostel.totalFloors}
                                </td>
                                <td>
                                  {hostel.totalRooms}
                                </td>
                                <td>
                                  {hostel.capacity}
                                </td>
                                <td>
                                  {hostel.vacantSeats ??
                                    hostel.capacity ??
                                    0}
                                </td>
                                <td>
                                  {hostel.status}
                                </td>
                                <td>
                                  {hostel.location ||
                                    "-"}
                                </td>
                                <td>
                                  <div className="d-flex flex-wrap hostel-master-actions">
                                    {canManageHostel &&
                                      canEdit && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning mr-2 mb-1"
                                          onClick={() =>
                                            handleEdit(
                                              hostel
                                            )
                                          }
                                        >
                                          ✏️
                                        </button>
                                      )}
                                    {canManageHostel &&
                                      canDelete && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger mb-1"
                                          disabled={
                                            deletingId ===
                                            hostel.id
                                          }
                                          onClick={() =>
                                            handleDelete(
                                              hostel
                                            )
                                          }
                                        >
                                          {deletingId ===
                                          hostel.id
                                            ? "..."
                                            : "🗑"}
                                        </button>
                                      )}
                                    {(!canManageHostel ||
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
        .hostel-master-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .hostel-master-page .hostel-master-table {
          min-width: 1450px;
        }
        .hostel-master-page .hostel-master-actions {
          min-width: 110px;
        }
        @media (max-width: 767px) {
          .hostel-master-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .hostel-master-page .form-control,
          .hostel-master-page .btn {
            min-width: 0;
          }
          .hostel-master-page .btn {
            white-space: normal;
          }
          .hostel-master-page .card-body {
            overflow-wrap: anywhere;
          }
          .hostel-master-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default HostelMaster;
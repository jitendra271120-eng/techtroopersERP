import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
const normalizeRole = (value) => {
  const raw =
    typeof value === "object"
      ? value?.value || value?.name || value?.label || ""
      : value;
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
};
const emptyMeetingForm = (college = null) => ({
  collegeId: college?.id || "",
  collegeName:
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "",
  meetingTitle: "",
  meetingType: "IQAC Internal Meeting",
  meetingDate: "",
  meetingTime: "",
  venue: "",
  chairpersonId: "",
  chairpersonName: "",
  status: "Scheduled",
  agenda: "",
  minutesOfMeeting: "",
  actionItems: [],
  attendees: [],
  remarks: "",
});
export const IqacMeetingManager = () => {
  const permissionData = usePagePermissions();
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canExport,
  } = permissionData;
  const canDelete = permissionData?.canDelete ?? false;
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isStudentRole = activeRoleKey === "student";
  const canManageMeetings = !isStudentRole;
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeLoading, setScopeLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [viewRecord, setViewRecord] = useState(null);
  const [colleges, setColleges] = useState([]);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [searchText, setSearchText] = useState("");
  const [form, setForm] = useState(() => emptyMeetingForm());
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        setCurrentUserLoading(true);
        if (!firebaseUser) {
          setCurrentERPUser(null);
          return;
        }
        let profile = null;
        try {
          const direct = await getDoc(doc(db, "users", firebaseUser.uid));
          if (direct.exists()) {
            profile = { id: direct.id, ...direct.data() };
          }
        } catch (error) {
          console.warn("Direct ERP user lookup warning:", error);
        }
        if (!profile && firebaseUser.email) {
          const snap = await getDocs(
            query(
              collection(db, "users"),
              where("email", "==", firebaseUser.email)
            )
          );
          if (!snap.empty) {
            profile = { id: snap.docs[0].id, ...snap.docs[0].data() };
          }
        }
        setCurrentERPUser(
          profile
            ? {
                ...profile,
                uid: profile.uid || firebaseUser.uid,
                email: profile.email || firebaseUser.email || "",
              }
            : null
        );
      } catch (error) {
        console.error("ERP user load error:", error);
        setCurrentERPUser(null);
      } finally {
        setCurrentUserLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);
  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;
    initializePageScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    currentERPUser?.id,
  ]);
  useEffect(() => {
    if (editingId && (!canManageMeetings || !canEdit)) {
      resetForm();
    }
  }, [editingId, canEdit, canManageMeetings, activeRole]);
  const getUserCollegeKey = (profile = {}) =>
    profile?.collegeId ||
    profile?.college?.id ||
    profile?.college?.value ||
    profile?.collegeCode ||
    (typeof profile?.college === "string" ? profile.college : "") ||
    profile?.collegeName ||
    "";
  const resolveOwnCollege = async () => {
    const key = getUserCollegeKey(currentERPUser);
    if (!key) return null;
    try {
      const direct = await getDoc(doc(db, "colleges", String(key)));
      if (direct.exists()) return { id: direct.id, ...direct.data() };
    } catch (error) {
      console.warn("Direct college lookup warning:", error);
    }
    for (const field of ["collegeId", "collegeCode", "code", "name", "collegeName"]) {
      try {
        const snap = await getDocs(
          query(collection(db, "colleges"), where(field, "==", key))
        );
        if (!snap.empty) return { id: snap.docs[0].id, ...snap.docs[0].data() };
      } catch (error) {
        console.warn(`College lookup warning for ${field}:`, error);
      }
    }
    return null;
  };
  const canAccessCollege = (collegeId, collegeIdOverride = scopedCollegeId) =>
    isSuperAdmin ||
    Boolean(
      collegeIdOverride &&
        collegeId &&
        String(collegeIdOverride) === String(collegeId)
    );
  const canAccessRecord = (item, collegeIdOverride = scopedCollegeId) => {
    if (!item || isStudentRole) return false;
    if (isSuperAdmin) return true;
    return canAccessCollege(item.collegeId, collegeIdOverride);
  };
  const clearRoleState = () => {
    setColleges([]);
    setUsers([]);
    setRecords([]);
    setEditingId(null);
    setViewRecord(null);
    setFilterStatus("");
    setFilterDate("");
    setSearchText("");
    setForm(emptyMeetingForm());
  };
  const initializePageScope = async () => {
    clearRoleState();
    setScopedCollegeId("");
    setFilterCollegeId("");
    setScopeError("");
    setScopeLoading(true);
    try {
      if (!canView) return;
      if (!currentERPUser) {
        setScopeError("ERP user profile not found for the logged-in account.");
        return;
      }
      if (isSuperAdmin) {
        await Promise.all([fetchColleges(""), fetchUsers(""), fetchRecords("")]);
        return;
      }
      const ownCollege = await resolveOwnCollege();
      if (!ownCollege) {
        setScopeError("No valid college is assigned to your ERP user account.");
        return;
      }
      setScopedCollegeId(ownCollege.id);
      setFilterCollegeId(ownCollege.id);
      setForm(emptyMeetingForm(ownCollege));
      await Promise.all([
        fetchColleges(ownCollege.id, ownCollege),
        fetchUsers(ownCollege.id),
        fetchRecords(ownCollege.id),
      ]);
    } catch (error) {
      console.error("IQAC meeting scope error:", error);
      setScopeError(error.message || "Unable to prepare IQAC Meeting Manager access.");
    } finally {
      setScopeLoading(false);
    }
  };
  const getCollegeName = (college) => {
    return college?.name || college?.collegeName || "";
  };
  const getUserName = (user) => {
    return (
      user?.name ||
      user?.displayName ||
      user?.facultyName ||
      user?.email ||
      ""
    );
  };
  const getTodayDate = () => {
    return new Date().toISOString().split("T")[0];
  };
  const fetchColleges = async (collegeIdOverride = "", resolvedCollege = null) => {
    try {
      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "colleges"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setColleges(data);
        return data;
      }
      if (!collegeIdOverride) {
        setColleges([]);
        return [];
      }
      if (resolvedCollege?.id === collegeIdOverride) {
        setColleges([resolvedCollege]);
        return [resolvedCollege];
      }
      const snap = await getDoc(doc(db, "colleges", collegeIdOverride));
      if (snap.exists()) {
        const item = { id: snap.id, ...snap.data() };
        setColleges([item]);
        return [item];
      }
      setColleges([]);
      return [];
    } catch (error) {
      console.error("College fetch error:", error);
      setColleges([]);
      return [];
    }
  };
  const fetchUsers = async (collegeIdOverride = scopedCollegeId) => {
    try {
      if (isStudentRole) {
        setUsers([]);
        return [];
      }
      let snap;
      if (isSuperAdmin) {
        snap = await getDocs(collection(db, "users"));
      } else {
        if (!collegeIdOverride) {
          setUsers([]);
          return [];
        }
        snap = await getDocs(
          query(collection(db, "users"), where("collegeId", "==", collegeIdOverride))
        );
      }
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setUsers(data);
      return data;
    } catch (error) {
      console.error("User fetch error:", error);
      setUsers([]);
      return [];
    }
  };
  const fetchRecords = async (collegeIdOverride = scopedCollegeId) => {
    try {
      setLoading(true);
      if (isStudentRole) {
        setRecords([]);
        return [];
      }
      let snap;
      if (isSuperAdmin) {
        snap = await getDocs(collection(db, "iqac_meetings"));
      } else {
        if (!collegeIdOverride) {
          setRecords([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(db, "iqac_meetings"),
            where("collegeId", "==", collegeIdOverride)
          )
        );
      }
      const data = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((item) => canAccessRecord(item, collegeIdOverride));
      setRecords(data);
      return data;
    } catch (error) {
      console.error(error);
      setRecords([]);
      alert("Failed to load meeting records");
      return [];
    } finally {
      setLoading(false);
    }
  };
  const handleCollegeChange = (e) => {
    if (!isSuperAdmin) return;
    const collegeId = e.target.value;
    const college = colleges.find((c) => c.id === collegeId);
    setForm({
      ...form,
      collegeId,
      collegeName: getCollegeName(college),
    });
  };
  const handleChairpersonChange = (e) => {
    const chairpersonId = e.target.value;
    const user = users.find(
      (u) => u.id === chairpersonId || u.uid === chairpersonId
    );
    setForm({
      ...form,
      chairpersonId,
      chairpersonName: getUserName(user),
    });
  };
  const canModifyCurrentForm = () =>
    canManageMeetings &&
    (editingId ? canEdit : canAdd);
  const addActionItem = () => {
    if (!canModifyCurrentForm()) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    setForm({
      ...form,
      actionItems: [
        ...form.actionItems,
        {
          title: "",
          assignedTo: "",
          assignedToName: "",
          targetDate: "",
          status: "Pending",
        },
      ],
    });
  };
  const updateActionItem = (index, field, value) => {
    if (!canModifyCurrentForm()) return;
    const updated = [...form.actionItems];
    if (field === "assignedTo") {
      const user = users.find(
        (u) => u.id === value || u.uid === value
      );
      updated[index][field] = value;
      updated[index]["assignedToName"] = getUserName(user);
    } else {
      updated[index][field] = value;
    }
    setForm({
      ...form,
      actionItems: updated,
    });
  };
  const removeActionItem = (index) => {
    if (!canModifyCurrentForm()) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    const updated = [...form.actionItems];
    updated.splice(index, 1);
    setForm({
      ...form,
      actionItems: updated,
    });
  };
  const addAttendee = () => {
    if (!canModifyCurrentForm()) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    setForm({
      ...form,
      attendees: [
        ...form.attendees,
        {
          attendeeName: "",
          designation: "",
          status: "Present",
        },
      ],
    });
  };
  const updateAttendee = (index, field, value) => {
    if (!canModifyCurrentForm()) return;
    const updated = [...form.attendees];
    updated[index][field] = value;
    setForm({
      ...form,
      attendees: updated,
    });
  };
  const removeAttendee = (index) => {
    if (!canModifyCurrentForm()) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    const updated = [...form.attendees];
    updated.splice(index, 1);
    setForm({
      ...form,
      attendees: updated,
    });
  };
  const resetForm = () => {
    setEditingId(null);
    const ownCollege = !isSuperAdmin
      ? colleges.find((item) => item.id === scopedCollegeId) || null
      : null;
    setForm(emptyMeetingForm(ownCollege));
  };
  const saveRecord = async (e) => {
    e.preventDefault();
    if (!canManageMeetings || (editingId ? !canEdit : !canAdd)) {
      alert(
        isStudentRole
          ? "Student role does not have management access to IQAC meetings."
          : editingId
          ? "You do not have Edit permission."
          : "You do not have Add permission."
      );
      return;
    }
    const editingRecord = records.find((item) => item.id === editingId) || null;
    if (editingRecord && !canAccessRecord(editingRecord)) {
      alert("You cannot update a meeting outside your permitted scope.");
      return;
    }
    if (!isSuperAdmin && !canAccessCollege(form.collegeId)) {
      alert("You cannot save a meeting outside your assigned college.");
      return;
    }
    if (
      !form.collegeId ||
      !form.meetingTitle ||
      !form.meetingDate
    ) {
      alert("Please fill mandatory meeting details");
      return;
    }
    try {
      setLoading(true);
      const payload = {
        ...form,
        updatedBy: currentERPUser?.id || currentERPUser?.uid || "",
        updatedAt: serverTimestamp(),
      };
      if (editingId) {
        await updateDoc(
          doc(db, "iqac_meetings", editingId),
          payload
        );
        alert("Meeting updated successfully");
      } else {
        await addDoc(collection(db, "iqac_meetings"), {
          ...payload,
          createdBy: currentERPUser?.id || currentERPUser?.uid || "",
          createdAt: serverTimestamp(),
        });
        alert("Meeting saved successfully");
      }
      resetForm();
      await fetchRecords(isSuperAdmin ? "" : scopedCollegeId);
    } catch (error) {
      console.error(error);
      alert("Failed to save meeting");
    } finally {
      setLoading(false);
    }
  };
  const editRecord = (item) => {
    if (!canManageMeetings || !canEdit) {
      alert("You do not have Edit permission.");
      return;
    }
    if (!canAccessRecord(item)) {
      alert("You cannot edit this meeting record.");
      return;
    }
    setEditingId(item.id);
    setForm({
      collegeId: item.collegeId || "",
      collegeName: item.collegeName || "",
      meetingTitle: item.meetingTitle || "",
      meetingType: item.meetingType || "IQAC Internal Meeting",
      meetingDate: item.meetingDate || "",
      meetingTime: item.meetingTime || "",
      venue: item.venue || "",
      chairpersonId: item.chairpersonId || "",
      chairpersonName: item.chairpersonName || "",
      status: item.status || "Scheduled",
      agenda: item.agenda || "",
      minutesOfMeeting: item.minutesOfMeeting || "",
      actionItems: item.actionItems || [],
      attendees: item.attendees || [],
      remarks: item.remarks || "",
    });
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  const deleteRecord = async (item) => {
    if (!canManageMeetings || !canDelete) {
      alert("You do not have Delete permission.");
      return;
    }
    if (!canAccessRecord(item)) {
      alert("You cannot delete this meeting record.");
      return;
    }
    if (!window.confirm("Delete this meeting record?")) return;
    try {
      setLoading(true);
      await deleteDoc(doc(db, "iqac_meetings", item.id));
      alert("Meeting deleted successfully");
      await fetchRecords(isSuperAdmin ? "" : scopedCollegeId);
    } catch (error) {
      console.error(error);
      alert("Failed to delete meeting");
    } finally {
      setLoading(false);
    }
  };
  const filteredRecords = useMemo(() => {
    return records.filter((item) => {
      if (!canAccessRecord(item)) return false;
      const collegeMatch = filterCollegeId
        ? item.collegeId === filterCollegeId
        : true;
      const statusMatch = filterStatus
        ? item.status === filterStatus
        : true;
      const dateMatch = filterDate
        ? item.meetingDate === filterDate
        : true;
      const text = `
        ${item.collegeName || ""}
        ${item.meetingTitle || ""}
        ${item.meetingType || ""}
        ${item.chairpersonName || ""}
        ${item.status || ""}
        ${item.venue || ""}
      `.toLowerCase();
      return (
        collegeMatch &&
        statusMatch &&
        dateMatch &&
        text.includes(searchText.toLowerCase())
      );
    });
  }, [
    records,
    filterCollegeId,
    filterStatus,
    filterDate,
    searchText,
    activeRole,
    scopedCollegeId,
    currentERPUser?.id,
  ]);
  const stats = useMemo(() => {
    const total = filteredRecords.length;
    const scheduled = filteredRecords.filter(
      (r) => r.status === "Scheduled"
    ).length;
    const completed = filteredRecords.filter(
      (r) => r.status === "Completed"
    ).length;
    const postponed = filteredRecords.filter(
      (r) => r.status === "Postponed"
    ).length;
    const totalAttendees = filteredRecords.reduce(
      (sum, r) => sum + Number(r.attendees?.length || 0),
      0
    );
    const totalActions = filteredRecords.reduce(
      (sum, r) => sum + Number(r.actionItems?.length || 0),
      0
    );
    return {
      total,
      scheduled,
      completed,
      postponed,
      totalAttendees,
      totalActions,
    };
  }, [filteredRecords]);
  const clearFilters = () => {
    setFilterCollegeId(isSuperAdmin ? "" : scopedCollegeId);
    setFilterStatus("");
    setFilterDate("");
    setSearchText("");
  };
  const exportToCSV = (title, rows) => {
    if (!rows.length) {
      alert("No data available to export");
      return;
    }
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(","),
      ...rows.map((row) =>
        headers
          .map((header) => {
            const value = row[header] ?? "";
            return `"${String(value).replace(/"/g, '""')}"`;
          })
          .join(",")
      ),
    ].join("\n");
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title}_${getTodayDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const exportRecords = () => {
    if (!canExport) {
      alert("You do not have Export permission.");
      return;
    }
    const rows = filteredRecords.map((item) => ({
      College: item.collegeName || "",
      MeetingTitle: item.meetingTitle || "",
      MeetingType: item.meetingType || "",
      MeetingDate: item.meetingDate || "",
      MeetingTime: item.meetingTime || "",
      Venue: item.venue || "",
      Chairperson: item.chairpersonName || "",
      Status: item.status || "",
      Attendees: item.attendees?.length || 0,
      ActionItems: item.actionItems?.length || 0,
      Remarks: item.remarks || "",
    }));
    exportToCSV("IQAC_Meeting_Records", rows);
  };
  const openViewRecord = (item) => {
    if (!canView || !canAccessRecord(item)) {
      alert("You cannot view this meeting record.");
      return;
    }
    setViewRecord(item);
  };
  if (permissionLoading || currentUserLoading || scopeLoading) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="alert alert-info">Loading IQAC Meeting Manager...</div>
        </div>
      </div>
    );
  }
  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="alert alert-danger">
            <b>Access Denied</b><br />
            You do not have View permission for this page.<br />
            <small>Active Role: {String(activeRole || "-")} | Page: {pagePath || "-"}</small>
            {permissionError ? (<><br /><small>{permissionError}</small></>) : null}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="container-fluid">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            IQAC & Accreditation
          </li>
          <li className="breadcrumb-item active">
            IQAC Meeting Manager
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>IQAC Meeting Manager</u>
                </div>
              </div>
              <div className="card-body">
                {scopeError ? (<div className="alert alert-danger">{scopeError}</div>) : null}
                {isStudentRole ? (
                  <div className="alert alert-info">
                    Student role does not receive administrative IQAC meeting records on this page.
                  </div>
                ) : null}
                {canManageMeetings && (canAdd || editingId) ? (
                <form onSubmit={saveRecord}>
                  <div className="row mb-3">
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.collegeId}
                        onChange={handleCollegeChange}
                        disabled={!isSuperAdmin}
                      >
                        <option value="">Select College</option>
                        {colleges.map((college) => (
                          <option
                            key={college.id}
                            value={college.id}
                          >
                            {getCollegeName(college)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <input
                        className="form-control"
                        placeholder="Meeting Title"
                        value={form.meetingTitle}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meetingTitle: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.meetingType}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meetingType: e.target.value,
                          })
                        }
                      >
                        <option>IQAC Internal Meeting</option>
                        <option>NAAC Preparation Meeting</option>
                        <option>AQAR Review Meeting</option>
                        <option>SSR Planning Meeting</option>
                        <option>Academic Audit Meeting</option>
                        <option>Feedback Review Meeting</option>
                      </select>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.status}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            status: e.target.value,
                          })
                        }
                      >
                        <option>Scheduled</option>
                        <option>Completed</option>
                        <option>Postponed</option>
                        <option>Cancelled</option>
                      </select>
                    </div>
                  </div>
                  <div className="row mb-3">
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="date"
                        className="form-control"
                        value={form.meetingDate}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meetingDate: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="time"
                        className="form-control"
                        value={form.meetingTime}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meetingTime: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <input
                        className="form-control"
                        placeholder="Venue"
                        value={form.venue}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            venue: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.chairpersonId}
                        onChange={handleChairpersonChange}
                      >
                        <option value="">
                          Select Chairperson
                        </option>
                        {users.map((user) => (
                          <option
                            key={user.id}
                            value={user.uid || user.id}
                          >
                            {getUserName(user)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12 col-md-1 mb-2">
                      <button
                        type="submit"
                        className="btn btn-success w-100"
                      >
                        {editingId ? "Update" : "Save"}
                      </button>
                    </div>
                    <div className="col-12 col-md-1 mb-2">
                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        onClick={resetForm}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <div className="row mb-4">
                    <div className="col-12 col-md-6 mb-2">
                      <textarea
                        rows="4"
                        className="form-control"
                        placeholder="Meeting Agenda"
                        value={form.agenda}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            agenda: e.target.value,
                          })
                        }
                      ></textarea>
                    </div>
                    <div className="col-12 col-md-6 mb-2">
                      <textarea
                        rows="4"
                        className="form-control"
                        placeholder="Minutes Of Meeting"
                        value={form.minutesOfMeeting}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            minutesOfMeeting:
                              e.target.value,
                          })
                        }
                      ></textarea>
                    </div>
                  </div>
                  <div className="row mb-4">
                    <div className="col-12 col-md-12">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>Meeting Action Items</u>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm defineButton"
                            onClick={addActionItem}
                          >
                            Add Action
                          </button>
                        </div>
                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover" style={{ minWidth: "760px" }}>
                              <thead>
                                <tr>
                                  <th>Action Item</th>
                                  <th>Assigned To</th>
                                  <th>Target Date</th>
                                  <th>Status</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form.actionItems.length ===
                                0 ? (
                                  <tr>
                                    <td
                                      colSpan="5"
                                      className="text-center"
                                    >
                                      No action items added
                                    </td>
                                  </tr>
                                ) : (
                                  form.actionItems.map(
                                    (item, index) => (
                                      <tr key={index}>
                                        <td>
                                          <input
                                            className="form-control"
                                            value={item.title}
                                            onChange={(e) =>
                                              updateActionItem(
                                                index,
                                                "title",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <select
                                            className="form-control"
                                            value={
                                              item.assignedTo
                                            }
                                            onChange={(e) =>
                                              updateActionItem(
                                                index,
                                                "assignedTo",
                                                e.target
                                                  .value
                                              )
                                            }
                                          >
                                            <option value="">
                                              Select
                                            </option>
                                            {users.map(
                                              (user) => (
                                                <option
                                                  key={
                                                    user.id
                                                  }
                                                  value={
                                                    user.uid ||
                                                    user.id
                                                  }
                                                >
                                                  {getUserName(
                                                    user
                                                  )}
                                                </option>
                                              )
                                            )}
                                          </select>
                                        </td>
                                        <td>
                                          <input
                                            type="date"
                                            className="form-control"
                                            value={
                                              item.targetDate
                                            }
                                            onChange={(e) =>
                                              updateActionItem(
                                                index,
                                                "targetDate",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <select
                                            className="form-control"
                                            value={
                                              item.status
                                            }
                                            onChange={(e) =>
                                              updateActionItem(
                                                index,
                                                "status",
                                                e.target
                                                  .value
                                              )
                                            }
                                          >
                                            <option>
                                              Pending
                                            </option>
                                            <option>
                                              In Progress
                                            </option>
                                            <option>
                                              Completed
                                            </option>
                                          </select>
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() =>
                                              removeActionItem(
                                                index
                                              )
                                            }
                                          >
                                            Remove
                                          </button>
                                        </td>
                                      </tr>
                                    )
                                  )
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="row mb-4">
                    <div className="col-12 col-md-12">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>Meeting Attendees</u>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm defineButton"
                            onClick={addAttendee}
                          >
                            Add Attendee
                          </button>
                        </div>
                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover" style={{ minWidth: "760px" }}>
                              <thead>
                                <tr>
                                  <th>Name</th>
                                  <th>Designation</th>
                                  <th>Status</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form.attendees.length ===
                                0 ? (
                                  <tr>
                                    <td
                                      colSpan="4"
                                      className="text-center"
                                    >
                                      No attendees added
                                    </td>
                                  </tr>
                                ) : (
                                  form.attendees.map(
                                    (attendee, index) => (
                                      <tr key={index}>
                                        <td>
                                          <input
                                            className="form-control"
                                            value={
                                              attendee.attendeeName
                                            }
                                            onChange={(e) =>
                                              updateAttendee(
                                                index,
                                                "attendeeName",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <input
                                            className="form-control"
                                            value={
                                              attendee.designation
                                            }
                                            onChange={(e) =>
                                              updateAttendee(
                                                index,
                                                "designation",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <select
                                            className="form-control"
                                            value={
                                              attendee.status
                                            }
                                            onChange={(e) =>
                                              updateAttendee(
                                                index,
                                                "status",
                                                e.target
                                                  .value
                                              )
                                            }
                                          >
                                            <option>
                                              Present
                                            </option>
                                            <option>
                                              Absent
                                            </option>
                                          </select>
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() =>
                                              removeAttendee(
                                                index
                                              )
                                            }
                                          >
                                            Remove
                                          </button>
                                        </td>
                                      </tr>
                                    )
                                  )
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
                ) : null}
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterCollegeId}
                      onChange={(e) => setFilterCollegeId(e.target.value)}
                      disabled={!isSuperAdmin}
                    >
                      <option value="">{isSuperAdmin ? "All Colleges" : "Assigned College"}</option>
                      {colleges.map((college) => (
                        <option
                          key={college.id}
                          value={college.id}
                        >
                          {getCollegeName(college)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterStatus}
                      onChange={(e) =>
                        setFilterStatus(e.target.value)
                      }
                    >
                      <option value="">All Status</option>
                      <option>Scheduled</option>
                      <option>Completed</option>
                      <option>Postponed</option>
                      <option>Cancelled</option>
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={filterDate}
                      onChange={(e) =>
                        setFilterDate(e.target.value)
                      }
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search meetings"
                      value={searchText}
                      onChange={(e) =>
                        setSearchText(e.target.value)
                      }
                    />
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      className="btn btn-secondary w-100"
                      onClick={clearFilters}
                    >
                      Clear
                    </button>
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    <button
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => fetchRecords(isSuperAdmin ? "" : scopedCollegeId)}
                    >
                      ↻
                    </button>
                  </div>
                  {canExport ? (
                    <div className="col-12 col-md-1 mb-2">
                      <button
                        type="button"
                        className="btn btn-success w-100"
                        onClick={exportRecords}
                      >
                        Export
                      </button>
                    </div>
                  ) : null}
                </div>
                {loading ? (
                  <div className="alert alert-info">
                    Loading meeting records...
                  </div>
                ) : (
                  <>
                    <div className="row mb-4">
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>Total Meetings:</b>{" "}
                          {stats.total}
                          <br />
                          <small>IQAC meetings</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Completed:</b>{" "}
                          {stats.completed}
                          <br />
                          <small>Meetings completed</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>Scheduled:</b>{" "}
                          {stats.scheduled}
                          <br />
                          <small>Upcoming meetings</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-danger mb-0">
                          <b>Postponed:</b>{" "}
                          {stats.postponed}
                          <br />
                          <small>Delayed meetings</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>Total Attendees:</b>{" "}
                          {stats.totalAttendees}
                          <br />
                          <small>Meeting participants</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Action Items:</b>{" "}
                          {stats.totalActions}
                          <br />
                          <small>Meeting follow-ups</small>
                        </div>
                      </div>
                    </div>
                    <div className="row">
                      <div className="col-12 col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>
                                Saved Meeting Records
                              </u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover" style={{ minWidth: "760px" }}>
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>Meeting</th>
                                    <th>Date</th>
                                    <th>Chairperson</th>
                                    <th>Status</th>
                                    <th>Attendees</th>
                                    <th>Actions</th>
                                    <th>Action</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredRecords.length ===
                                  0 ? (
                                    <tr>
                                      <td
                                        colSpan="8"
                                        className="text-center"
                                      >
                                        No meeting records
                                        found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRecords.map(
                                      (item) => (
                                        <tr
                                          key={item.id}
                                        >
                                          <td>
                                            {
                                              item.collegeName
                                            }
                                          </td>
                                          <td>
                                            {
                                              item.meetingTitle
                                            }
                                            <br />
                                            <small>
                                              {
                                                item.meetingType
                                              }
                                            </small>
                                          </td>
                                          <td>
                                            {
                                              item.meetingDate
                                            }
                                            <br />
                                            <small>
                                              {
                                                item.meetingTime
                                              }
                                            </small>
                                          </td>
                                          <td>
                                            {
                                              item.chairpersonName
                                            }
                                          </td>
                                          <td>
                                            {
                                              item.status
                                            }
                                          </td>
                                          <td>
                                            {item
                                              .attendees
                                              ?.length ||
                                              0}
                                          </td>
                                          <td>
                                            {item
                                              .actionItems
                                              ?.length ||
                                              0}
                                          </td>
                                          <td>
                                            <div className="d-flex flex-wrap" style={{ gap: "6px" }}>
                                              <button
                                                type="button"
                                                className="btn btn-info btn-sm"
                                                onClick={() => openViewRecord(item)}
                                              >
                                                View
                                              </button>
                                              {canManageMeetings && canEdit ? (
                                                <button
                                                  type="button"
                                                  className="btn btn-primary btn-sm"
                                                  onClick={() => editRecord(item)}
                                                >
                                                  Edit
                                                </button>
                                              ) : null}
                                              {canManageMeetings && canDelete ? (
                                                <button
                                                  type="button"
                                                  className="btn btn-danger btn-sm"
                                                  onClick={() => deleteRecord(item)}
                                                >
                                                  Delete
                                                </button>
                                              ) : null}
                                            </div>
                                          </td>
                                        </tr>
                                      )
                                    )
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
      {viewRecord ? (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: "rgba(0,0,0,.45)", overflowY: "auto" }}
        >
          <div
            className="modal-dialog modal-lg"
            style={{
              width: "calc(100% - 20px)",
              maxWidth: "900px",
              height: "calc(100dvh - 20px)",
              margin: "10px auto",
            }}
          >
            <div
              className="modal-content"
              style={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}
            >
              <div className="modal-header">
                <h5 className="modal-title">IQAC Meeting Details</h5>
                <button type="button" className="close" onClick={() => setViewRecord(null)} aria-label="Close">
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              <div
                className="modal-body"
                style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch" }}
              >
                <div className="row">
                  <div className="col-12 col-md-6 mb-2"><b>College:</b> {viewRecord.collegeName || "-"}</div>
                  <div className="col-12 col-md-6 mb-2"><b>Status:</b> {viewRecord.status || "-"}</div>
                  <div className="col-12 col-md-6 mb-2"><b>Meeting:</b> {viewRecord.meetingTitle || "-"}</div>
                  <div className="col-12 col-md-6 mb-2"><b>Type:</b> {viewRecord.meetingType || "-"}</div>
                  <div className="col-12 col-md-4 mb-2"><b>Date:</b> {viewRecord.meetingDate || "-"}</div>
                  <div className="col-12 col-md-4 mb-2"><b>Time:</b> {viewRecord.meetingTime || "-"}</div>
                  <div className="col-12 col-md-4 mb-2"><b>Venue:</b> {viewRecord.venue || "-"}</div>
                  <div className="col-12 mb-2"><b>Chairperson:</b> {viewRecord.chairpersonName || "-"}</div>
                  <div className="col-12 mb-3"><b>Agenda:</b><div className="border rounded p-2 mt-1">{viewRecord.agenda || "-"}</div></div>
                  <div className="col-12 mb-3"><b>Minutes of Meeting:</b><div className="border rounded p-2 mt-1">{viewRecord.minutesOfMeeting || "-"}</div></div>
                </div>
                <h6>Action Items</h6>
                <div className="table-responsive mb-3">
                  <table className="table table-bordered table-sm" style={{ minWidth: "650px" }}>
                    <thead><tr><th>Action</th><th>Assigned To</th><th>Target Date</th><th>Status</th></tr></thead>
                    <tbody>
                      {(viewRecord.actionItems || []).length ? (
                        viewRecord.actionItems.map((item, index) => (
                          <tr key={index}><td>{item.title || "-"}</td><td>{item.assignedToName || "-"}</td><td>{item.targetDate || "-"}</td><td>{item.status || "-"}</td></tr>
                        ))
                      ) : (<tr><td colSpan="4" className="text-center">No action items</td></tr>)}
                    </tbody>
                  </table>
                </div>
                <h6>Attendees</h6>
                <div className="table-responsive">
                  <table className="table table-bordered table-sm" style={{ minWidth: "550px" }}>
                    <thead><tr><th>Name</th><th>Designation</th><th>Status</th></tr></thead>
                    <tbody>
                      {(viewRecord.attendees || []).length ? (
                        viewRecord.attendees.map((item, index) => (
                          <tr key={index}><td>{item.attendeeName || "-"}</td><td>{item.designation || "-"}</td><td>{item.status || "-"}</td></tr>
                        ))
                      ) : (<tr><td colSpan="3" className="text-center">No attendees</td></tr>)}
                    </tbody>
                  </table>
                </div>
                {viewRecord.remarks ? (<div className="mt-3"><b>Remarks:</b> {viewRecord.remarks}</div>) : null}
              </div>
              <div className="modal-footer flex-wrap" style={{ gap: "8px", paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
                {canManageMeetings && canEdit ? (
                  <button type="button" className="btn btn-primary" onClick={() => { const record = viewRecord; setViewRecord(null); editRecord(record); }}>Edit</button>
                ) : null}
                <button type="button" className="btn btn-secondary" onClick={() => setViewRecord(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <style>{`
        @media (max-width: 767px) {
          .table-responsive { -webkit-overflow-scrolling: touch; }
          .btn { white-space: normal; }
          .card-header.d-flex { flex-wrap: wrap; gap: 8px; }
        }
      `}</style>
    </div>
  );
};
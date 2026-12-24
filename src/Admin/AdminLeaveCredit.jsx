import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  query,
  where,
  serverTimestamp,
  deleteDoc,
  doc,
  updateDoc,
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
export const AdminLeaveCredit = () => {
  const today = new Date().toISOString().split("T")[0];
  const initialForm = {
    leaveType: "CL",
    customLeaveType: "",
    creditValue: 1,
    creditFrequency: "monthly",
    maxLimit: 12,
    monthlyApplyLimit: 0,
    validFrom: today,
    validTill: "",
    allowHalfDay: true,
    carryForward: false,
    description: "",
    status: "active",
  };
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
    canExport,
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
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
  const [collegeId, setCollegeId] = useState("");
  const [form, setForm] = useState(initialForm);
  const [records, setRecords] = useState([]);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [statusUpdatingId, setStatusUpdatingId] = useState("");
  const [search, setSearch] = useState("");
  const [recordFilter, setRecordFilter] = useState("all");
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
            "Please login to ERP to access Leave Credit Setup."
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
          console.error("Leave credit profile load error:", error);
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
    if (!canView || !collegeId) {
      setRecords([]);
      resetForm();
      return;
    }
    fetchCredits(collegeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collegeId, activeRole, canView, scopedCollegeId]);
  useEffect(() => {
    if (!canEdit && editingId) {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, editingId]);
  /* ============================================================
     ROLE / COLLEGE SCOPE HELPERS
  ============================================================ */
  const clearRoleScopedData = () => {
    setColleges([]);
    setCollegeId("");
    setScopedCollegeId("");
    setRecords([]);
    setEditingId("");
    setSearch("");
    setRecordFilter("all");
    setDeletingId("");
    setStatusUpdatingId("");
    setForm({
      ...initialForm,
      validFrom: new Date().toISOString().split("T")[0],
    });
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
      console.warn("Direct college lookup failed:", error);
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
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };
  const canAccessRecord = (record) => {
    if (!canView || !record) {
      return false;
    }
    return canAccessCollege(record.collegeId || collegeId);
  };
  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "colleges"));
        const data = snap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort((a, b) =>
            String(a.name || "").localeCompare(
              String(b.name || "")
            )
          );
        setColleges(data);
        setScopedCollegeId("");
        return;
      }
      const ownCollege = await resolveOwnCollege(loggedInUser);
      if (!ownCollege) {
        setColleges([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }
      setColleges([ownCollege]);
      setScopedCollegeId(ownCollege.id);
      setCollegeId(ownCollege.id);
    } catch (error) {
      console.error("Leave credit role scope error:", error);
      setScopeError(
        error.message ||
          "Unable to prepare Leave Credit access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };
  /* ============================================================
     FETCH LEAVE CREDITS
  ============================================================ */
  const fetchCredits = async (targetCollegeId = collegeId) => {
    if (!targetCollegeId || !canView) {
      setRecords([]);
      return [];
    }
    if (!canAccessCollege(targetCollegeId)) {
      setRecords([]);
      setScopeError(
        "You cannot access leave credit policies for another college."
      );
      return [];
    }
    try {
      setLoading(true);
      const creditQuery = query(
        collection(db, "leave_credits"),
        where("collegeId", "==", targetCollegeId)
      );
      const snap = await getDocs(creditQuery);
      const data = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));
      data.sort((a, b) => {
        const dateA = a.validFrom || "";
        const dateB = b.validFrom || "";
        return dateB.localeCompare(dateA);
      });
      setRecords(data);
      return data;
    } catch (error) {
      alert(
        "Unable to load leave credits: " + error.message
      );
      setRecords([]);
      return [];
    } finally {
      setLoading(false);
    }
  };
  /* ============================================================
     FORM HELPERS
  ============================================================ */
  const updateForm = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };
  const resetForm = () => {
    setForm({
      ...initialForm,
      validFrom: new Date().toISOString().split("T")[0],
    });
    setEditingId("");
  };
  const getLeaveName = (record) => {
    if (record.leaveType === "Other") {
      return record.customLeaveType || "Other";
    }
    return record.leaveType || "-";
  };
  const getFrequencyLabel = (frequency) => {
    const labels = {
      monthly: "Monthly",
      quarterly: "Quarterly",
      half_yearly: "Half Yearly",
      yearly: "Yearly",
      one_time: "One Time",
    };
    return labels[frequency] || frequency || "-";
  };
  /* ============================================================
     STATUS
  ============================================================ */
  const isExpired = (record) => {
    if (!record.validTill) return false;
    return record.validTill < today;
  };
  const isUpcoming = (record) => {
    if (!record.validFrom) return false;
    return record.validFrom > today;
  };
  const getEffectiveStatus = (record) => {
    if (record.status === "inactive") return "inactive";
    if (isExpired(record)) return "expired";
    if (isUpcoming(record)) return "upcoming";
    return "active";
  };
  /* ============================================================
     VALIDATION
  ============================================================ */
  const validateForm = () => {
    if (!collegeId) {
      alert("Please select a college.");
      return false;
    }
    if (!canAccessCollege(collegeId)) {
      alert(
        "You cannot manage leave credit policies for another college."
      );
      return false;
    }
    if (
      form.leaveType === "Other" &&
      !String(form.customLeaveType || "").trim()
    ) {
      alert("Please enter custom leave name.");
      return false;
    }
    if (Number(form.creditValue) <= 0) {
      alert("Credit value must be greater than 0.");
      return false;
    }
    if (Number(form.maxLimit) <= 0) {
      alert("Maximum limit must be greater than 0.");
      return false;
    }
    if (Number(form.maxLimit) < Number(form.creditValue)) {
      alert("Maximum limit cannot be smaller than credit value.");
      return false;
    }
    if (Number(form.monthlyApplyLimit) < 0) {
      alert("Monthly apply limit cannot be negative.");
      return false;
    }
    if (
      Number(form.monthlyApplyLimit) > 0 &&
      Number(form.monthlyApplyLimit) > Number(form.maxLimit)
    ) {
      alert(
        "Monthly apply limit cannot be greater than the maximum leave limit."
      );
      return false;
    }
    if (!form.validFrom) {
      alert("Please select Valid From date.");
      return false;
    }
    if (!form.validTill) {
      alert("Please select Valid Till date.");
      return false;
    }
    if (form.validTill < form.validFrom) {
      alert(
        "Valid Till date cannot be earlier than Valid From date."
      );
      return false;
    }
    const selectedLeaveName =
      form.leaveType === "Other"
        ? String(form.customLeaveType || "")
            .trim()
            .toLowerCase()
        : String(form.leaveType || "")
            .trim()
            .toLowerCase();
    const duplicate = records.find((record) => {
      if (record.id === editingId) {
        return false;
      }
      const existingLeaveName =
        record.leaveType === "Other"
          ? String(record.customLeaveType || "")
              .trim()
              .toLowerCase()
          : String(record.leaveType || "")
              .trim()
              .toLowerCase();
      const existingFrom = record.validFrom || "";
      const existingTill = record.validTill || "";
      if (!existingFrom || !existingTill) {
        return false;
      }
      const overlaps =
        form.validFrom <= existingTill &&
        form.validTill >= existingFrom;
      return (
        existingLeaveName === selectedLeaveName &&
        overlaps
      );
    });
    if (duplicate) {
      alert(
        `${getLeaveName(
          duplicate
        )} already has an overlapping leave credit setup for this college.`
      );
      return false;
    }
    return true;
  };
  /* ============================================================
     SAVE / UPDATE
  ============================================================ */
  const handleSave = async () => {
    if (editingId ? !canEdit : !canAdd) {
      alert(
        editingId
          ? "You do not have Edit permission."
          : "You do not have Add permission."
      );
      return;
    }
    if (!validateForm()) {
      return;
    }
    if (editingId) {
      const existingRecord = records.find(
        (record) => record.id === editingId
      );
      if (!existingRecord || !canAccessRecord(existingRecord)) {
        alert("You cannot edit this leave credit setup.");
        return;
      }
    }
    try {
      setSaving(true);
      const selectedCollege = colleges.find(
        (college) => college.id === collegeId
      );
      const payload = {
        collegeId,
        collegeName: selectedCollege?.name || "",
        leaveType: form.leaveType,
        customLeaveType:
          form.leaveType === "Other"
            ? String(form.customLeaveType || "").trim()
            : "",
        creditValue: Number(form.creditValue),
        creditFrequency: form.creditFrequency,
        maxLimit: Number(form.maxLimit),
        // Maximum leave units that can be applied in one calendar month.
        // 0 means no monthly restriction.
        monthlyApplyLimit: Number(
          form.monthlyApplyLimit || 0
        ),
        validFrom: form.validFrom,
        validTill: form.validTill,
        allowHalfDay: Boolean(form.allowHalfDay),
        carryForward: Boolean(form.carryForward),
        description: String(form.description || "").trim(),
        status: form.status,
        updatedAt: serverTimestamp(),
      };
      if (editingId) {
        await updateDoc(
          doc(db, "leave_credits", editingId),
          payload
        );
        alert("Leave credit updated successfully.");
      } else {
        await addDoc(
          collection(db, "leave_credits"),
          {
            ...payload,
            createdAt: serverTimestamp(),
          }
        );
        alert("Leave credit created successfully.");
      }
      resetForm();
      await fetchCredits(collegeId);
    } catch (error) {
      alert(
        "Unable to save leave credit: " + error.message
      );
    } finally {
      setSaving(false);
    }
  };
  /* ============================================================
     EDIT
  ============================================================ */
  const handleEdit = (record) => {
    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }
    if (!record || !canAccessRecord(record)) {
      alert("You cannot edit this leave credit setup.");
      return;
    }
    setEditingId(record.id);
    setForm({
      leaveType: record.leaveType || "CL",
      customLeaveType: record.customLeaveType || "",
      creditValue: Number(record.creditValue ?? 1),
      creditFrequency:
        record.creditFrequency || "monthly",
      maxLimit: Number(record.maxLimit ?? 12),
      monthlyApplyLimit: Number(
        record.monthlyApplyLimit ?? 0
      ),
      validFrom: record.validFrom || today,
      validTill: record.validTill || "",
      allowHalfDay:
        record.allowHalfDay === undefined
          ? true
          : Boolean(record.allowHalfDay),
      carryForward: Boolean(record.carryForward),
      description: record.description || "",
      status: record.status || "active",
    });
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  /* ============================================================
     DELETE
  ============================================================ */
  const handleDelete = async (record) => {
    if (!canDelete) {
      alert("You do not have Delete permission.");
      return;
    }
    if (!record || !canAccessRecord(record)) {
      alert("You cannot delete this leave credit setup.");
      return;
    }
    const leaveName = getLeaveName(record);
    if (
      !window.confirm(
        `Delete "${leaveName}" leave credit setup?\n\nThis action cannot be undone.`
      )
    ) {
      return;
    }
    try {
      setDeletingId(record.id);
      await deleteDoc(
        doc(db, "leave_credits", record.id)
      );
      if (editingId === record.id) {
        resetForm();
      }
      await fetchCredits(collegeId);
    } catch (error) {
      alert(
        "Unable to delete record: " + error.message
      );
    } finally {
      setDeletingId("");
    }
  };
  /* ============================================================
     ACTIVE / INACTIVE
  ============================================================ */
  const toggleStatus = async (record) => {
    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }
    if (!record || !canAccessRecord(record)) {
      alert("You cannot update this leave credit setup.");
      return;
    }
    try {
      setStatusUpdatingId(record.id);
      const nextStatus =
        record.status === "inactive"
          ? "active"
          : "inactive";
      await updateDoc(
        doc(db, "leave_credits", record.id),
        {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        }
      );
      await fetchCredits(collegeId);
    } catch (error) {
      alert(
        "Unable to update status: " + error.message
      );
    } finally {
      setStatusUpdatingId("");
    }
  };
  /* ============================================================
     FILTERED RECORDS
  ============================================================ */
  const filteredRecords = useMemo(() => {
    const text = search.trim().toLowerCase();
    return records.filter((record) => {
      if (!canAccessRecord(record)) {
        return false;
      }
      const effectiveStatus =
        getEffectiveStatus(record);
      if (
        recordFilter !== "all" &&
        effectiveStatus !== recordFilter
      ) {
        return false;
      }
      if (!text) {
        return true;
      }
      const searchableText = [
        record.collegeName,
        getLeaveName(record),
        record.creditValue,
        getFrequencyLabel(record.creditFrequency),
        record.maxLimit,
        record.monthlyApplyLimit,
        record.validFrom,
        record.validTill,
        record.description,
        effectiveStatus,
      ]
        .join(" ")
        .toLowerCase();
      return searchableText.includes(text);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    records,
    search,
    recordFilter,
    today,
    activeRole,
    scopedCollegeId,
  ]);
  /* ============================================================
     SUMMARY
  ============================================================ */
  const summary = useMemo(() => {
    const active = records.filter(
      (record) =>
        canAccessRecord(record) &&
        getEffectiveStatus(record) === "active"
    ).length;
    const upcoming = records.filter(
      (record) =>
        canAccessRecord(record) &&
        getEffectiveStatus(record) === "upcoming"
    ).length;
    const expired = records.filter(
      (record) =>
        canAccessRecord(record) &&
        getEffectiveStatus(record) === "expired"
    ).length;
    const inactive = records.filter(
      (record) =>
        canAccessRecord(record) &&
        getEffectiveStatus(record) === "inactive"
    ).length;
    return {
      total: records.filter(canAccessRecord).length,
      active,
      upcoming,
      expired,
      inactive,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    records,
    today,
    activeRole,
    scopedCollegeId,
  ]);
  /* ============================================================
     EXPORT CSV
  ============================================================ */
  const exportCSV = () => {
    if (!canExport) {
      alert("You do not have Export permission.");
      return;
    }
    if (!collegeId || !canAccessCollege(collegeId)) {
      alert(
        "You cannot export leave policies for another college."
      );
      return;
    }
    if (!filteredRecords.length) {
      alert("No records available to export.");
      return;
    }
    const columns = [
      "College",
      "Leave Type",
      "Credit Value",
      "Frequency",
      "Maximum Limit",
      "Monthly Apply Limit",
      "Valid From",
      "Valid Till",
      "Half Day",
      "Carry Forward",
      "Status",
      "Description",
    ];
    const rows = filteredRecords.map((record) => [
      record.collegeName || "",
      getLeaveName(record),
      record.creditValue ?? "",
      getFrequencyLabel(record.creditFrequency),
      record.maxLimit ?? "",
      Number(record.monthlyApplyLimit ?? 0) === 0
        ? "No Limit"
        : record.monthlyApplyLimit,
      record.validFrom || "",
      record.validTill || "",
      record.allowHalfDay ? "Yes" : "No",
      record.carryForward ? "Yes" : "No",
      getEffectiveStatus(record),
      record.description || "",
    ]);
    const escapeCSV = (value) => {
      const str = String(value ?? "");
      return `"${str.replace(/"/g, '""')}"`;
    };
    const csv = [
      columns.map(escapeCSV).join(","),
      ...rows.map((row) =>
        row.map(escapeCSV).join(",")
      ),
    ].join("\n");
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leave_credit_setup_${getCollegeName(
      collegeId
    )}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const getCollegeName = (id) =>
    colleges.find((college) => college.id === id)?.name ||
    loggedInUser?.collegeName ||
    "college";
  /* ============================================================
     STATUS BADGE
  ============================================================ */
  const getStatusBadgeClass = (status) => {
    if (status === "active") {
      return "badge badge-success";
    }
    if (status === "upcoming") {
      return "badge badge-warning";
    }
    if (status === "expired") {
      return "badge badge-danger";
    }
    return "badge badge-secondary";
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
              Loading Leave Credit Setup...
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
              HR Management
            </li>
            <li className="breadcrumb-item">
              Leave Management
            </li>
            <li className="breadcrumb-item active">
              Leave Credit Setup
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
                <strong>{activeRole || "-"}</strong>
              </small>
              <small className="d-block">
                Page:{" "}
                <strong>{pagePath || "-"}</strong>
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
    <div className="container-fluid leave-credit-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            HR Management
          </li>
          <li className="breadcrumb-item">
            Leave Management
          </li>
          <li className="breadcrumb-item active">
            Leave Credit Setup
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">
              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">
                  <div>
                    <div className="card-title">
                      <u>
                        {editingId
                          ? "Edit Leave Credit"
                          : "Leave Credit Setup"}
                      </u>
                    </div>
                    <small className="text-muted">
                      Configure college-wise leave types, credit rules,
                      monthly usage limits and validity.
                    </small>
                  </div>
                  <div className="text-right mt-2 mt-md-0">
                    <small className="d-block">
                      Active Role:{" "}
                      <strong>{activeRole || "-"}</strong>
                    </small>
                    {editingId && canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm mt-1"
                        onClick={resetForm}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {editingId && (
                  <div className="alert alert-warning">
                    You are editing an existing leave credit setup.
                  </div>
                )}
                <div className="row">
                  <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                    <label>College</label>
                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        value={collegeId}
                        onChange={(event) => {
                          setCollegeId(event.target.value);
                          resetForm();
                        }}
                        disabled={Boolean(editingId)}
                      >
                        <option value="">
                          Select College
                        </option>
                        {colleges.map((college) => (
                          <option
                            key={college.id}
                            value={college.id}
                          >
                            {college.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          colleges.find(
                            (college) =>
                              college.id === collegeId
                          )?.name ||
                          loggedInUser?.collegeName ||
                          "-"
                        }
                        readOnly
                      />
                    )}
                  </div>
                  {(canAdd || canEdit) ? (
                    <>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Leave Type</label>
                        <select
                          className="form-control"
                          value={form.leaveType}
                          onChange={(event) =>
                            updateForm(
                              "leaveType",
                              event.target.value
                            )
                          }
                        >
                          <option value="CL">
                            CL - Casual Leave
                          </option>
                          <option value="SL">
                            SL - Sick Leave
                          </option>
                          <option value="EL">
                            EL - Earned Leave
                          </option>
                          <option value="PL">
                            PL - Privilege Leave
                          </option>
                          <option value="ML">
                            ML - Maternity Leave
                          </option>
                          <option value="LWP">
                            LWP - Leave Without Pay
                          </option>
                          <option value="Other">
                            Other
                          </option>
                        </select>
                      </div>
                      {form.leaveType === "Other" && (
                        <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                          <label>
                            Custom Leave Name
                          </label>
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Enter leave name"
                            value={
                              form.customLeaveType
                            }
                            onChange={(event) =>
                              updateForm(
                                "customLeaveType",
                                event.target.value
                              )
                            }
                          />
                        </div>
                      )}
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Credit Value</label>
                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          className="form-control"
                          value={form.creditValue}
                          onChange={(event) =>
                            updateForm(
                              "creditValue",
                              event.target.value
                            )
                          }
                        />
                        <small className="text-muted">
                          Example: 1 = one leave per frequency.
                        </small>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>
                          Credit Frequency
                        </label>
                        <select
                          className="form-control"
                          value={
                            form.creditFrequency
                          }
                          onChange={(event) =>
                            updateForm(
                              "creditFrequency",
                              event.target.value
                            )
                          }
                        >
                          <option value="monthly">
                            Monthly
                          </option>
                          <option value="quarterly">
                            Quarterly
                          </option>
                          <option value="half_yearly">
                            Half Yearly
                          </option>
                          <option value="yearly">
                            Yearly
                          </option>
                          <option value="one_time">
                            One Time
                          </option>
                        </select>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Maximum Limit</label>
                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          className="form-control"
                          value={form.maxLimit}
                          onChange={(event) =>
                            updateForm(
                              "maxLimit",
                              event.target.value
                            )
                          }
                        />
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>
                          Monthly Apply Limit
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          className="form-control"
                          value={
                            form.monthlyApplyLimit
                          }
                          onChange={(event) =>
                            updateForm(
                              "monthlyApplyLimit",
                              event.target.value
                            )
                          }
                        />
                        <small className="text-muted">
                          Example: 2 = maximum 2 leave units in one
                          month. Use 0 for no monthly limit.
                        </small>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Valid From</label>
                        <input
                          type="date"
                          className="form-control"
                          value={form.validFrom}
                          onChange={(event) =>
                            updateForm(
                              "validFrom",
                              event.target.value
                            )
                          }
                        />
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Valid Till</label>
                        <input
                          type="date"
                          className="form-control"
                          min={
                            form.validFrom ||
                            undefined
                          }
                          value={form.validTill}
                          onChange={(event) =>
                            updateForm(
                              "validTill",
                              event.target.value
                            )
                          }
                        />
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>Status</label>
                        <select
                          className="form-control"
                          value={form.status}
                          onChange={(event) =>
                            updateForm(
                              "status",
                              event.target.value
                            )
                          }
                        >
                          <option value="active">
                            Active
                          </option>
                          <option value="inactive">
                            Inactive
                          </option>
                        </select>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>
                          Half Day Leave
                        </label>
                        <div className="form-check mt-2">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id="allowHalfDay"
                            checked={
                              form.allowHalfDay
                            }
                            onChange={(event) =>
                              updateForm(
                                "allowHalfDay",
                                event.target.checked
                              )
                            }
                          />
                          <label
                            className="form-check-label"
                            htmlFor="allowHalfDay"
                          >
                            Allow 0.5 Leave
                          </label>
                        </div>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                        <label>
                          Carry Forward
                        </label>
                        <div className="form-check mt-2">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id="carryForward"
                            checked={
                              form.carryForward
                            }
                            onChange={(event) =>
                              updateForm(
                                "carryForward",
                                event.target.checked
                              )
                            }
                          />
                          <label
                            className="form-check-label"
                            htmlFor="carryForward"
                          >
                            Carry unused leave forward
                          </label>
                        </div>
                      </div>
                      <div className="col-12 col-xl-3 col-lg-3 col-md-12 mb-3">
                        <label>
                          Description / HR Notes
                        </label>
                        <textarea
                          rows="3"
                          className="form-control"
                          placeholder="Optional leave policy notes..."
                          value={form.description}
                          onChange={(event) =>
                            updateForm(
                              "description",
                              event.target.value
                            )
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <div className="col-12">
                      <div className="alert alert-info">
                        You have view-only access. Leave credit creation
                        and editing are disabled.
                      </div>
                    </div>
                  )}
                </div>
                {(editingId ? canEdit : canAdd) && (
                  <div className="mt-2">
                    <button
                      type="button"
                      className="btn btn-success mr-2 mb-2"
                      onClick={handleSave}
                      disabled={saving}
                    >
                      {saving
                        ? "Saving..."
                        : editingId
                          ? "Update Leave Credit"
                          : "Save Leave Credit"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary mb-2"
                      onClick={resetForm}
                      disabled={saving}
                    >
                      Reset
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          {collegeId && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="row">
                <div className="col-6 col-md-4 col-xl mb-3">
                  <div className="alert alert-primary mb-0">
                    <b>Total Policies</b>
                    <br />
                    {summary.total}
                  </div>
                </div>
                <div className="col-6 col-md-4 col-xl mb-3">
                  <div className="alert alert-success mb-0">
                    <b>Active</b>
                    <br />
                    {summary.active}
                  </div>
                </div>
                <div className="col-6 col-md-4 col-xl mb-3">
                  <div className="alert alert-warning mb-0">
                    <b>Upcoming</b>
                    <br />
                    {summary.upcoming}
                  </div>
                </div>
                <div className="col-6 col-md-4 col-xl mb-3">
                  <div className="alert alert-danger mb-0">
                    <b>Expired</b>
                    <br />
                    {summary.expired}
                  </div>
                </div>
                <div className="col-6 col-md-4 col-xl mb-3">
                  <div className="alert alert-secondary mb-0">
                    <b>Inactive</b>
                    <br />
                    {summary.inactive}
                  </div>
                </div>
              </div>
            </div>
          )}
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">
              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">
                  <div className="card-title mb-2 mb-md-0">
                    <u>Existing Leave Credits</u>
                  </div>
                  <div className="d-flex flex-wrap leave-credit-actions">
                    <input
                      type="text"
                      className="form-control mr-2 mb-2"
                      placeholder="Search leave..."
                      value={search}
                      onChange={(event) =>
                        setSearch(event.target.value)
                      }
                    />
                    <select
                      className="form-control mr-2 mb-2"
                      value={recordFilter}
                      onChange={(event) =>
                        setRecordFilter(
                          event.target.value
                        )
                      }
                    >
                      <option value="all">
                        All Records
                      </option>
                      <option value="active">
                        Active
                      </option>
                      <option value="upcoming">
                        Upcoming
                      </option>
                      <option value="expired">
                        Expired
                      </option>
                      <option value="inactive">
                        Inactive
                      </option>
                    </select>
                    {canExport && (
                      <button
                        type="button"
                        className="btn btn-success mb-2"
                        onClick={exportCSV}
                        disabled={
                          !filteredRecords.length
                        }
                      >
                        Export CSV
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="card-body">
                {!collegeId && (
                  <div className="alert alert-info">
                    {isSuperAdmin
                      ? "Select a college to view and manage leave credit policies."
                      : "Your college is being resolved from your ERP profile."}
                  </div>
                )}
                {collegeId && loading && (
                  <div className="alert alert-warning">
                    Loading leave credit records...
                  </div>
                )}
                {collegeId &&
                  !loading &&
                  filteredRecords.length === 0 && (
                    <div className="alert alert-secondary">
                      No leave credit records found.
                    </div>
                  )}
                {collegeId &&
                  !loading &&
                  filteredRecords.length > 0 && (
                    <div className="table-responsive">
                      <table className="table table-bordered table-striped leave-credit-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Leave Type</th>
                            <th>Credit</th>
                            <th>Frequency</th>
                            <th>Max Limit</th>
                            <th>Monthly Limit</th>
                            <th>Valid From</th>
                            <th>Valid Till</th>
                            <th>Half Day</th>
                            <th>Carry Forward</th>
                            <th>Status</th>
                            <th>Notes</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRecords.map(
                            (record, index) => {
                              const effectiveStatus =
                                getEffectiveStatus(
                                  record
                                );
                              return (
                                <tr key={record.id}>
                                  <td>{index + 1}</td>
                                  <td>
                                    <b>
                                      {getLeaveName(
                                        record
                                      )}
                                    </b>
                                    <br />
                                    <small className="text-muted">
                                      {record.collegeName ||
                                        ""}
                                    </small>
                                  </td>
                                  <td>
                                    {record.creditValue ??
                                      0}
                                  </td>
                                  <td>
                                    {getFrequencyLabel(
                                      record.creditFrequency
                                    )}
                                  </td>
                                  <td>
                                    {record.maxLimit ??
                                      "-"}
                                  </td>
                                  <td>
                                    {Number(
                                      record.monthlyApplyLimit ??
                                        0
                                    ) === 0
                                      ? "No Limit"
                                      : record.monthlyApplyLimit}
                                  </td>
                                  <td>
                                    {record.validFrom ||
                                      "-"}
                                  </td>
                                  <td>
                                    {record.validTill ||
                                      "-"}
                                  </td>
                                  <td>
                                    {record.allowHalfDay
                                      ? "Yes"
                                      : "No"}
                                  </td>
                                  <td>
                                    {record.carryForward
                                      ? "Yes"
                                      : "No"}
                                  </td>
                                  <td>
                                    <span
                                      className={getStatusBadgeClass(
                                        effectiveStatus
                                      )}
                                    >
                                      {effectiveStatus
                                        .replace("_", " ")
                                        .toUpperCase()}
                                    </span>
                                  </td>
                                  <td>
                                    {record.description ||
                                      "-"}
                                  </td>
                                  <td>
                                    <div className="d-flex flex-wrap leave-credit-row-actions">
                                      {canEdit && (
                                        <>
                                          <button
                                            type="button"
                                            className="btn btn-primary btn-sm mr-1 mb-1"
                                            onClick={() =>
                                              handleEdit(
                                                record
                                              )
                                            }
                                          >
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            className={
                                              record.status ===
                                              "inactive"
                                                ? "btn btn-success btn-sm mr-1 mb-1"
                                                : "btn btn-warning btn-sm mr-1 mb-1"
                                            }
                                            disabled={
                                              statusUpdatingId ===
                                              record.id
                                            }
                                            onClick={() =>
                                              toggleStatus(
                                                record
                                              )
                                            }
                                          >
                                            {statusUpdatingId ===
                                            record.id
                                              ? "Updating..."
                                              : record.status ===
                                                  "inactive"
                                                ? "Activate"
                                                : "Deactivate"}
                                          </button>
                                        </>
                                      )}
                                      {canDelete && (
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm mb-1"
                                          disabled={
                                            deletingId ===
                                            record.id
                                          }
                                          onClick={() =>
                                            handleDelete(
                                              record
                                            )
                                          }
                                        >
                                          {deletingId ===
                                          record.id
                                            ? "Deleting..."
                                            : "Delete"}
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
                              );
                            }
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
        .leave-credit-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .leave-credit-page .leave-credit-table {
          min-width: 1200px;
        }
        .leave-credit-page .leave-credit-actions {
          gap: 4px;
        }
        .leave-credit-page .leave-credit-actions .form-control {
          width: auto;
          min-width: 180px;
        }
        .leave-credit-page .leave-credit-row-actions {
          min-width: 220px;
          gap: 4px;
        }
        @media (max-width: 767px) {
          .leave-credit-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .leave-credit-page .leave-credit-actions {
            width: 100%;
          }
          .leave-credit-page .leave-credit-actions .form-control,
          .leave-credit-page .leave-credit-actions .btn {
            width: 100%;
            min-width: 0;
            margin-right: 0 !important;
          }
          .leave-credit-page .card-header .d-flex {
            align-items: flex-start !important;
          }
          .leave-credit-page .btn {
            white-space: normal;
          }
          .leave-credit-page .form-control {
            min-width: 0;
          }
          .leave-credit-page .card-body {
            overflow-wrap: anywhere;
          }
          .leave-credit-page .text-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};
export default AdminLeaveCredit;
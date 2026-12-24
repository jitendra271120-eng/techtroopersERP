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
const uniqueStrings = (values = []) =>
  Array.from(
    new Set(
      values
        .filter(Boolean)
        .map((value) => String(value).trim())
        .filter(Boolean)
    )
  );
const isApprovalEvidenceStatus = (value) =>
  ["verified", "approved"].includes(
    String(value || "").trim().toLowerCase()
  );
const emptyActionPlanForm = (college = null, assignedUser = null) => ({
  collegeId: college?.id || "",
  collegeName:
    college?.name ||
    college?.collegeName ||
    college?.college_name ||
    "",
  actionTitle: "",
  actionCategory: "NAAC Preparation",
  assignedTo:
    assignedUser?.uid ||
    assignedUser?.id ||
    "",
  assignedToName:
    assignedUser?.name ||
    assignedUser?.displayName ||
    assignedUser?.facultyName ||
    assignedUser?.email ||
    "",
  priority: "Medium",
  status: "Pending",
  startDate: "",
  targetDate: "",
  completionDate: "",
  progress: "",
  description: "",
  expectedOutcome: "",
  remarks: "",
  evidenceChecklist: [],
  progressLogs: [],
});
export const IqacActionPlanTracker = () => {
  /* =========================================================
     PAGE PERMISSIONS
  ========================================================= */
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
    canApprove,
  } = permissionData;
  const canDelete = permissionData?.canDelete ?? false;
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isStudentRole = activeRoleKey === "student";
  const isFacultyRole = [
    "faculty",
    "teacher",
    "assistantprofessor",
    "associateprofessor",
    "professor",
  ].includes(activeRoleKey);
  const canManageActionPlans = !isStudentRole;
  /* =========================================================
     AUTH / SCOPE
  ========================================================= */
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeLoading, setScopeLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [colleges, setColleges] = useState([]);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [searchText, setSearchText] = useState("");
  const [form, setForm] = useState(
    emptyActionPlanForm()
  );
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        setCurrentUserLoading(true);
        setScopeError("");
        if (!firebaseUser) {
          setCurrentERPUser(null);
          return;
        }
        let userData = null;
        const direct = await getDoc(
          doc(db, "users", firebaseUser.uid)
        );
        if (direct.exists()) {
          userData = {
            id: direct.id,
            ...direct.data(),
          };
        } else if (firebaseUser.email) {
          const snap = await getDocs(
            query(
              collection(db, "users"),
              where("email", "==", firebaseUser.email)
            )
          );
          if (!snap.empty) {
            userData = {
              id: snap.docs[0].id,
              ...snap.docs[0].data(),
            };
          }
        }
        setCurrentERPUser(userData);
        if (!userData) {
          setScopeError(
            "ERP user profile was not found for the logged-in account."
          );
        }
      } catch (error) {
        console.error("ERP user load error:", error);
        setCurrentERPUser(null);
        setScopeError(
          "Unable to load the logged-in ERP user profile."
        );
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
    if (
      editingId &&
      (!canManageActionPlans || !canEdit)
    ) {
      resetForm();
    }
  }, [
    editingId,
    canEdit,
    canManageActionPlans,
    activeRole,
  ]);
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
      const direct = await getDoc(
        doc(db, "colleges", String(key))
      );
      if (direct.exists()) {
        return {
          id: direct.id,
          ...direct.data(),
        };
      }
    } catch (error) {
      console.warn(
        "Direct college lookup warning:",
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
            where(field, "==", key)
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
          `College lookup warning for ${field}:`,
          error
        );
      }
    }
    return null;
  };
  const currentIdentityIds = () =>
    uniqueStrings([
      currentERPUser?.id,
      currentERPUser?.uid,
      auth.currentUser?.uid,
    ]);
  const canAccessCollege = (
    collegeId,
    collegeIdOverride = scopedCollegeId
  ) =>
    isSuperAdmin ||
    Boolean(
      collegeIdOverride &&
        collegeId &&
        String(collegeIdOverride) ===
          String(collegeId)
    );
  const isOwnAssignment = (item) => {
    if (!isFacultyRole) return true;
    const assignedTo = String(
      item?.assignedTo || ""
    ).trim();
    return Boolean(
      assignedTo &&
        currentIdentityIds().includes(assignedTo)
    );
  };
  const canAccessRecord = (
    item,
    collegeIdOverride = scopedCollegeId
  ) => {
    if (!item || isStudentRole) return false;
    if (isSuperAdmin) return true;
    if (
      !canAccessCollege(
        item.collegeId,
        collegeIdOverride
      )
    ) {
      return false;
    }
    if (isFacultyRole) {
      return isOwnAssignment(item);
    }
    return true;
  };
  const clearRoleState = () => {
    setColleges([]);
    setUsers([]);
    setRecords([]);
    setEditingId(null);
    setViewRecord(null);
    setFilterStatus("");
    setFilterPriority("");
    setSearchText("");
    setForm(
      emptyActionPlanForm()
    );
  };
  const initializePageScope = async () => {
    try {
      setScopeLoading(true);
      clearRoleState();
      setScopeError("");
      if (!canView) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        return;
      }
      if (!currentERPUser) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        setScopeError(
          "ERP user profile was not found for the logged-in account."
        );
        return;
      }
      if (isSuperAdmin) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        await Promise.all([
          fetchColleges("", null),
          fetchUsers(""),
          fetchRecords(""),
        ]);
        return;
      }
      const ownCollege =
        await resolveOwnCollege();
      if (!ownCollege) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }
      setScopedCollegeId(ownCollege.id);
      setFilterCollegeId(ownCollege.id);
      const assignedUser =
        isFacultyRole
          ? currentERPUser
          : null;
      setForm(
        emptyActionPlanForm(
          ownCollege,
          assignedUser
        )
      );
      await Promise.all([
        fetchColleges(
          ownCollege.id,
          ownCollege
        ),
        fetchUsers(
          ownCollege.id
        ),
        fetchRecords(
          ownCollege.id
        ),
      ]);
    } catch (error) {
      console.error(
        "IQAC Action Plan scope error:",
        error
      );
      setScopeError(
        error.message ||
          "Unable to prepare IQAC Action Plan access."
      );
    } finally {
      setScopeLoading(false);
    }
  };
  const getTodayDate = () => {
    return new Date().toISOString().split("T")[0];
  };
  const fetchColleges = async (
    collegeIdOverride = scopedCollegeId,
    resolvedCollege = null
  ) => {
    try {
      if (isSuperAdmin) {
        const snap = await getDocs(
          collection(db, "colleges")
        );
        const data = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setColleges(data);
        return data;
      }
      if (!collegeIdOverride) {
        setColleges([]);
        return [];
      }
      if (
        resolvedCollege?.id ===
        collegeIdOverride
      ) {
        setColleges([resolvedCollege]);
        return [resolvedCollege];
      }
      const snap = await getDoc(
        doc(
          db,
          "colleges",
          collegeIdOverride
        )
      );
      if (snap.exists()) {
        const item = {
          id: snap.id,
          ...snap.data(),
        };
        setColleges([item]);
        return [item];
      }
      setColleges([]);
      return [];
    } catch (error) {
      console.error(
        "College fetch error:",
        error
      );
      setColleges([]);
      return [];
    }
  };
  const fetchUsers = async (
    collegeIdOverride = scopedCollegeId
  ) => {
    try {
      if (isStudentRole) {
        setUsers([]);
        return [];
      }
      if (isFacultyRole) {
        const ownUser = currentERPUser
          ? [currentERPUser]
          : [];
        setUsers(ownUser);
        return ownUser;
      }
      let snap;
      if (isSuperAdmin) {
        snap = await getDocs(
          collection(db, "users")
        );
      } else {
        if (!collegeIdOverride) {
          setUsers([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(db, "users"),
            where(
              "collegeId",
              "==",
              collegeIdOverride
            )
          )
        );
      }
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      setUsers(data);
      return data;
    } catch (error) {
      console.error(
        "User fetch error:",
        error
      );
      setUsers([]);
      return [];
    }
  };
  const fetchRecords = async (
    collegeIdOverride = scopedCollegeId
  ) => {
    try {
      setLoading(true);
      if (isStudentRole) {
        setRecords([]);
        return [];
      }
      if (isFacultyRole) {
        if (!collegeIdOverride) {
          setRecords([]);
          return [];
        }
        const identityIds =
          currentIdentityIds();
        const snapshots =
          await Promise.all(
            identityIds.map((identityId) =>
              getDocs(
                query(
                  collection(
                    db,
                    "iqac_action_plans"
                  ),
                  where(
                    "collegeId",
                    "==",
                    collegeIdOverride
                  ),
                  where(
                    "assignedTo",
                    "==",
                    identityId
                  )
                )
              )
            )
          );
        const map = new Map();
        snapshots.forEach((snapshot) => {
          snapshot.docs.forEach((d) => {
            map.set(d.id, {
              id: d.id,
              ...d.data(),
            });
          });
        });
        const data = Array.from(
          map.values()
        ).filter((item) =>
          canAccessRecord(
            item,
            collegeIdOverride
          )
        );
        setRecords(data);
        return data;
      }
      let snap;
      if (isSuperAdmin) {
        snap = await getDocs(
          collection(
            db,
            "iqac_action_plans"
          )
        );
      } else {
        if (!collegeIdOverride) {
          setRecords([]);
          return [];
        }
        snap = await getDocs(
          query(
            collection(
              db,
              "iqac_action_plans"
            ),
            where(
              "collegeId",
              "==",
              collegeIdOverride
            )
          )
        );
      }
      const data = snap.docs
        .map((d) => ({
          id: d.id,
          ...d.data(),
        }))
        .filter((item) =>
          canAccessRecord(
            item,
            collegeIdOverride
          )
        );
      setRecords(data);
      return data;
    } catch (error) {
      console.error(error);
      setRecords([]);
      alert(
        "Failed to load action plans"
      );
      return [];
    } finally {
      setLoading(false);
    }
  };
  const handleCollegeChange = (e) => {
    if (!isSuperAdmin) return;
    const collegeId = e.target.value;
    const college = colleges.find(
      (c) => c.id === collegeId
    );
    setForm({
      ...form,
      collegeId,
      collegeName: getCollegeName(college),
    });
  };
  const handleAssignedToChange = (e) => {
    if (isFacultyRole) return;
    const assignedTo = e.target.value;
    const user = users.find(
      (u) => u.id === assignedTo || u.uid === assignedTo
    );
    setForm({
      ...form,
      assignedTo,
      assignedToName: getUserName(user),
    });
  };
  const canModifyCurrentForm = () =>
    canManageActionPlans &&
    (editingId ? canEdit : canAdd);
  const ensureCanModify = () => {
    if (canModifyCurrentForm()) {
      return true;
    }
    alert(
      editingId
        ? "Edit permission is required."
        : "Add permission is required."
    );
    return false;
  };
  const addEvidence = () => {
    if (!ensureCanModify()) return;
    setForm({
      ...form,
      evidenceChecklist: [
        ...form.evidenceChecklist,
        {
          title: "",
          status: "Pending",
          remarks: "",
        },
      ],
    });
  };
  const updateEvidence = (index, field, value) => {
    if (!ensureCanModify()) return;
    const updated = [...form.evidenceChecklist];
    const oldValue =
      updated[index]?.[field];
    if (
      field === "status" &&
      String(oldValue || "") !==
        String(value || "") &&
      (
        isApprovalEvidenceStatus(
          oldValue
        ) ||
        isApprovalEvidenceStatus(
          value
        )
      ) &&
      !canApprove
    ) {
      alert(
        "Approve permission is required to set or change Verified / Approved evidence status."
      );
      return;
    }
    updated[index][field] = value;
    setForm({
      ...form,
      evidenceChecklist: updated,
    });
  };
  const removeEvidence = (index) => {
    if (!ensureCanModify()) return;
    const updated = [...form.evidenceChecklist];
    updated.splice(index, 1);
    setForm({
      ...form,
      evidenceChecklist: updated,
    });
  };
  const addProgressLog = () => {
    if (!ensureCanModify()) return;
    setForm({
      ...form,
      progressLogs: [
        ...form.progressLogs,
        {
          date: getTodayDate(),
          progress: "",
          remarks: "",
        },
      ],
    });
  };
  const updateProgressLog = (index, field, value) => {
    if (!ensureCanModify()) return;
    const updated = [...form.progressLogs];
    updated[index][field] = value;
    setForm({
      ...form,
      progressLogs: updated,
    });
  };
  const removeProgressLog = (index) => {
    if (!ensureCanModify()) return;
    const updated = [...form.progressLogs];
    updated.splice(index, 1);
    setForm({
      ...form,
      progressLogs: updated,
    });
  };
  const resetForm = () => {
    setEditingId(null);
    const ownCollege =
      !isSuperAdmin &&
      scopedCollegeId
        ? colleges.find(
            (college) =>
              college.id ===
              scopedCollegeId
          ) || {
            id: scopedCollegeId,
          }
        : null;
    setForm(
      emptyActionPlanForm(
        ownCollege,
        isFacultyRole
          ? currentERPUser
          : null
      )
    );
  };
  const saveRecord = async (e) => {
    e.preventDefault();
    if (
      !canManageActionPlans ||
      (
        editingId
          ? !canEdit
          : !canAdd
      )
    ) {
      alert(
        isStudentRole
          ? "Student role has read-only access to IQAC Action Plans."
          : editingId
            ? "You do not have Edit permission."
            : "You do not have Add permission."
      );
      return;
    }
    const editingRecord =
      editingId
        ? records.find(
            (item) =>
              item.id === editingId
          )
        : null;
    if (
      editingRecord &&
      !canAccessRecord(editingRecord)
    ) {
      alert(
        "You cannot update an action plan outside your permitted scope."
      );
      return;
    }
    if (
      !form.collegeId ||
      !form.actionTitle ||
      !form.assignedTo
    ) {
      alert(
        "Please fill mandatory fields"
      );
      return;
    }
    if (
      !isSuperAdmin &&
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot save an action plan outside your permitted college."
      );
      return;
    }
    const assignedUser =
      users.find(
        (u) =>
          u.id === form.assignedTo ||
          u.uid === form.assignedTo
      );
    if (!assignedUser) {
      alert(
        "Selected assigned user is not available in your permitted scope."
      );
      return;
    }
    if (
      !isSuperAdmin &&
      !isFacultyRole &&
      assignedUser.collegeId &&
      String(
        assignedUser.collegeId
      ) !==
        String(form.collegeId)
    ) {
      alert(
        "Selected assigned user belongs to another college."
      );
      return;
    }
    if (
      isFacultyRole &&
      !currentIdentityIds().includes(
        String(form.assignedTo)
      )
    ) {
      alert(
        "Faculty role can manage only action plans assigned to itself."
      );
      return;
    }
    const progress =
      Number(
        form.progress || 0
      );
    if (
      Number.isNaN(progress) ||
      progress < 0 ||
      progress > 100
    ) {
      alert(
        "Progress must be between 0 and 100."
      );
      return;
    }
    try {
      setLoading(true);
      const payload = {
        ...form,
        progress,
        updatedAt:
          serverTimestamp(),
      };
      if (editingId) {
        await updateDoc(
          doc(
            db,
            "iqac_action_plans",
            editingId
          ),
          payload
        );
        alert(
          "Action plan updated successfully"
        );
      } else {
        await addDoc(
          collection(
            db,
            "iqac_action_plans"
          ),
          {
            ...payload,
            createdAt:
              serverTimestamp(),
          }
        );
        alert(
          "Action plan saved successfully"
        );
      }
      resetForm();
      await fetchRecords(
        isSuperAdmin
          ? ""
          : scopedCollegeId
      );
    } catch (error) {
      console.error(error);
      alert(
        "Failed to save action plan"
      );
    } finally {
      setLoading(false);
    }
  };
  const editRecord = (item) => {
    if (
      !canManageActionPlans ||
      !canEdit
    ) {
      alert(
        "You do not have Edit permission."
      );
      return;
    }
    if (!canAccessRecord(item)) {
      alert(
        "You cannot edit this action plan."
      );
      return;
    }
    setEditingId(item.id);
    setForm({
      collegeId: item.collegeId || "",
      collegeName: item.collegeName || "",
      actionTitle: item.actionTitle || "",
      actionCategory:
        item.actionCategory || "NAAC Preparation",
      assignedTo: item.assignedTo || "",
      assignedToName: item.assignedToName || "",
      priority: item.priority || "Medium",
      status: item.status || "Pending",
      startDate: item.startDate || "",
      targetDate: item.targetDate || "",
      completionDate: item.completionDate || "",
      progress: item.progress || "",
      description: item.description || "",
      expectedOutcome: item.expectedOutcome || "",
      remarks: item.remarks || "",
      evidenceChecklist:
        item.evidenceChecklist || [],
      progressLogs: item.progressLogs || [],
    });
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };
  const deleteRecord = async (item) => {
    if (
      !canManageActionPlans ||
      !canDelete
    ) {
      alert(
        "You do not have Delete permission."
      );
      return;
    }
    if (!canAccessRecord(item)) {
      alert(
        "You cannot delete this action plan."
      );
      return;
    }
    if (
      !window.confirm(
        "Delete this action plan record?"
      )
    ) {
      return;
    }
    try {
      setLoading(true);
      await deleteDoc(
        doc(
          db,
          "iqac_action_plans",
          item.id
        )
      );
      alert(
        "Action plan deleted successfully"
      );
      await fetchRecords(
        isSuperAdmin
          ? ""
          : scopedCollegeId
      );
    } catch (error) {
      console.error(error);
      alert(
        "Failed to delete action plan"
      );
    } finally {
      setLoading(false);
    }
  };
  const filteredRecords = useMemo(() => {
    return records.filter((item) => {
      if (!canAccessRecord(item)) {
        return false;
      }
      const collegeMatch = filterCollegeId
        ? item.collegeId === filterCollegeId
        : true;
      const statusMatch = filterStatus
        ? item.status === filterStatus
        : true;
      const priorityMatch = filterPriority
        ? item.priority === filterPriority
        : true;
      const text = `
        ${item.collegeName || ""}
        ${item.actionTitle || ""}
        ${item.actionCategory || ""}
        ${item.assignedToName || ""}
        ${item.priority || ""}
        ${item.status || ""}
      `.toLowerCase();
      return (
        collegeMatch &&
        statusMatch &&
        priorityMatch &&
        text.includes(searchText.toLowerCase())
      );
    });
  }, [
    records,
    filterCollegeId,
    filterStatus,
    filterPriority,
    searchText,
    activeRole,
    scopedCollegeId,
  ]);
  const stats = useMemo(() => {
    const total = filteredRecords.length;
    const completed = filteredRecords.filter(
      (r) =>
        r.status === "Completed" ||
        r.status === "Closed"
    ).length;
    const pending = filteredRecords.filter(
      (r) => r.status === "Pending"
    ).length;
    const inProgress = filteredRecords.filter(
      (r) => r.status === "In Progress"
    ).length;
    const delayed = filteredRecords.filter(
      (r) => r.status === "Delayed"
    ).length;
    const avgProgress = total
      ? (
          filteredRecords.reduce(
            (sum, r) =>
              sum + Number(r.progress || 0),
            0
          ) / total
        ).toFixed(2)
      : "0.00";
    return {
      total,
      completed,
      pending,
      inProgress,
      delayed,
      avgProgress,
    };
  }, [filteredRecords]);
  const clearFilters = () => {
    setFilterCollegeId(
      isSuperAdmin
        ? ""
        : scopedCollegeId
    );
    setFilterStatus("");
    setFilterPriority("");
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
            return `"${String(value).replace(
              /"/g,
              '""'
            )}"`;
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
      alert(
        "You do not have Export permission."
      );
      return;
    }
    const rows = filteredRecords.map((item) => ({
      College: item.collegeName || "",
      ActionTitle: item.actionTitle || "",
      Category: item.actionCategory || "",
      AssignedTo: item.assignedToName || "",
      Priority: item.priority || "",
      Status: item.status || "",
      Progress: `${item.progress || 0}%`,
      StartDate: item.startDate || "",
      TargetDate: item.targetDate || "",
      CompletionDate:
        item.completionDate || "",
      Evidence:
        item.evidenceChecklist?.length || 0,
      Remarks: item.remarks || "",
    }));
    exportToCSV("IQAC_Action_Plans", rows);
  };
  const openViewRecord = (item) => {
    if (
      !canView ||
      !canAccessRecord(item)
    ) {
      alert(
        "You cannot view this action plan."
      );
      return;
    }
    setViewRecord(item);
  };
  if (
    permissionLoading ||
    currentUserLoading ||
    scopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="alert alert-info">
            Loading IQAC Action Plan Tracker...
          </div>
        </div>
      </div>
    );
  }
  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="alert alert-danger">
            <b>Access Denied</b>
            <br />
            You do not have View permission for this page.
            <br />
            <small>
              Active Role: {String(activeRole || "-")} | Page: {pagePath || "-"}
            </small>
            {permissionError ? (
              <>
                <br />
                <small>{permissionError}</small>
              </>
            ) : null}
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
            IQAC Action Plan Tracker
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>IQAC Action Plan Tracker</u>
                </div>
              </div>
              <div className="card-body">
                {scopeError ? (
                  <div className="alert alert-danger">
                    {scopeError}
                  </div>
                ) : null}
                {isStudentRole ? (
                  <div className="alert alert-info">
                    Student role does not receive administrative IQAC action-plan records on this page.
                  </div>
                ) : null}
                {isFacultyRole ? (
                  <div className="alert alert-secondary">
                    Faculty mode is limited to action plans assigned to the logged-in faculty member.
                  </div>
                ) : null}
                {canManageActionPlans &&
                (canAdd || editingId) ? (
                <form onSubmit={saveRecord}>
                  <div className="row mb-3">
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.collegeId}
                        onChange={handleCollegeChange}
                        disabled={!isSuperAdmin}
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
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <input
                        className="form-control"
                        placeholder="Action Title"
                        value={form.actionTitle}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            actionTitle:
                              e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.actionCategory}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            actionCategory:
                              e.target.value,
                          })
                        }
                      >
                        <option>
                          NAAC Preparation
                        </option>
                        <option>
                          SSR Preparation
                        </option>
                        <option>
                          AQAR Compliance
                        </option>
                        <option>
                          Academic Audit
                        </option>
                        <option>
                          Infrastructure
                          Improvement
                        </option>
                        <option>
                          Documentation
                        </option>
                        <option>
                          Feedback Analysis
                        </option>
                      </select>
                    </div>
                    <div className="col-12 col-md-3 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.assignedTo}
                        onChange={
                          handleAssignedToChange
                        }
                        disabled={isFacultyRole}
                      >
                        <option value="">
                          Select Assigned User
                        </option>
                        {users.map((user) => (
                          <option
                            key={user.id}
                            value={
                              user.uid || user.id
                            }
                          >
                            {getUserName(user)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="row mb-3">
                    <div className="col-12 col-md-2 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.priority}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            priority:
                              e.target.value,
                          })
                        }
                      >
                        <option>Low</option>
                        <option>Medium</option>
                        <option>High</option>
                        <option>Critical</option>
                      </select>
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <select
                        className="form-control defineDrop"
                        value={form.status}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            status:
                              e.target.value,
                          })
                        }
                      >
                        <option>Pending</option>
                        <option>
                          In Progress
                        </option>
                        <option>Completed</option>
                        <option>Delayed</option>
                        <option>Closed</option>
                      </select>
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="date"
                        className="form-control"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            startDate:
                              e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="date"
                        className="form-control"
                        value={form.targetDate}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            targetDate:
                              e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-2 mb-2">
                      <input
                        type="number"
                        className="form-control"
                        placeholder="Progress %"
                        value={form.progress}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            progress:
                              e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="col-12 col-md-1 mb-2">
                      <button
                        type="submit"
                        className="btn btn-success w-100"
                      >
                        {editingId
                          ? "Update"
                          : "Save"}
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
                    <div className="col-12 col-md-4 mb-2">
                      <textarea
                        rows="4"
                        className="form-control"
                        placeholder="Action Description"
                        value={form.description}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            description:
                              e.target.value,
                          })
                        }
                      ></textarea>
                    </div>
                    <div className="col-12 col-md-4 mb-2">
                      <textarea
                        rows="4"
                        className="form-control"
                        placeholder="Expected Outcome"
                        value={form.expectedOutcome}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            expectedOutcome:
                              e.target.value,
                          })
                        }
                      ></textarea>
                    </div>
                    <div className="col-12 col-md-4 mb-2">
                      <textarea
                        rows="4"
                        className="form-control"
                        placeholder="Remarks"
                        value={form.remarks}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            remarks:
                              e.target.value,
                          })
                        }
                      ></textarea>
                    </div>
                  </div>
                  <div className="row mb-4">
                    <div className="col-12 col-md-12 mb-2">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>
                              Evidence Checklist
                            </u>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm defineButton"
                            onClick={addEvidence}
                          >
                            Add Evidence
                          </button>
                        </div>
                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>
                                    Evidence Title
                                  </th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form
                                  .evidenceChecklist
                                  .length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan="4"
                                      className="text-center"
                                    >
                                      No evidence added
                                    </td>
                                  </tr>
                                ) : (
                                  form.evidenceChecklist.map(
                                    (
                                      item,
                                      index
                                    ) => (
                                      <tr
                                        key={index}
                                      >
                                        <td>
                                          <input
                                            className="form-control"
                                            value={
                                              item.title
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateEvidence(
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
                                              item.status
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateEvidence(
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
                                              Uploaded
                                            </option>
                                            <option
                                              disabled={!canApprove}
                                            >
                                              Verified
                                            </option>
                                            <option
                                              disabled={!canApprove}
                                            >
                                              Approved
                                            </option>
                                          </select>
                                        </td>
                                        <td>
                                          <input
                                            className="form-control"
                                            value={
                                              item.remarks
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateEvidence(
                                                index,
                                                "remarks",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() =>
                                              removeEvidence(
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
                    <div className="col-12 col-md-12 mb-2">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>Progress Logs</u>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm defineButton"
                            onClick={addProgressLog}
                          >
                            Add Progress
                          </button>
                        </div>
                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>Date</th>
                                  <th>Progress %</th>
                                  <th>Remarks</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form.progressLogs
                                  .length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan="4"
                                      className="text-center"
                                    >
                                      No progress logs
                                      added
                                    </td>
                                  </tr>
                                ) : (
                                  form.progressLogs.map(
                                    (
                                      item,
                                      index
                                    ) => (
                                      <tr
                                        key={index}
                                      >
                                        <td>
                                          <input
                                            type="date"
                                            className="form-control"
                                            value={
                                              item.date
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateProgressLog(
                                                index,
                                                "date",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <input
                                            type="number"
                                            className="form-control"
                                            value={
                                              item.progress
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateProgressLog(
                                                index,
                                                "progress",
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
                                              item.remarks
                                            }
                                            onChange={(
                                              e
                                            ) =>
                                              updateProgressLog(
                                                index,
                                                "remarks",
                                                e.target
                                                  .value
                                              )
                                            }
                                          />
                                        </td>
                                        <td>
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() =>
                                              removeProgressLog(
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
                      onChange={(e) =>
                        setFilterCollegeId(
                          e.target.value
                        )
                      }
                      disabled={!isSuperAdmin}
                    >
                      <option value="">
                        All Colleges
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
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterStatus}
                      onChange={(e) =>
                        setFilterStatus(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        All Status
                      </option>
                      <option>Pending</option>
                      <option>
                        In Progress
                      </option>
                      <option>Completed</option>
                      <option>Delayed</option>
                      <option>Closed</option>
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterPriority}
                      onChange={(e) =>
                        setFilterPriority(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        All Priority
                      </option>
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                      <option>Critical</option>
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search action plans"
                      value={searchText}
                      onChange={(e) =>
                        setSearchText(
                          e.target.value
                        )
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
                    Loading action plans...
                  </div>
                ) : (
                  <>
                    <div className="row mb-4">
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>Total:</b>{" "}
                          {stats.total}
                          <br />
                          <small>
                            Action plans
                          </small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Completed:</b>{" "}
                          {stats.completed}
                          <br />
                          <small>
                            Finished actions
                          </small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>In Progress:</b>{" "}
                          {stats.inProgress}
                          <br />
                          <small>
                            Ongoing tasks
                          </small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-danger mb-0">
                          <b>Pending:</b>{" "}
                          {stats.pending}
                          <br />
                          <small>
                            Yet to start
                          </small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>Delayed:</b>{" "}
                          {stats.delayed}
                          <br />
                          <small>
                            Deadline exceeded
                          </small>
                        </div>
                      </div>
                      <div className="col-12 col-md-2 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Avg Progress:</b>{" "}
                          {stats.avgProgress}%
                          <br />
                          <small>
                            Overall completion
                          </small>
                        </div>
                      </div>
                    </div>
                    <div className="row">
                      <div className="col-12 col-md-12 mb-2">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>
                                Saved Action Plans
                              </u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>Action</th>
                                    <th>Assigned To</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                    <th>Progress</th>
                                    <th>Target Date</th>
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
                                        No action plans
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
                                              item.actionTitle
                                            }
                                            <br />
                                            <small>
                                              {
                                                item.actionCategory
                                              }
                                            </small>
                                          </td>
                                          <td>
                                            {
                                              item.assignedToName
                                            }
                                          </td>
                                          <td>
                                            {
                                              item.priority
                                            }
                                          </td>
                                          <td>
                                            {
                                              item.status
                                            }
                                          </td>
                                          <td>
                                            {
                                              item.progress
                                            }
                                            %
                                          </td>
                                          <td>
                                            {
                                              item.targetDate
                                            }
                                          </td>
                                          <td>
                                            <button
                                              type="button"
                                              className="btn btn-info btn-sm mr-1 mb-1"
                                              onClick={() =>
                                                openViewRecord(
                                                  item
                                                )
                                              }
                                            >
                                              View
                                            </button>
                                            {canManageActionPlans && canEdit ? (
                                              <button
                                                type="button"
                                                className="btn btn-primary btn-sm mr-1 mb-1"
                                                onClick={() =>
                                                  editRecord(
                                                    item
                                                  )
                                                }
                                              >
                                                Edit
                                              </button>
                                            ) : null}
                                            {canManageActionPlans && canDelete ? (
                                              <button
                                                type="button"
                                                className="btn btn-danger btn-sm mb-1"
                                                onClick={() =>
                                                  deleteRecord(
                                                    item
                                                  )
                                                }
                                              >
                                                Delete
                                              </button>
                                            ) : null}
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
          className="modal d-block"
          tabIndex="-1"
          role="dialog"
          style={{
            background:
              "rgba(0,0,0,0.45)",
            padding:
              "10px",
          }}
        >
          <div
            className="modal-dialog modal-xl"
            role="document"
            style={{
              maxWidth:
                "1100px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto",
            }}
          >
            <div
              className="modal-content"
              style={{
                height:
                  "100%",
                display:
                  "flex",
                flexDirection:
                  "column",
                overflow:
                  "hidden",
              }}
            >
              <div className="modal-header">
                <h5 className="modal-title">
                  Action Plan Details
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewRecord(null)
                  }
                >
                  <span>×</span>
                </button>
              </div>
              <div
                className="modal-body"
                style={{
                  flex:
                    "1 1 auto",
                  minHeight:
                    0,
                  overflowY:
                    "auto",
                  overflowX:
                    "auto",
                  WebkitOverflowScrolling:
                    "touch",
                }}
              >
                <div className="row">
                  <div className="col-12 col-md-4 mb-3">
                    <b>College</b>
                    <div>
                      {viewRecord.collegeName || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Action</b>
                    <div>
                      {viewRecord.actionTitle || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Category</b>
                    <div>
                      {viewRecord.actionCategory || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Assigned To</b>
                    <div>
                      {viewRecord.assignedToName || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Priority / Status</b>
                    <div>
                      {viewRecord.priority || "-"} / {viewRecord.status || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Progress</b>
                    <div>
                      {Number(viewRecord.progress || 0)}%
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Start Date</b>
                    <div>
                      {viewRecord.startDate || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Target Date</b>
                    <div>
                      {viewRecord.targetDate || "-"}
                    </div>
                  </div>
                  <div className="col-12 col-md-4 mb-3">
                    <b>Completion Date</b>
                    <div>
                      {viewRecord.completionDate || "-"}
                    </div>
                  </div>
                  <div className="col-12 mb-3">
                    <b>Description</b>
                    <div>
                      {viewRecord.description || "-"}
                    </div>
                  </div>
                  <div className="col-12 mb-3">
                    <b>Expected Outcome</b>
                    <div>
                      {viewRecord.expectedOutcome || "-"}
                    </div>
                  </div>
                  <div className="col-12 mb-3">
                    <b>Remarks</b>
                    <div>
                      {viewRecord.remarks || "-"}
                    </div>
                  </div>
                </div>
                <h6>
                  Evidence Checklist
                </h6>
                <div className="table-responsive mb-4">
                  <table
                    className="table table-bordered table-sm"
                    style={{
                      minWidth:
                        "700px",
                    }}
                  >
                    <thead>
                      <tr>
                        <th>Evidence</th>
                        <th>Status</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(viewRecord.evidenceChecklist || []).length ? (
                        (viewRecord.evidenceChecklist || []).map(
                          (item, index) => (
                            <tr key={index}>
                              <td>{item.title || "-"}</td>
                              <td>{item.status || "-"}</td>
                              <td>{item.remarks || "-"}</td>
                            </tr>
                          )
                        )
                      ) : (
                        <tr>
                          <td
                            colSpan="3"
                            className="text-center"
                          >
                            No evidence records
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <h6>
                  Progress Logs
                </h6>
                <div className="table-responsive">
                  <table
                    className="table table-bordered table-sm"
                    style={{
                      minWidth:
                        "700px",
                    }}
                  >
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Progress</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(viewRecord.progressLogs || []).length ? (
                        (viewRecord.progressLogs || []).map(
                          (item, index) => (
                            <tr key={index}>
                              <td>{item.date || "-"}</td>
                              <td>{item.progress || 0}%</td>
                              <td>{item.remarks || "-"}</td>
                            </tr>
                          )
                        )
                      ) : (
                        <tr>
                          <td
                            colSpan="3"
                            className="text-center"
                          >
                            No progress logs
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div
                className="modal-footer"
                style={{
                  flex:
                    "0 0 auto",
                  flexWrap:
                    "wrap",
                  paddingBottom:
                    "calc(0.75rem + env(safe-area-inset-bottom))",
                }}
              >
                {canManageActionPlans && canEdit ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const item =
                        viewRecord;
                      setViewRecord(null);
                      editRecord(item);
                    }}
                  >
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setViewRecord(null)
                  }
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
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
const isApprovalStatus = (value) =>
  ["verified", "completed", "approved"].includes(
    String(value || "").trim().toLowerCase()
  );
const isRejectStatus = (value) =>
  String(value || "").trim().toLowerCase() === "rejected";
export const NaacCriteriaManager = () => {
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
    canReject,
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
  /* Student is not an administrative owner of NAAC criteria. */
  const canManageCriteria = !isStudentRole;
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeLoading, setScopeLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [viewRecord, setViewRecord] = useState(null);
  const [colleges, setColleges] = useState([]);
  const [users, setUsers] = useState([]);
  const [records, setRecords] = useState([]);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterCriteriaNo, setFilterCriteriaNo] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const criteriaList = [
    {
      no: 1,
      name: "Curricular Aspects",
      metrics: [
        "Curriculum Planning and Implementation",
        "Academic Flexibility",
        "Curriculum Enrichment",
        "Feedback System",
      ],
    },
    {
      no: 2,
      name: "Teaching-Learning & Evaluation",
      metrics: [
        "Student Enrolment",
        "Student Teacher Ratio",
        "Teaching Learning Process",
        "Teacher Profile and Quality",
        "Evaluation Process",
        "Student Performance",
      ],
    },
    {
      no: 3,
      name: "Research, Innovations & Extension",
      metrics: [
        "Research Ecosystem",
        "Innovation Ecosystem",
        "Research Publications",
        "Extension Activities",
        "Collaboration",
      ],
    },
    {
      no: 4,
      name: "Infrastructure & Learning Resources",
      metrics: [
        "Physical Facilities",
        "Library Resources",
        "IT Infrastructure",
        "Maintenance of Campus Infrastructure",
      ],
    },
    {
      no: 5,
      name: "Student Support & Progression",
      metrics: [
        "Student Support",
        "Student Progression",
        "Student Participation",
        "Alumni Engagement",
      ],
    },
    {
      no: 6,
      name: "Governance, Leadership & Management",
      metrics: [
        "Institutional Vision and Leadership",
        "Strategy Development",
        "Faculty Empowerment",
        "Financial Management",
        "IQAC Contribution",
      ],
    },
    {
      no: 7,
      name: "Institutional Values & Best Practices",
      metrics: [
        "Gender Equity",
        "Environmental Consciousness",
        "Human Values",
        "Best Practices",
        "Institutional Distinctiveness",
      ],
    },
  ];
  const [form, setForm] = useState({
    collegeId: "",
    collegeName: "",
    criteriaNo: "",
    criteriaName: "",
    coordinatorId: "",
    coordinatorName: "",
    status: "Pending",
    progress: "",
    targetDate: "",
    remarks: "",
    metrics: [],
    documents: [],
  });
  /* =========================================================
     CURRENT ERP USER
  ========================================================= */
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
            query(collection(db, "users"), where("email", "==", firebaseUser.email))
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
    if (editingId && (!canManageCriteria || !canEdit)) {
      resetForm();
    }
  }, [canEdit, canManageCriteria, editingId]);
  const getUserCollegeKey = (profile = {}) =>
    profile?.collegeId ||
    profile?.college?.id ||
    profile?.college?.value ||
    profile?.collegeCode ||
    (typeof profile?.college === "string" ? profile.college : "") ||
    profile?.collegeName ||
    "";
  const currentUserIdentifiers = () =>
    uniqueStrings([
      currentERPUser?.id,
      currentERPUser?.uid,
      auth.currentUser?.uid,
    ]);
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
  const isOwnCoordinatorRecord = (item) => {
    if (!isFacultyRole) return true;
    return currentUserIdentifiers().includes(String(item?.coordinatorId || ""));
  };
  const canAccessRecord = (item, collegeIdOverride = scopedCollegeId) => {
    if (!item || isStudentRole) return false;
    if (isSuperAdmin) return true;
    return (
      canAccessCollege(item.collegeId, collegeIdOverride) &&
      isOwnCoordinatorRecord(item)
    );
  };
  const createEmptyForm = (college = null) => ({
    collegeId: college?.id || "",
    collegeName: getCollegeName(college),
    criteriaNo: "",
    criteriaName: "",
    coordinatorId: isFacultyRole
      ? currentERPUser?.uid || currentERPUser?.id || ""
      : "",
    coordinatorName: isFacultyRole ? getUserName(currentERPUser) : "",
    status: "Pending",
    progress: "",
    targetDate: "",
    remarks: "",
    metrics: [],
    documents: [],
  });
  const clearRoleState = () => {
    setColleges([]);
    setUsers([]);
    setRecords([]);
    setEditingId(null);
    setViewRecord(null);
    setFilterCriteriaNo("");
    setFilterStatus("");
    setSearchText("");
    setForm({
      collegeId: "",
      collegeName: "",
      criteriaNo: "",
      criteriaName: "",
      coordinatorId: "",
      coordinatorName: "",
      status: "Pending",
      progress: "",
      targetDate: "",
      remarks: "",
      metrics: [],
      documents: [],
    });
  };
  const initializePageScope = async () => {
    clearRoleState();
    setScopeError("");
    setScopeLoading(true);
    try {
      if (!canView) {
        setScopedCollegeId("");
        return;
      }
      if (!currentERPUser) {
        setScopedCollegeId("");
        setScopeError("ERP user profile not found for the logged-in account.");
        return;
      }
      if (isSuperAdmin) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        await Promise.all([fetchColleges(""), fetchUsers(""), fetchRecords("")]);
        return;
      }
      const ownCollege = await resolveOwnCollege();
      if (!ownCollege) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        setScopeError("No valid college is assigned to your ERP user account.");
        return;
      }
      setScopedCollegeId(ownCollege.id);
      setFilterCollegeId(ownCollege.id);
      setForm(createEmptyForm(ownCollege));
      await Promise.all([
        fetchColleges(ownCollege.id, ownCollege),
        fetchUsers(ownCollege.id),
        fetchRecords(ownCollege.id),
      ]);
    } catch (error) {
      console.error("NAAC criteria scope error:", error);
      setScopeError(error.message || "Unable to prepare page access.");
    } finally {
      setScopeLoading(false);
    }
  };
  const getCollegeName = (college) => {
    return college?.name || college?.collegeName || college?.college_name || "";
  };
  const getUserName = (user) => {
    return user?.name || user?.displayName || user?.facultyName || user?.email || "";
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
      if (isFacultyRole) {
        const data = currentERPUser ? [currentERPUser] : [];
        setUsers(data);
        return data;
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
      let data = [];
      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "iqac_criteria"));
        data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } else if (isFacultyRole) {
        if (!collegeIdOverride) {
          setRecords([]);
          return [];
        }
        const identifiers = currentUserIdentifiers();
        const snapshots = await Promise.all(
          identifiers.map((identifier) =>
            getDocs(
              query(
                collection(db, "iqac_criteria"),
                where("collegeId", "==", collegeIdOverride),
                where("coordinatorId", "==", identifier)
              )
            )
          )
        );
        const map = new Map();
        snapshots.forEach((snap) =>
          snap.docs.forEach((d) => map.set(d.id, { id: d.id, ...d.data() }))
        );
        data = Array.from(map.values());
      } else {
        if (!collegeIdOverride) {
          setRecords([]);
          return [];
        }
        const snap = await getDocs(
          query(
            collection(db, "iqac_criteria"),
            where("collegeId", "==", collegeIdOverride)
          )
        );
        data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      data = data.filter((item) =>
        canAccessRecord(item, collegeIdOverride)
      );
      setRecords(data);
      return data;
    } catch (error) {
      console.error("Criteria fetch error:", error);
      setRecords([]);
      alert("Failed to load NAAC criteria records");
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
  const handleCriteriaChange = (e) => {
    const criteriaNo = e.target.value;
    const selected = criteriaList.find((c) => String(c.no) === String(criteriaNo));
    setForm({
      ...form,
      criteriaNo,
      criteriaName: selected?.name || "",
      metrics:
        selected?.metrics?.map((m) => ({
          metricTitle: m,
          status: "Pending",
          score: "",
          remarks: "",
        })) || [],
    });
  };
  const handleCoordinatorChange = (e) => {
    if (isFacultyRole) return;
    const coordinatorId = e.target.value;
    const user = users.find((u) => u.id === coordinatorId || u.uid === coordinatorId);
    setForm({
      ...form,
      coordinatorId,
      coordinatorName: getUserName(user),
    });
  };
  const updateMetric = (index, field, value) => {
    if (editingId ? !canEdit : !canAdd) return;
    if (field === "status" && isApprovalStatus(value) && !canApprove) {
      alert("Approve permission is required for Verified / Completed status.");
      return;
    }
    if (field === "status" && isRejectStatus(value) && !canReject) {
      alert("Reject permission is required for Rejected status.");
      return;
    }
    const updated = [...form.metrics];
    updated[index][field] = value;
    setForm({ ...form, metrics: updated });
  };
  const addDocument = () => {
    if (editingId ? !canEdit : !canAdd) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    setForm({
      ...form,
      documents: [
        ...form.documents,
        {
          documentTitle: "",
          status: "Pending",
          remarks: "",
        },
      ],
    });
  };
  const updateDocument = (index, field, value) => {
    if (editingId ? !canEdit : !canAdd) return;
    if (field === "status" && isApprovalStatus(value) && !canApprove) {
      alert("Approve permission is required for Verified / Approved status.");
      return;
    }
    if (field === "status" && isRejectStatus(value) && !canReject) {
      alert("Reject permission is required for Rejected status.");
      return;
    }
    const updated = [...form.documents];
    updated[index][field] = value;
    setForm({ ...form, documents: updated });
  };
  const removeDocument = (index) => {
    if (editingId ? !canEdit : !canAdd) {
      alert(editingId ? "Edit permission is required." : "Add permission is required.");
      return;
    }
    const updated = [...form.documents];
    updated.splice(index, 1);
    setForm({ ...form, documents: updated });
  };
  const calculateProgress = () => {
    if (!form.metrics.length) return Number(form.progress || 0);
    const completed = form.metrics.filter(
      (m) => m.status === "Completed" || m.status === "Verified"
    ).length;
    return Math.round((completed / form.metrics.length) * 100);
  };
  const resetForm = () => {
    setEditingId(null);
    const ownCollege = !isSuperAdmin
      ? colleges.find((item) => item.id === scopedCollegeId) || null
      : null;
    setForm(createEmptyForm(ownCollege));
  };
  const saveRecord = async (e) => {
    e.preventDefault();
    if (
      !canManageCriteria ||
      (editingId ? !canEdit : !canAdd)
    ) {
      alert(
        isStudentRole
          ? "Student role has read-only access to this administrative page."
          : editingId
          ? "You do not have Edit permission."
          : "You do not have Add permission."
      );
      return;
    }
    const editingRecord = records.find((item) => item.id === editingId) || null;
    if (editingRecord && !canAccessRecord(editingRecord)) {
      alert("You cannot update a criteria record outside your permitted scope.");
      return;
    }
    if (!isSuperAdmin && !canAccessCollege(form.collegeId)) {
      alert("You cannot save a criteria record outside your assigned college.");
      return;
    }
    if (isFacultyRole && !currentUserIdentifiers().includes(String(form.coordinatorId))) {
      alert("Faculty role can manage only criteria assigned to the logged-in faculty member.");
      return;
    }
    if (!form.collegeId || !form.criteriaNo || !form.coordinatorId) {
      alert("Please select college, criteria and coordinator");
      return;
    }
    const previousStatus = editingRecord?.status || "";
    if (
      isApprovalStatus(form.status) &&
      !isApprovalStatus(previousStatus) &&
      !canApprove
    ) {
      alert("Approve permission is required to move criteria to Verified / Completed.");
      return;
    }
    if (isRejectStatus(form.status) && !isRejectStatus(previousStatus) && !canReject) {
      alert("Reject permission is required to reject a criteria record.");
      return;
    }
    if (!canApprove) {
      const previousMetrics = editingRecord?.metrics || [];
      const hasMetricApprovalTransition = form.metrics.some(
        (item, index) =>
          isApprovalStatus(item.status) &&
          !isApprovalStatus(previousMetrics[index]?.status)
      );
      if (hasMetricApprovalTransition) {
        alert("Approve permission is required for Verified / Completed metric status.");
        return;
      }
      const previousDocuments = editingRecord?.documents || [];
      const hasDocumentApprovalTransition = form.documents.some(
        (item, index) =>
          isApprovalStatus(item.status) &&
          !isApprovalStatus(previousDocuments[index]?.status)
      );
      if (hasDocumentApprovalTransition) {
        alert("Approve permission is required for Verified / Approved document status.");
        return;
      }
    }
    if (!canReject) {
      const previousMetrics = editingRecord?.metrics || [];
      const hasMetricRejectTransition = form.metrics.some(
        (item, index) =>
          isRejectStatus(item.status) &&
          !isRejectStatus(previousMetrics[index]?.status)
      );
      if (hasMetricRejectTransition) {
        alert("Reject permission is required for rejected metric status.");
        return;
      }
      const previousDocuments = editingRecord?.documents || [];
      const hasDocumentRejectTransition = form.documents.some(
        (item, index) =>
          isRejectStatus(item.status) &&
          !isRejectStatus(previousDocuments[index]?.status)
      );
      if (hasDocumentRejectTransition) {
        alert("Reject permission is required for rejected document status.");
        return;
      }
    }
    try {
      setLoading(true);
      const payload = {
        ...form,
        progress: Number(form.progress || calculateProgress() || 0),
        updatedBy: currentERPUser?.id || currentERPUser?.uid || "",
        updatedAt: serverTimestamp(),
      };
      if (editingId) {
        await updateDoc(doc(db, "iqac_criteria", editingId), payload);
        alert("NAAC criteria updated successfully");
      } else {
        await addDoc(collection(db, "iqac_criteria"), {
          ...payload,
          createdBy: currentERPUser?.id || currentERPUser?.uid || "",
          createdAt: serverTimestamp(),
        });
        alert("NAAC criteria saved successfully");
      }
      resetForm();
      await fetchRecords(isSuperAdmin ? "" : scopedCollegeId);
    } catch (error) {
      console.error("Save criteria error:", error);
      alert("Failed to save criteria");
    } finally {
      setLoading(false);
    }
  };
  const editRecord = (item) => {
    if (!canManageCriteria || !canEdit) {
      alert("You do not have Edit permission.");
      return;
    }
    if (!canAccessRecord(item)) {
      alert("You cannot edit this criteria record.");
      return;
    }
    setEditingId(item.id);
    setForm({
      collegeId: item.collegeId || "",
      collegeName: item.collegeName || "",
      criteriaNo: item.criteriaNo || "",
      criteriaName: item.criteriaName || "",
      coordinatorId: item.coordinatorId || "",
      coordinatorName: item.coordinatorName || "",
      status: item.status || "Pending",
      progress: item.progress || "",
      targetDate: item.targetDate || "",
      remarks: item.remarks || "",
      metrics: item.metrics || [],
      documents: item.documents || [],
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const deleteRecord = async (item) => {
    if (!canManageCriteria || !canDelete) {
      alert("You do not have Delete permission.");
      return;
    }
    if (!canAccessRecord(item)) {
      alert("You cannot delete this criteria record.");
      return;
    }
    if (!window.confirm("Delete this NAAC criteria record?")) return;
    try {
      setLoading(true);
      await deleteDoc(doc(db, "iqac_criteria", item.id));
      alert("Criteria deleted successfully");
      await fetchRecords(isSuperAdmin ? "" : scopedCollegeId);
    } catch (error) {
      console.error("Delete criteria error:", error);
      alert("Failed to delete criteria");
    } finally {
      setLoading(false);
    }
  };
  const filteredRecords = useMemo(() => {
    return records.filter((item) => {
      if (!canAccessRecord(item)) return false;
      const collegeMatch = filterCollegeId ? item.collegeId === filterCollegeId : true;
      const criteriaMatch = filterCriteriaNo
        ? String(item.criteriaNo) === String(filterCriteriaNo)
        : true;
      const statusMatch = filterStatus ? item.status === filterStatus : true;
      const text = `
        ${item.collegeName || ""}
        ${item.criteriaNo || ""}
        ${item.criteriaName || ""}
        ${item.coordinatorName || ""}
        ${item.status || ""}
        ${item.remarks || ""}
      `.toLowerCase();
      return (
        collegeMatch &&
        criteriaMatch &&
        statusMatch &&
        text.includes(searchText.toLowerCase())
      );
    });
  }, [
    records,
    filterCollegeId,
    filterCriteriaNo,
    filterStatus,
    searchText,
    activeRole,
    scopedCollegeId,
    currentERPUser?.id,
  ]);
  const stats = useMemo(() => {
    const total = filteredRecords.length;
    const completed = filteredRecords.filter(
      (r) => r.status === "Completed" || r.status === "Verified"
    ).length;
    const pending = filteredRecords.filter(
      (r) => !r.status || r.status === "Pending"
    ).length;
    const inProgress = filteredRecords.filter(
      (r) => r.status === "In Progress" || r.status === "Under Review"
    ).length;
    const avgProgress = total
      ? (
          filteredRecords.reduce((sum, r) => sum + Number(r.progress || 0), 0) /
          total
        ).toFixed(2)
      : "0.00";
    const totalDocuments = filteredRecords.reduce(
      (sum, r) => sum + Number(r.documents?.length || 0),
      0
    );
    const verifiedDocuments = filteredRecords.reduce((sum, r) => {
      return (
        sum +
        Number(
          r.documents?.filter(
            (d) => d.status === "Verified" || d.status === "Approved"
          ).length || 0
        )
      );
    }, 0);
    return {
      total,
      completed,
      pending,
      inProgress,
      avgProgress,
      totalDocuments,
      verifiedDocuments,
    };
  }, [filteredRecords]);
  const clearFilters = () => {
    setFilterCollegeId(isSuperAdmin ? "" : scopedCollegeId);
    setFilterCriteriaNo("");
    setFilterStatus("");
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
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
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
      CriteriaNo: item.criteriaNo || "",
      CriteriaName: item.criteriaName || "",
      Coordinator: item.coordinatorName || "",
      Status: item.status || "",
      Progress: `${item.progress || 0}%`,
      TargetDate: item.targetDate || "",
      Documents: item.documents?.length || 0,
      Remarks: item.remarks || "",
    }));
    exportToCSV("NAAC_Criteria_Records", rows);
  };
  const openViewRecord = (item) => {
    if (!canView || !canAccessRecord(item)) {
      alert("You cannot view this criteria record.");
      return;
    }
    setViewRecord(item);
  };
  if (permissionLoading || currentUserLoading || scopeLoading) {
    return (
      <div className="container-fluid naac-criteria-page">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading NAAC Criteria Manager...
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!canView) {
    return (
      <div className="container-fluid naac-criteria-page">
        <div className="content-wrapper">
          <div className="alert alert-danger">
            <strong>Access Denied.</strong> The selected role <b>{activeRole || "-"}</b>
            does not have View permission for <b>{pagePath || "this page"}</b>.
            {permissionError ? <div className="mt-2">{permissionError}</div> : null}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="container-fluid naac-criteria-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">IQAC & Accreditation</li>
          <li className="breadcrumb-item active">NAAC Criteria Manager</li>
        </ol>
      </div>
      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>NAAC Criteria Manager</u>
                </div>
              </div>
              <div className="card-body">
                {scopeError && (
                  <div className="alert alert-danger">{scopeError}</div>
                )}
                {isStudentRole && (
                  <div className="alert alert-info">
                    Student role is read-only on this administrative NAAC Criteria page.
                    Criteria management records are not exposed in Student mode.
                  </div>
                )}
                {isFacultyRole && (
                  <div className="alert alert-secondary">
                    Faculty mode is scoped to criteria where the logged-in faculty member is the assigned coordinator.
                  </div>
                )}
                {canManageCriteria && (canAdd || (editingId && canEdit)) && (
                <form onSubmit={saveRecord}>
                  <div className="row mb-3">
                    <div className="col-md-3">
                      <select
                        className="form-control defineDrop"
                        value={form.collegeId}
                        onChange={handleCollegeChange}
                        disabled={!isSuperAdmin}
                      >
                        <option value="">Select College</option>
                        {colleges.map((college) => (
                          <option key={college.id} value={college.id}>
                            {getCollegeName(college)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-3">
                      <select
                        className="form-control defineDrop"
                        value={form.criteriaNo}
                        onChange={handleCriteriaChange}
                      >
                        <option value="">Select Criteria</option>
                        {criteriaList.map((c) => (
                          <option key={c.no} value={c.no}>
                            Criteria {c.no} - {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-3">
                      <select
                        className="form-control defineDrop"
                        value={form.coordinatorId}
                        onChange={handleCoordinatorChange}
                        disabled={isFacultyRole}
                      >
                        <option value="">Select Coordinator</option>
                        {users.map((user) => (
                          <option key={user.id} value={user.uid || user.id}>
                            {getUserName(user)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-3">
                      <select
                        className="form-control defineDrop"
                        value={form.status}
                        onChange={(e) =>
                          setForm({ ...form, status: e.target.value })
                        }
                      >
                        <option>Pending</option>
                        <option>In Progress</option>
                        <option>Under Review</option>
                        <option disabled={!canApprove}>Verified</option>
                        <option disabled={!canApprove}>Completed</option>
                        <option>Delayed</option>
                        <option disabled={!canReject}>Rejected</option>
                      </select>
                    </div>
                  </div>
                  <div className="row mb-3">
                    <div className="col-md-3">
                      <input
                        type="number"
                        className="form-control"
                        placeholder="Progress %"
                        value={form.progress}
                        onChange={(e) =>
                          setForm({ ...form, progress: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-md-3">
                      <input
                        type="date"
                        className="form-control"
                        value={form.targetDate}
                        onChange={(e) =>
                          setForm({ ...form, targetDate: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-md-4">
                      <input
                        className="form-control"
                        placeholder="Remarks"
                        value={form.remarks}
                        onChange={(e) =>
                          setForm({ ...form, remarks: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-md-1">
                      <button
                        type="submit"
                        className="btn btn-success w-100"
                        disabled={loading}
                      >
                        {editingId ? "Update" : "Save"}
                      </button>
                    </div>
                    <div className="col-md-1">
                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        onClick={resetForm}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  {form.metrics.length > 0 && (
                    <div className="row mb-4">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Criteria Metrics</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Metric</th>
                                    <th>Status</th>
                                    <th>Score</th>
                                    <th>Remarks</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {form.metrics.map((metric, index) => (
                                    <tr key={index}>
                                      <td>{metric.metricTitle}</td>
                                      <td>
                                        <select
                                          className="form-control"
                                          value={metric.status}
                                          onChange={(e) =>
                                            updateMetric(
                                              index,
                                              "status",
                                              e.target.value
                                            )
                                          }
                                        >
                                          <option>Pending</option>
                                          <option>In Progress</option>
                                          <option disabled={!canApprove}>Verified</option>
                                          <option disabled={!canApprove}>Completed</option>
                                        </select>
                                      </td>
                                      <td>
                                        <input
                                          type="number"
                                          className="form-control"
                                          value={metric.score}
                                          onChange={(e) =>
                                            updateMetric(
                                              index,
                                              "score",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={metric.remarks}
                                          onChange={(e) =>
                                            updateMetric(
                                              index,
                                              "remarks",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="row mb-4">
                    <div className="col-md-12">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>Required Document Checklist</u>
                          </div>
                          {(editingId ? canEdit : canAdd) && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm defineButton"
                              onClick={addDocument}
                            >
                              Add Document
                            </button>
                          )}
                        </div>
                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>Document Title</th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form.documents.length === 0 ? (
                                  <tr>
                                    <td colSpan="4" className="text-center">
                                      No document added
                                    </td>
                                  </tr>
                                ) : (
                                  form.documents.map((docItem, index) => (
                                    <tr key={index}>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={docItem.documentTitle}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "documentTitle",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                      <td>
                                        <select
                                          className="form-control"
                                          value={docItem.status}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "status",
                                              e.target.value
                                            )
                                          }
                                        >
                                          <option>Pending</option>
                                          <option>Uploaded</option>
                                          <option disabled={!canApprove}>Verified</option>
                                          <option disabled={!canApprove}>Approved</option>
                                          <option disabled={!canReject}>Rejected</option>
                                        </select>
                                      </td>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={docItem.remarks}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "remarks",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                      <td>
                                        {(editingId ? canEdit : canAdd) && (
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() => removeDocument(index)}
                                          >
                                            Remove
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
                )}
                <div className="row mb-3">
                  <div className="col-md-3">
                    <select
                      className="form-control defineDrop"
                      value={filterCollegeId}
                      onChange={(e) => setFilterCollegeId(e.target.value)}
                      disabled={!isSuperAdmin}
                    >
                      <option value="">All Colleges</option>
                      {colleges.map((college) => (
                        <option key={college.id} value={college.id}>
                          {getCollegeName(college)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <select
                      className="form-control defineDrop"
                      value={filterCriteriaNo}
                      onChange={(e) => setFilterCriteriaNo(e.target.value)}
                    >
                      <option value="">All Criteria</option>
                      {criteriaList.map((c) => (
                        <option key={c.no} value={c.no}>
                          Criteria {c.no}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <select
                      className="form-control defineDrop"
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                    >
                      <option value="">All Status</option>
                      <option>Pending</option>
                      <option>In Progress</option>
                      <option>Under Review</option>
                      <option>Verified</option>
                      <option>Completed</option>
                      <option>Delayed</option>
                      <option>Rejected</option>
                    </select>
                  </div>
                  <div className="col-md-2">
                    <input
                      className="form-control"
                      placeholder="Search criteria"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>
                  <div className="col-md-1">
                    <button type="button" className="btn btn-secondary w-100" onClick={clearFilters}>
                      Clear
                    </button>
                  </div>
                  <div className="col-md-1">
                    <button
                      type="button"
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => fetchRecords(isSuperAdmin ? "" : scopedCollegeId)}
                    >
                      ↻
                    </button>
                  </div>
                  {canExport && (
                    <div className="col-md-1">
                      <button
                        type="button"
                        className="btn btn-success w-100"
                        onClick={exportRecords}
                      >
                        Export
                      </button>
                    </div>
                  )}
                </div>
                {loading ? (
                  <div className="alert alert-info">Loading NAAC criteria...</div>
                ) : (
                  <>
                    <div className="row mb-3">
                      <div className="col-md-3">
                        <div className="alert alert-info mb-0">
                          <b>Total Criteria:</b> {stats.total}
                          <br />
                          <small>NAAC mapped records</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-success mb-0">
                          <b>Completed:</b> {stats.completed}
                          <br />
                          <small>Verified/Completed criteria</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-warning mb-0">
                          <b>In Progress:</b> {stats.inProgress}
                          <br />
                          <small>Under preparation/review</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-danger mb-0">
                          <b>Pending:</b> {stats.pending}
                          <br />
                          <small>Criteria not started</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-3">
                        <div className="alert alert-primary mb-0">
                          <b>Average Progress:</b> {stats.avgProgress}%
                          <br />
                          <small>Across selected records</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-info mb-0">
                          <b>Total Documents:</b> {stats.totalDocuments}
                          <br />
                          <small>Criteria checklist documents</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-success mb-0">
                          <b>Verified Documents:</b> {stats.verifiedDocuments}
                          <br />
                          <small>Approved evidence files</small>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="alert alert-warning mb-0">
                          <b>System Status:</b> Active
                          <br />
                          <small>NAAC criteria tracking running</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Saved NAAC Criteria Records</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>Criteria</th>
                                    <th>Coordinator</th>
                                    <th>Progress</th>
                                    <th>Status</th>
                                    <th>Target Date</th>
                                    <th>Documents</th>
                                    <th>Action</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredRecords.length === 0 ? (
                                    <tr>
                                      <td colSpan="8" className="text-center">
                                        No criteria records found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRecords.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.collegeName}</td>
                                        <td>
                                          Criteria {item.criteriaNo}
                                          <br />
                                          <small>{item.criteriaName}</small>
                                        </td>
                                        <td>{item.coordinatorName || "-"}</td>
                                        <td>{item.progress || 0}%</td>
                                        <td>{item.status}</td>
                                        <td>{item.targetDate || "-"}</td>
                                        <td>{item.documents?.length || 0}</td>
                                        <td>
                                          <div className="d-flex flex-wrap gap-1 naac-action-buttons">
                                            <button
                                              type="button"
                                              className="btn btn-info btn-sm mr-1 mb-1"
                                              onClick={() => openViewRecord(item)}
                                            >
                                              View
                                            </button>
                                            {canManageCriteria && canEdit && (
                                              <button
                                                type="button"
                                                className="btn btn-primary btn-sm mr-1 mb-1"
                                                onClick={() => editRecord(item)}
                                              >
                                                Edit
                                              </button>
                                            )}
                                            {canManageCriteria && canDelete && (
                                              <button
                                                type="button"
                                                className="btn btn-danger btn-sm mb-1"
                                                onClick={() => deleteRecord(item)}
                                              >
                                                Delete
                                              </button>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    ))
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
      {viewRecord && (
        <div
          className="modal d-block"
          tabIndex="-1"
          role="dialog"
          style={{ background: "rgba(0,0,0,0.45)" }}
        >
          <div
            className="modal-dialog modal-xl"
            role="document"
            style={{
              width: "calc(100% - 20px)",
              maxWidth: "1100px",
              height: "calc(100dvh - 20px)",
              margin: "10px auto",
            }}
          >
            <div
              className="modal-content"
              style={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}
            >
              <div className="modal-header">
                <h5 className="modal-title">
                  Criteria {viewRecord.criteriaNo} - {viewRecord.criteriaName}
                </h5>
                <button
                  type="button"
                  className="close"
                  aria-label="Close"
                  onClick={() => setViewRecord(null)}
                  style={{ fontSize: "1.75rem", lineHeight: 1 }}
                >
                  <span aria-hidden="true">&times;</span>
                </button>
              </div>
              <div
                className="modal-body"
                style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch" }}
              >
                <div className="row mb-3">
                  <div className="col-md-4 mb-2"><b>College:</b> {viewRecord.collegeName || "-"}</div>
                  <div className="col-md-4 mb-2"><b>Coordinator:</b> {viewRecord.coordinatorName || "-"}</div>
                  <div className="col-md-4 mb-2"><b>Status:</b> {viewRecord.status || "-"}</div>
                  <div className="col-md-4 mb-2"><b>Progress:</b> {viewRecord.progress || 0}%</div>
                  <div className="col-md-4 mb-2"><b>Target Date:</b> {viewRecord.targetDate || "-"}</div>
                  <div className="col-md-4 mb-2"><b>Remarks:</b> {viewRecord.remarks || "-"}</div>
                </div>
                <h6>Metrics</h6>
                <div className="table-responsive mb-4">
                  <table className="table table-bordered table-sm">
                    <thead>
                      <tr><th>Metric</th><th>Status</th><th>Score</th><th>Remarks</th></tr>
                    </thead>
                    <tbody>
                      {(viewRecord.metrics || []).length ? (
                        viewRecord.metrics.map((item, index) => (
                          <tr key={index}>
                            <td>{item.metricTitle || "-"}</td>
                            <td>{item.status || "-"}</td>
                            <td>{item.score || "-"}</td>
                            <td>{item.remarks || "-"}</td>
                          </tr>
                        ))
                      ) : (
                        <tr><td colSpan="4" className="text-center">No metrics</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <h6>Required Documents</h6>
                <div className="table-responsive">
                  <table className="table table-bordered table-sm">
                    <thead>
                      <tr><th>Document</th><th>Status</th><th>Remarks</th></tr>
                    </thead>
                    <tbody>
                      {(viewRecord.documents || []).length ? (
                        viewRecord.documents.map((item, index) => (
                          <tr key={index}>
                            <td>{item.documentTitle || "-"}</td>
                            <td>{item.status || "-"}</td>
                            <td>{item.remarks || "-"}</td>
                          </tr>
                        ))
                      ) : (
                        <tr><td colSpan="3" className="text-center">No documents</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="modal-footer flex-wrap" style={{ flex: "0 0 auto", paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
                {canManageCriteria && canEdit && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const item = viewRecord;
                      setViewRecord(null);
                      editRecord(item);
                    }}
                  >
                    Edit
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => setViewRecord(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .naac-criteria-page .table-responsive {
          -webkit-overflow-scrolling: touch;
        }
        .naac-criteria-page .naac-action-buttons {
          min-width: max-content;
        }
        @media (max-width: 767px) {
          .naac-criteria-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .naac-criteria-page .btn,
          .naac-criteria-page .form-control {
            min-width: 0;
          }
          .naac-criteria-page .btn {
            white-space: normal;
          }
          .naac-criteria-page .modal-dialog {
            width: calc(100% - 12px) !important;
            height: calc(100dvh - 12px) !important;
            margin: 6px auto !important;
          }
          .naac-criteria-page .modal-footer {
            gap: 8px;
          }
          .naac-criteria-page .modal-footer .btn {
            flex: 1 1 auto;
          }
        }
      `}</style>
    </div>
  );
};
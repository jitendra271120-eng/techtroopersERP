import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  getDocs,
  getDoc,
  query,
  where,
  deleteDoc,
  doc,
  updateDoc,
} from "firebase/firestore";
import html2pdf from "html2pdf.js";
import htmlDocx from "html-docx-js/dist/html-docx";
import mammoth from "mammoth";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
const STATUS_OPTIONS = [
  "Draft",
  "Submitted",
  "Under Review",
  "Approved",
  "Rejected",
  "Archived",
];
const PRINT_CSS = `
  @page {
    size: A4 portrait;
    margin: 15mm;
  }
  * {
    box-sizing: border-box;
  }
  html,
  body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #000000 !important;
    font-family: "Times New Roman", Times, serif;
    font-size: 11.5pt;
    line-height: 1.22;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body {
    width: auto !important;
    min-width: 0 !important;
  }
  .print-sheet {
    width: 100% !important;
    max-width: 180mm !important;
    margin: 0 auto !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #000000 !important;
  }
  .print-sheet,
  .print-sheet * {
    box-sizing: border-box !important;
  }
  .print-sheet > * {
    max-width: 100% !important;
  }
  .print-sheet table {
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    table-layout: auto !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
  }
  .print-sheet td,
  .print-sheet th {
    max-width: 100% !important;
    word-break: normal !important;
    overflow-wrap: anywhere !important;
    white-space: normal !important;
  }
  .print-sheet img,
  .print-sheet svg,
  .print-sheet canvas {
    max-width: 100% !important;
    height: auto !important;
  }
  .print-sheet p {
    max-width: 100% !important;
    margin-top: 0;
  }
  .print-sheet .page-break,
  .print-sheet [data-page-break="true"] {
    page-break-before: always !important;
    break-before: page !important;
  }
  .print-sheet tr,
  .print-sheet img {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  thead {
    display: table-header-group;
  }
  tfoot {
    display: table-footer-group;
  }
`;
const normalizeRole = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
const AdminExamView = () => {
  /* ========================= PAGE PERMISSIONS ========================= */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canEdit,
    canDelete,
    canImport,
    canDownload,
    canApprove,
    canReject,
    canPrint,
  } = usePagePermissions();
  const isSuperAdmin = normalizeRole(activeRole) === "superadmin";
  const isFaculty = normalizeRole(activeRole) === "faculty";
  /* ========================= LOGGED-IN ERP USER / SCOPE ========================= */
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.collegeCode ||
    (typeof currentERPUser?.college === "string" ? currentERPUser.college : "") ||
    currentERPUser?.collegeName ||
    "";
  const currentFacultyCode =
    currentERPUser?.facultyCode ||
    currentERPUser?.employeeCode ||
    currentERPUser?.code ||
    "";
  const [colleges, setColleges] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [allBranches, setAllBranches] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [schemeValues, setSchemeValues] = useState([]);
  const [examSchedules, setExamSchedules] = useState([]);
  const [examPapers, setExamPapers] = useState([]);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingPaperId, setEditingPaperId] = useState(null);
  const [editingContent, setEditingContent] = useState("");
  const editorRef = useRef(null);
  const importFileRef = useRef(null);
  const [previewPaper, setPreviewPaper] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState({ type: "", text: "" });
  const [form, setForm] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: "",
    examScheduleId: "",
  });
  const showMessage = (type, text) => {
    setMessage({ type, text });
    window.clearTimeout(window.__examPaperViewTimer);
    window.__examPaperViewTimer = window.setTimeout(() => {
      setMessage({ type: "", text: "" });
    }, 5000);
  };
  /* ========================= CURRENT ERP USER ========================= */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setCurrentUserLoading(true);
      setScopeError("");
      if (!firebaseUser) {
        setCurrentERPUser(null);
        setCurrentUserLoading(false);
        return;
      }
      try {
        let userData = null;
        const direct = await getDoc(doc(db, "users", firebaseUser.uid));
        if (direct.exists()) {
          userData = {
            id: direct.id,
            firebaseUid: firebaseUser.uid,
            ...direct.data(),
          };
        }
        if (!userData && firebaseUser.email) {
          const userQ = query(
            collection(db, "users"),
            where("email", "==", firebaseUser.email)
          );
          const userSnap = await getDocs(userQ);
          if (!userSnap.empty) {
            userData = {
              id: userSnap.docs[0].id,
              firebaseUid: firebaseUser.uid,
              ...userSnap.docs[0].data(),
            };
          }
        }
        setCurrentERPUser(userData);
      } catch (error) {
        console.error("Current ERP user error:", error);
        setCurrentERPUser(null);
        setScopeError("Unable to determine the logged-in ERP user.");
      } finally {
        setCurrentUserLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);
  const resolveOwnCollege = async () => {
    if (!currentUserCollegeKey) return null;
    try {
      const direct = await getDoc(
        doc(db, "colleges", String(currentUserCollegeKey))
      );
      if (direct.exists()) {
        return { id: direct.id, ...direct.data() };
      }
    } catch (error) {
      console.warn("Direct college lookup:", error);
    }
    const fields = ["collegeId", "collegeCode", "code", "name", "collegeName"];
    for (const field of fields) {
      try {
        const collegeQ = query(
          collection(db, "colleges"),
          where(field, "==", currentUserCollegeKey)
        );
        const snap = await getDocs(collegeQ);
        if (!snap.empty) {
          return { id: snap.docs[0].id, ...snap.docs[0].data() };
        }
      } catch (error) {
        console.warn(`College lookup ${field}:`, error);
      }
    }
    return null;
  };
  const canAccessCollege = (collegeId) => {
    if (isSuperAdmin) return true;
    return Boolean(scopedCollegeId) && String(collegeId || "") === String(scopedCollegeId);
  };
  const scheduleBelongsToCurrentFaculty = (schedule) => {
    if (!isFaculty) return true;
    if (!schedule || !currentERPUser) return false;
    const facultyId = String(schedule.facultyId || "");
    const userIds = [currentERPUser.id, currentERPUser.firebaseUid]
      .filter(Boolean)
      .map(String);
    if (facultyId && userIds.includes(facultyId)) return true;
    if (currentFacultyCode && schedule.facultyCode) {
      return (
        String(schedule.facultyCode).trim().toLowerCase() ===
        String(currentFacultyCode).trim().toLowerCase()
      );
    }
    return false;
  };
  const loadInitialData = async () => {
    try {
      setScopeError("");
      setColleges([]);
      setAllDepartments([]);
      setAllBranches([]);
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setSchemeValues([]);
      setExamSchedules([]);
      clearPaperArea();
      if (isSuperAdmin) {
        const [collegeSnap, deptSnap, branchSnap] = await Promise.all([
          getDocs(collection(db, "colleges")),
          getDocs(collection(db, "departments")),
          getDocs(collection(db, "branches")),
        ]);
        setColleges(collegeSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setAllDepartments(deptSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setAllBranches(branchSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setScopedCollegeId("");
        setForm({
          collegeId: "",
          departmentId: "",
          branchId: "",
          session: "",
          schemeValue: "",
          examScheduleId: "",
        });
        return;
      }
      const ownCollege = await resolveOwnCollege();
      if (!ownCollege) {
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to this ERP user. Please update the user's college mapping."
        );
        return;
      }
      const deptSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );
      const departmentList = deptSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      const branchGroups = await Promise.all(
        departmentList.map(async (department) => {
          const branchSnap = await getDocs(
            query(
              collection(db, "branches"),
              where("departmentId", "==", department.id)
            )
          );
          return branchSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter(
              (branch) =>
                !branch.collegeId ||
                String(branch.collegeId) === String(ownCollege.id)
            );
        })
      );
      const branchList = branchGroups.flat();
      setColleges([ownCollege]);
      setAllDepartments(departmentList);
      setAllBranches(branchList);
      setDepartments(departmentList);
      setBranches([]);
      setScopedCollegeId(ownCollege.id);
      setForm({
        collegeId: ownCollege.id,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        examScheduleId: "",
      });
    } catch (error) {
      console.error("Initial data load error:", error);
      setScopeError("Could not load academic master data for this account.");
      showMessage("danger", "Could not load academic master data.");
    }
  };
  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;
    if (!canView) {
      setExamSchedules([]);
      setExamPapers([]);
      return;
    }
    if (!isSuperAdmin && !currentUserCollegeKey) {
      setScopeError("No college is assigned to your ERP user account.");
      setExamSchedules([]);
      setExamPapers([]);
      return;
    }
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    currentUserLoading,
    activeRole,
    canView,
    isSuperAdmin,
    currentUserCollegeKey,
  ]);
  useEffect(() => {
    setEditModalOpen(false);
    setPreviewPaper(null);
    setEditingPaperId(null);
    setEditingContent("");
  }, [activeRole]);
  const clearPaperArea = () => {
    setSelectedSchedule(null);
    setExamPapers([]);
    setSearchTerm("");
    setStatusFilter("");
    setPreviewPaper(null);
  };
  const handleChange = async (e) => {
    const { name, value } = e.target;
    if (name === "collegeId") {
      if (!isSuperAdmin) return;
      setForm({
        collegeId: value,
        departmentId: "",
        branchId: "",
        session: "",
        schemeValue: "",
        examScheduleId: "",
      });
      setDepartments(allDepartments.filter((d) => d.collegeId === value));
      setBranches([]);
      setSessions([]);
      setSchemeValues([]);
      setExamSchedules([]);
      clearPaperArea();
      return;
    }
    if (!canAccessCollege(form.collegeId)) {
      showMessage("danger", "You cannot access another college's exam papers.");
      return;
    }
    if (name === "departmentId") {
      const dept = allDepartments.find((d) => d.id === value);
      setForm((prev) => ({
        ...prev,
        departmentId: value,
        branchId: "",
        session: "",
        schemeValue: "",
        examScheduleId: "",
      }));
      setBranches(
        allBranches.filter(
          (b) =>
            b.departmentId === value &&
            (isSuperAdmin || !b.collegeId || b.collegeId === form.collegeId)
        )
      );
      setSchemeValues(dept?.schemeValues || []);
      setSessions([]);
      setExamSchedules([]);
      clearPaperArea();
      return;
    }
    if (name === "branchId") {
      setForm((prev) => ({
        ...prev,
        branchId: value,
        session: "",
        schemeValue: "",
        examScheduleId: "",
      }));
      setSessions([]);
      setExamSchedules([]);
      clearPaperArea();
      if (!value) return;
      try {
        const q = query(collection(db, "sessions"), where("branchId", "==", value));
        const snap = await getDocs(q);
        setSessions(
          [...new Set(snap.docs.map((d) => d.data().session).filter(Boolean))]
        );
      } catch (error) {
        console.error("Session load error:", error);
        showMessage("danger", "Could not load sessions.");
      }
      return;
    }
    if (name === "session") {
      setForm((prev) => ({
        ...prev,
        session: value,
        schemeValue: "",
        examScheduleId: "",
      }));
      setExamSchedules([]);
      clearPaperArea();
      return;
    }
    if (name === "schemeValue") {
      setForm((prev) => ({
        ...prev,
        schemeValue: value,
        examScheduleId: "",
      }));
      setExamSchedules([]);
      clearPaperArea();
      return;
    }
    if (name === "examScheduleId") {
      setForm((prev) => ({ ...prev, examScheduleId: value }));
      if (value) {
        loadExamPapers(value);
      } else {
        clearPaperArea();
      }
    }
  };
  useEffect(() => {
    if (form.branchId && form.session && form.schemeValue) {
      loadExamSchedules();
    } else {
      setExamSchedules([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.collegeId,
    form.departmentId,
    form.branchId,
    form.session,
    form.schemeValue,
    activeRole,
    canView,
    scopedCollegeId,
    currentERPUser?.id,
    currentFacultyCode,
  ]);
  const loadExamSchedules = async () => {
    try {
      if (!canView || !canAccessCollege(form.collegeId)) {
        setExamSchedules([]);
        return;
      }
      const q = query(
        collection(db, "exam_schedules"),
        where("branchId", "==", form.branchId),
        where("session", "==", form.session),
        where("schemeValue", "==", form.schemeValue)
      );
      const snap = await getDocs(q);
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((schedule) => {
          const sameCollege =
            !schedule.collegeId ||
            String(schedule.collegeId) === String(form.collegeId);
          const sameDepartment =
            !schedule.departmentId ||
            String(schedule.departmentId) === String(form.departmentId);
          const facultyAllowed = scheduleBelongsToCurrentFaculty(schedule);
          return sameCollege && sameDepartment && facultyAllowed;
        });
      setExamSchedules(rows);
    } catch (error) {
      console.error("Exam schedule load error:", error);
      showMessage("danger", "Could not load exam schedules.");
    }
  };
  const loadExamPapers = async (examScheduleId) => {
    try {
      if (!canView || !examScheduleId || !canAccessCollege(form.collegeId)) {
        clearPaperArea();
        return;
      }
      const scheduleRef = doc(db, "exam_schedules", examScheduleId);
      const scheduleSnap = await getDoc(scheduleRef);
      if (!scheduleSnap.exists()) {
        setSelectedSchedule(null);
        setExamPapers([]);
        showMessage("warning", "Selected exam schedule no longer exists.");
        return;
      }
      const schedule = {
        id: scheduleSnap.id,
        ...scheduleSnap.data(),
      };
      const sameCollege =
        !schedule.collegeId ||
        String(schedule.collegeId) === String(form.collegeId);
      const sameDepartment =
        !schedule.departmentId ||
        String(schedule.departmentId) === String(form.departmentId);
      if (
        !sameCollege ||
        !sameDepartment ||
        !scheduleBelongsToCurrentFaculty(schedule)
      ) {
        setSelectedSchedule(null);
        setExamPapers([]);
        showMessage("danger", "You cannot access this exam schedule.");
        return;
      }
      setSelectedSchedule(schedule);
      const q = query(
        collection(db, "exam_papers"),
        where("examScheduleId", "==", examScheduleId)
      );
      const snap = await getDocs(q);
      const papers = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((paper) => {
          const paperCollegeOk =
            !paper.collegeId ||
            String(paper.collegeId) === String(form.collegeId);
          if (!paperCollegeOk) return false;
          if (!isFaculty) return true;
          const facultyId = String(paper.facultyId || "");
          const userIds = [currentERPUser?.id, currentERPUser?.firebaseUid]
            .filter(Boolean)
            .map(String);
          if (!facultyId) return true;
          return userIds.includes(facultyId);
        });
      setExamPapers(papers);
    } catch (error) {
      console.error("Exam paper load error:", error);
      showMessage("danger", "Could not load exam papers.");
    }
  };
  const canonicalStatus = (value) => {
    const match = STATUS_OPTIONS.find(
      (item) =>
        item.toLowerCase() === String(value || "Draft").trim().toLowerCase()
    );
    return match || "Draft";
  };
  const canChangeStatusTo = (status) => {
    if (status === "Approved") return canApprove;
    if (status === "Rejected") return canReject;
    return canEdit;
  };
  const paperBelongsToCurrentScope = (paper) => {
    if (!paper) return false;
    const paperCollege = paper.collegeId || selectedSchedule?.collegeId || form.collegeId;
    if (!canAccessCollege(paperCollege)) return false;
    if (!isFaculty) return true;
    const facultyId = String(paper.facultyId || selectedSchedule?.facultyId || "");
    const userIds = [currentERPUser?.id, currentERPUser?.firebaseUid]
      .filter(Boolean)
      .map(String);
    if (facultyId && userIds.includes(facultyId)) return true;
    const facultyCode = paper.facultyCode || selectedSchedule?.facultyCode || "";
    return Boolean(
      currentFacultyCode &&
        facultyCode &&
        String(facultyCode).trim().toLowerCase() ===
          String(currentFacultyCode).trim().toLowerCase()
    );
  };
  const handleStatusChange = async (id, newStatus) => {
    const paper = examPapers.find((item) => item.id === id);
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot update this paper.");
      return;
    }
    if (!canChangeStatusTo(newStatus)) {
      showMessage(
        "warning",
        newStatus === "Approved"
          ? "You do not have Approve permission."
          : newStatus === "Rejected"
          ? "You do not have Reject permission."
          : "You do not have Edit permission to change this status."
      );
      return;
    }
    try {
      await updateDoc(doc(db, "exam_papers", id), {
        status: newStatus,
      });
      await loadExamPapers(form.examScheduleId);
      showMessage("success", "Paper status updated.");
    } catch (error) {
      console.error("Status update error:", error);
      showMessage("danger", "Could not update paper status.");
    }
  };
  const handleEdit = (paper) => {
    if (!canEdit) {
      showMessage("warning", "You do not have Edit permission.");
      return;
    }
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot edit this paper.");
      return;
    }
    setEditingPaperId(paper.id);
    setEditingContent(paper.paperContent || "");
    setEditModalOpen(true);
  };
  const handleSaveEdit = async () => {
    if (!canEdit) {
      showMessage("warning", "You do not have Edit permission.");
      return;
    }
    const paper = examPapers.find((item) => item.id === editingPaperId);
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot update this paper.");
      return;
    }
    try {
      if (!editingPaperId || !editorRef.current) return;
      const html = editorRef.current.innerHTML;
      await updateDoc(doc(db, "exam_papers", editingPaperId), {
        paperContent: html,
      });
      setEditingContent(html);
      setEditModalOpen(false);
      await loadExamPapers(form.examScheduleId);
      showMessage("success", "Exam paper updated successfully.");
    } catch (error) {
      console.error("Edit save error:", error);
      showMessage("danger", "Could not save the exam paper.");
    }
  };
  const handleDelete = async (id) => {
    if (!canDelete) {
      showMessage("warning", "You do not have Delete permission.");
      return;
    }
    const paper = examPapers.find((item) => item.id === id);
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot delete this paper.");
      return;
    }
    if (!window.confirm("Are you sure you want to delete this exam paper?")) {
      return;
    }
    try {
      await deleteDoc(doc(db, "exam_papers", id));
      await loadExamPapers(form.examScheduleId);
      showMessage("success", "Exam paper deleted successfully.");
    } catch (error) {
      console.error("Delete error:", error);
      showMessage("danger", "Could not delete the exam paper.");
    }
  };
  const stripHtml = (html = "") => {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div.textContent || div.innerText || "";
  };
  const filteredPapers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return examPapers.filter((paper) => {
      const currentStatus = canonicalStatus(paper.status);
      if (statusFilter && currentStatus !== statusFilter) {
        return false;
      }
      if (!term) return true;
      const subjectText = (selectedSchedule?.subjects || [])
        .map(
          (sub) =>
            `${sub.subjectName || ""} ${sub.subjectCode || ""} ${sub.date || ""} ${
              sub.time || ""
            }`
        )
        .join(" ");
      const haystack = [
        currentStatus,
        selectedSchedule?.facultyName,
        selectedSchedule?.facultyCode,
        selectedSchedule?.examName,
        selectedSchedule?.examCategory,
        selectedSchedule?.branchName,
        selectedSchedule?.departmentName,
        subjectText,
        stripHtml(paper.paperContent || ""),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [examPapers, searchTerm, statusFilter, selectedSchedule]);
  const getDocumentName = (paper, extension) => {
    const matchingSubject = (selectedSchedule?.subjects || []).find(
      (sub) => sub.subjectId === paper?.subjectId
    );
    const fallbackSubject = selectedSchedule?.subjects?.[0];
    const subjectCode =
      matchingSubject?.subjectCode || fallbackSubject?.subjectCode || "Paper";
    const examName = selectedSchedule?.examName || "Exam";
    const safe = `${examName}_${subjectCode}`
      .replace(/[^\w\\-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");
    return `${safe || "Exam_Paper"}.${extension}`;
  };
  const getPrintableContent = (content = "") => {
    const raw = String(content || "").trim();
    if (!raw) return "";
    try {
      const parsed = new DOMParser().parseFromString(raw, "text/html");
      const bodyHtml = parsed.body?.innerHTML?.trim() || "";
      const embeddedStyles = Array.from(parsed.querySelectorAll("style"))
        .map((style) => style.outerHTML)
        .join("\n");
      return `${embeddedStyles}${bodyHtml || raw}`;
    } catch (error) {
      console.warn("Could not normalize paper HTML:", error);
      return raw;
    }
  };
  const waitForDocumentAssets = async (root) => {
    try {
      const targetDocument =
        root?.ownerDocument ||
        (root?.nodeType === 9 ? root : null) ||
        document;
      if (targetDocument.fonts?.ready) {
        try {
          await targetDocument.fonts.ready;
        } catch (_) {
          // Ignore unsupported font readiness errors.
        }
      }
      const images = Array.from(
        root?.querySelectorAll?.("img") ||
          targetDocument.querySelectorAll("img") ||
          []
      );
      await Promise.all(
        images.map(
          (img) =>
            new Promise((resolve) => {
              if (img.complete) {
                resolve();
                return;
              }
              const finish = () => resolve();
              img.addEventListener("load", finish, { once: true });
              img.addEventListener("error", finish, { once: true });
              window.setTimeout(finish, 3000);
            })
        )
      );
    } catch (error) {
      console.warn("Asset wait warning:", error);
    }
  };
  const buildFullHtmlDocument = (content, title = "Exam Paper") => {
    const printableContent = getPrintableContent(content);
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>${title}</title>
          <style>${PRINT_CSS}</style>
        </head>
        <body>
          <main class="print-sheet">
            ${printableContent}
          </main>
        </body>
      </html>
    `;
  };
  const handlePrint = (content, paper = null) => {
    if (!canPrint) {
      showMessage("warning", "You do not have Print permission.");
      return;
    }
    if (paper && !paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot print this paper.");
      return;
    }
    const printableContent = getPrintableContent(content);
    if (!printableContent || !stripHtml(printableContent).trim()) {
      showMessage("warning", "This exam paper has no printable content.");
      return;
    }
    // Do not use noopener/noreferrer here. Some browsers return an unusable
    // WindowProxy and the print document can appear blank.
    const printWindow = window.open(
      "",
      "_blank",
      "width=1100,height=900,scrollbars=yes,resizable=yes"
    );
    if (!printWindow) {
      showMessage("warning", "Please allow pop-ups to print the paper.");
      return;
    }
    const title = getDocumentName(paper || {}, "pdf").replace(".pdf", "");
    const html = buildFullHtmlDocument(printableContent, title);
    try {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
    } catch (error) {
      console.error("Print window write error:", error);
      showMessage("danger", "Could not prepare the print page.");
      try {
        printWindow.close();
      } catch (_) {}
      return;
    }
    let printed = false;
    const runPrint = async () => {
      if (printed) return;
      printed = true;
      try {
        await waitForDocumentAssets(printWindow.document);
        // Give the browser one more layout cycle before opening print preview.
        printWindow.setTimeout(() => {
          try {
            printWindow.focus();
            printWindow.print();
          } catch (error) {
            console.error("Print error:", error);
            showMessage("danger", "Could not open the browser print dialog.");
          }
        }, 450);
      } catch (error) {
        console.error("Print preparation error:", error);
      }
    };
    // onload can fire before the handler is attached after document.close(),
    // so handle both cases.
    if (printWindow.document.readyState === "complete") {
      runPrint();
    } else {
      printWindow.addEventListener("load", runPrint, { once: true });
      printWindow.setTimeout(runPrint, 1200);
    }
  };
  const downloadWord = async (paper) => {
    if (!canDownload) {
      showMessage("warning", "You do not have Download permission.");
      return;
    }
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot download this paper.");
      return;
    }
    try {
      setBusyAction(`word-${paper.id}`);
      const fullHtml = buildFullHtmlDocument(
        paper.paperContent || "",
        getDocumentName(paper, "docx")
      );
      const blob = htmlDocx.asBlob(fullHtml, {
        orientation: "portrait",
        margins: {
          top: 680,
          right: 680,
          bottom: 794,
          left: 680,
        },
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = getDocumentName(paper, "docx");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showMessage("success", "Word file downloaded.");
    } catch (error) {
      console.error("Word export error:", error);
      showMessage(
        "danger",
        "Could not create Word file. Check that html-docx-js is installed."
      );
    } finally {
      setBusyAction("");
    }
  };
  const downloadPdf = async (paper) => {
    if (!canDownload) {
      showMessage("warning", "You do not have Download permission.");
      return;
    }
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot download this paper.");
      return;
    }
    let holder = null;
    try {
      const printableContent = getPrintableContent(paper?.paperContent || "");
      if (!printableContent || !stripHtml(printableContent).trim()) {
        showMessage("warning", "This exam paper has no content to export.");
        return;
      }
      setBusyAction(`pdf-${paper.id}`);
      /*
       * IMPORTANT:
       * html2canvas/html2pdf can create a completely blank PDF when the source
       * node is positioned extremely far off-screen (for example left:-100000px).
       * Keep the temporary node in the real document flow, below the current
       * page, so the browser fully lays it out while the user does not see it.
       */
      holder = document.createElement("div");
      holder.setAttribute("data-exam-pdf-source", "true");
      holder.style.position = "absolute";
      holder.style.left = "0";
      holder.style.top = `${Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      ) + 40}px`;
      holder.style.width = "180mm";
      holder.style.minHeight = "1px";
      holder.style.padding = "0";
      holder.style.margin = "0";
      holder.style.background = "#ffffff";
      holder.style.color = "#000000";
      holder.style.fontFamily = '"Times New Roman", Times, serif';
      holder.style.fontSize = "11.5pt";
      holder.style.lineHeight = "1.22";
      holder.style.zIndex = "1";
      holder.style.pointerEvents = "none";
      holder.innerHTML = `
        <style>
          * {
            box-sizing: border-box !important;
          }
          .pdf-paper {
            display: block !important;
            width: 180mm !important;
            max-width: 180mm !important;
            min-height: 1px !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            font-family: "Times New Roman", Times, serif !important;
            font-size: 11.5pt !important;
            line-height: 1.22 !important;
          }
          .pdf-paper,
          .pdf-paper * {
            box-sizing: border-box !important;
          }
          .pdf-paper > * {
            max-width: 100% !important;
          }
          .pdf-paper table {
            width: 100% !important;
            max-width: 100% !important;
            border-collapse: collapse !important;
            table-layout: auto !important;
            margin-left: 0 !important;
            margin-right: 0 !important;
          }
          .pdf-paper td,
          .pdf-paper th {
            max-width: 100% !important;
            overflow-wrap: anywhere !important;
            white-space: normal !important;
          }
          .pdf-paper img,
          .pdf-paper svg,
          .pdf-paper canvas {
            max-width: 100% !important;
            height: auto !important;
          }
          .pdf-paper .page-break,
          .pdf-paper [data-page-break="true"] {
            page-break-before: always !important;
            break-before: page !important;
          }
          .pdf-paper tr,
          .pdf-paper img {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        </style>
        <div class="pdf-paper">
          ${printableContent}
        </div>
      `;
      document.body.appendChild(holder);
      const pdfPaper = holder.querySelector(".pdf-paper");
      if (!pdfPaper) {
        throw new Error("PDF paper source could not be created.");
      }
      await waitForDocumentAssets(pdfPaper);
      // Force layout before html2canvas clones the source node.
      // eslint-disable-next-line no-unused-expressions
      pdfPaper.offsetHeight;
      await new Promise((resolve) =>
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(resolve)
        )
      );
      const canvasWidth = Math.max(pdfPaper.scrollWidth, pdfPaper.offsetWidth, 680);
      const canvasHeight = Math.max(pdfPaper.scrollHeight, pdfPaper.offsetHeight, 900);
      await html2pdf()
        .set({
          margin: [15, 15, 15, 15],
          filename: getDocumentName(paper, "pdf"),
          image: {
            type: "jpeg",
            quality: 0.98,
          },
          html2canvas: {
            scale: 2,
            useCORS: true,
            allowTaint: true,
            logging: false,
            backgroundColor: "#ffffff",
            scrollX: 0,
            scrollY: 0,
            windowWidth: canvasWidth,
            windowHeight: canvasHeight,
          },
          jsPDF: {
            unit: "mm",
            format: "a4",
            orientation: "portrait",
            compress: true,
          },
          pagebreak: {
            mode: ["css", "legacy"],
            before: [".page-break", '[data-page-break="true"]'],
            avoid: ["tr", "img"],
          },
        })
        .from(pdfPaper)
        .save();
      showMessage("success", "PDF downloaded successfully in A4 format.");
    } catch (error) {
      console.error("PDF export error:", error);
      showMessage(
        "danger",
        `Could not create PDF: ${error?.message || "Unknown error"}`
      );
    } finally {
      if (holder?.parentNode) {
        holder.parentNode.removeChild(holder);
      }
      setBusyAction("");
    }
  };
  const escapeHtml = (value = "") =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  const handleImportDocument = async (event) => {
    if (!canImport || !canEdit) {
      showMessage(
        "warning",
        !canImport
          ? "You do not have Import permission."
          : "You do not have Edit permission."
      );
      event.target.value = "";
      return;
    }
    const paper = examPapers.find((item) => item.id === editingPaperId);
    if (!paperBelongsToCurrentScope(paper)) {
      showMessage("danger", "You cannot import content into this paper.");
      event.target.value = "";
      return;
    }
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setBusyAction("import");
      const extension = file.name.split(".").pop()?.toLowerCase();
      let html = "";
      if (extension === "docx") {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        html = result.value;
      } else if (extension === "html" || extension === "htm") {
        html = await file.text();
      } else if (extension === "txt") {
        const plainText = await file.text();
        html = `<div>${escapeHtml(plainText).replace(/\r?\n/g, "<br />")}</div>`;
      } else {
        showMessage("warning", "Import supports DOCX, HTML and TXT files.");
        return;
      }
      setEditingContent(html);
      if (editorRef.current) {
        editorRef.current.innerHTML = html;
      }
      showMessage("success", `${file.name} imported into the editor.`);
    } catch (error) {
      console.error("Document import error:", error);
      showMessage("danger", "Could not import the selected document.");
    } finally {
      setBusyAction("");
    }
  };
  const execCommand = (command, value = null) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  };
  const getPaperSubjects = (paper) => {
    const scheduleSubjects = selectedSchedule?.subjects || [];
    if (paper?.subjectId) {
      const match = scheduleSubjects.find(
        (sub) => sub.subjectId === paper.subjectId
      );
      if (match) return [match];
    }
    return scheduleSubjects;
  };
  if (permissionLoading || currentUserLoading) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">View All Exam Papers</li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-body text-center p-4">
                  <div className="spinner-border text-primary" role="status" />
                  <div className="mt-2">Loading permissions and login scope...</div>
                </div>
              </div>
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
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">View All Exam Papers</li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-body">
                  <div className="alert alert-danger">
                    You do not have View permission for this page.
                  </div>
                  <small className="d-block">
                    Active Role: <strong>{activeRole || "-"}</strong>
                  </small>
                  <small className="d-block">
                    Page: <strong>{pagePath || "-"}</strong>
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
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="container-fluid">
        <style>{`
          .exam-paper-tools {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            align-items: center;
          }
          .exam-paper-search {
            min-width: 260px;
          }
          .paper-action-cell {
            min-width: 350px;
          }
          .paper-status-select {
            min-width: 130px;
          }
          .paper-preview-backdrop {
            background: rgba(0, 0, 0, 0.55);
          }
          .paper-preview-modal {
            max-width: 1180px;
          }
          .paper-preview-stage {
            background: #e9edf3;
            padding: 24px;
            overflow: auto;
            max-height: calc(100vh - 150px);
          }
          .a4-preview-sheet {
            width: 210mm;
            min-height: 297mm;
            margin: 0 auto;
            padding: 15mm;
            background: #ffffff;
            color: #000000;
            box-shadow: 0 5px 22px rgba(0,0,0,.16);
            font-family: "Times New Roman", Times, serif;
            font-size: 12pt;
            line-height: 1.22;
            box-sizing: border-box;
          }
          .a4-preview-sheet table {
            width: 100% !important;
            max-width: 100% !important;
            border-collapse: collapse;
          }
          .a4-preview-sheet td,
          .a4-preview-sheet th {
            max-width: 100%;
            overflow-wrap: anywhere;
          }
          .a4-preview-sheet img {
            max-width: 100% !important;
            height: auto !important;
          }
          .editor-toolbar {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            padding: 10px;
            border: 1px solid #dee2e6;
            border-bottom: 0;
            background: #f8f9fa;
          }
          .exam-paper-editor {
            min-height: 480px;
            overflow: auto;
            border-radius: 0;
            background: #fff;
            font-family: "Times New Roman", Times, serif;
            font-size: 15px;
            line-height: 1.35;
          }
          .exam-paper-editor:focus {
            box-shadow: none;
            border-color: #80bdff;
            outline: 0;
          }
          .paper-count {
            font-size: 12px;
            color: #6c757d;
          }
          .exam-paper-main-table {
            min-width: 1050px;
          }
          .erp-paper-modal {
            overflow: hidden !important;
            padding: 10px;
          }
          .erp-paper-modal .modal-dialog {
            height: calc(100dvh - 20px);
            max-height: calc(100dvh - 20px);
            margin: 0 auto;
            display: flex;
            align-items: stretch;
          }
          .erp-paper-modal .modal-content {
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            max-height: 100%;
            overflow: hidden;
          }
          .erp-paper-modal .modal-header {
            flex: 0 0 auto;
          }
          .erp-paper-modal .modal-body {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }
          .erp-paper-modal .modal-footer {
            flex: 0 0 auto;
            position: sticky;
            bottom: 0;
            z-index: 5;
            background: #fff;
            padding-bottom: max(12px, env(safe-area-inset-bottom));
          }
          .erp-paper-modal .paper-preview-stage {
            max-height: none;
            min-height: 100%;
          }
          .paper-modal-close {
            border: 0;
            background: transparent;
            font-size: 28px;
            line-height: 1;
            padding: 2px 6px;
            cursor: pointer;
          }
          @media (max-width: 992px) {
            .exam-paper-search {
              min-width: 100%;
              width: 100%;
            }
            .paper-action-cell {
              min-width: 300px;
            }
            .paper-preview-stage {
              padding: 10px;
            }
            .a4-preview-sheet {
              width: 100%;
              min-height: auto;
              padding: 18px;
            }
            .erp-paper-modal {
              padding: 6px;
            }
            .erp-paper-modal .modal-dialog {
              width: 100%;
              max-width: 100%;
              height: calc(100dvh - 12px);
              max-height: calc(100dvh - 12px);
            }
            .erp-paper-modal .modal-footer {
              display: flex;
              flex-wrap: wrap;
              gap: 6px;
            }
            .erp-paper-modal .modal-footer .btn {
              flex: 1 1 140px;
              margin: 0 !important;
            }
            .editor-toolbar .btn {
              flex: 0 0 auto;
            }
          }
        `}</style>
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">View All Exam Papers</li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>Exam Paper Manager</u>
                  </div>
                </div>
                <div className="card-body">
                  {message.text && (
                    <div
                      className={`alert alert-${message.type} py-2`}
                      style={{ fontSize: 12 }}
                    >
                      {message.text}
                    </div>
                  )}
                  {scopeError && (
                    <div className="alert alert-danger py-2" style={{ fontSize: 12 }}>
                      {scopeError}
                    </div>
                  )}
                  {!isSuperAdmin && scopedCollegeId && (
                    <div className="alert alert-info py-2" style={{ fontSize: 12 }}>
                      Showing exam papers only for <strong>{colleges.find((c) => c.id === form.collegeId)?.name || currentERPUser?.collegeName || "your assigned college"}</strong>
                      {isFaculty && (
                        <>
                          {" · "}Faculty login: <strong>{currentERPUser?.name || currentERPUser?.fullName || currentERPUser?.email || "Current Faculty"}</strong>
                          {currentFacultyCode ? ` (${currentFacultyCode})` : ""}
                        </>
                      )}
                    </div>
                  )}
                  {/* ================= FILTERS ================= */}
                  <div className="row mb-2">
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="collegeId"
                        value={form.collegeId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!isSuperAdmin}
                      >
                        <option value="">Select College</option>
                        {colleges.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="departmentId"
                        value={form.departmentId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.collegeId}
                      >
                        <option value="">Select Department</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="branchId"
                        value={form.branchId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.departmentId}
                      >
                        <option value="">Select Branch</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="session"
                        value={form.session}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.branchId}
                      >
                        <option value="">Select Session</option>
                        {sessions.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="schemeValue"
                        value={form.schemeValue}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.session}
                      >
                        <option value="">Select Scheme</option>
                        {schemeValues.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-xl-2 col-lg-4 col-md-6 mb-3">
                      <select
                        name="examScheduleId"
                        value={form.examScheduleId}
                        onChange={handleChange}
                        className="form-control"
                        disabled={!form.schemeValue}
                      >
                        <option value="">Select Exam Schedule</option>
                        {examSchedules.map((schedule) =>
                          schedule.subjects?.map((sub) => (
                            <option
                              key={`${schedule.id}-${sub.subjectId}`}
                              value={schedule.id}
                            >
                              {schedule.examName} - {sub.subjectCode} (
                              {sub.subjectName})
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                  {/* ================= SEARCH / PAPER TOOLS ================= */}
                  {form.examScheduleId && (
                    <div className="border-top pt-3 mt-1 mb-3">
                      <div className="d-flex flex-wrap justify-content-between align-items-center">
                        <div className="mb-2">
                          <strong>Available Exam Papers</strong>
                          <div className="paper-count">
                            {filteredPapers.length} of {examPapers.length} paper(s)
                            shown
                          </div>
                        </div>
                        <div className="exam-paper-tools mb-2">
                          <input
                            type="text"
                            className="form-control form-control-sm exam-paper-search"
                            placeholder="Search status, faculty, subject, code or paper text..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                          />
                          <select
                            className="form-control form-control-sm"
                            style={{ width: 155 }}
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                          >
                            <option value="">All Status</option>
                            {STATUS_OPTIONS.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                          {(searchTerm || statusFilter) && (
                            <button
                              type="button"
                              className="btn btn-sm btn-light"
                              onClick={() => {
                                setSearchTerm("");
                                setStatusFilter("");
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  {/* ================= TABLE ================= */}
                  {form.examScheduleId && (
                    <div className="table-responsive">
                      <table className="table table-bordered table-hover mb-0 exam-paper-main-table">
                        <thead>
                          <tr>
                            <th>Status</th>
                            <th>Faculty</th>
                            <th>Subject</th>
                            <th>Exam Date &amp; Time</th>
                            <th className="paper-action-cell">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPapers.length === 0 ? (
                            <tr>
                              <td colSpan="5" className="text-center py-4 text-muted">
                                {examPapers.length
                                  ? "No papers match your search/filter."
                                  : "No exam papers found for this schedule."}
                              </td>
                            </tr>
                          ) : (
                            filteredPapers.map((paper) => {
                              const paperSubjects = getPaperSubjects(paper);
                              return (
                                <tr key={paper.id} className="align-middle">
                                  <td>
                                    <select
                                      className="form-control form-control-sm paper-status-select"
                                      value={canonicalStatus(paper.status)}
                                      disabled={!canEdit && !canApprove && !canReject}
                                      onChange={(e) =>
                                        handleStatusChange(
                                          paper.id,
                                          e.target.value
                                        )
                                      }
                                    >
                                      {STATUS_OPTIONS.map((status) => (
                                        <option
                                          key={status}
                                          value={status}
                                          disabled={
                                            status !== canonicalStatus(paper.status) &&
                                            !canChangeStatusTo(status)
                                          }
                                        >
                                          {status}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td>
                                    <strong>
                                      {selectedSchedule?.facultyName || "-"}
                                    </strong>
                                    <br />
                                    <small className="text-muted">
                                      {selectedSchedule?.facultyCode || ""}
                                    </small>
                                  </td>
                                  <td>
                                    {paperSubjects.length > 0 ? (
                                      paperSubjects.map((sub, index) => (
                                        <div
                                          key={`${sub.subjectId || index}-${index}`}
                                          className={index ? "mt-2" : ""}
                                        >
                                          <strong>{sub.subjectName}</strong>
                                          <br />
                                          <small className="text-muted">
                                            {sub.subjectCode}
                                          </small>
                                        </div>
                                      ))
                                    ) : (
                                      "-"
                                    )}
                                  </td>
                                  <td>
                                    {paperSubjects.length > 0 ? (
                                      paperSubjects.map((sub, index) => (
                                        <div
                                          key={`${sub.subjectId || index}-date-${index}`}
                                          className={index ? "mt-2" : ""}
                                        >
                                          <strong>{sub.date || "-"}</strong>
                                          <br />
                                          <small className="text-muted">
                                            {sub.time || "-"}
                                          </small>
                                        </div>
                                      ))
                                    ) : (
                                      "-"
                                    )}
                                  </td>
                                  <td className="paper-action-cell">
                                    <div className="exam-paper-tools">
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-secondary"
                                        onClick={() => setPreviewPaper(paper)}
                                      >
                                        Preview
                                      </button>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-warning"
                                          onClick={() => handleEdit(paper)}
                                        >
                                          Edit
                                        </button>
                                      )}
                                      {canPrint && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-info"
                                          onClick={() =>
                                            handlePrint(paper.paperContent, paper)
                                          }
                                        >
                                          Print
                                        </button>
                                      )}
                                      {canDownload && (
                                        <>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-primary"
                                            disabled={busyAction === `word-${paper.id}`}
                                            onClick={() => downloadWord(paper)}
                                          >
                                            {busyAction === `word-${paper.id}`
                                              ? "Word..."
                                              : "Word"}
                                          </button>
                                          <button
                                            type="button"
                                            className="btn btn-sm btn-success"
                                            disabled={busyAction === `pdf-${paper.id}`}
                                            onClick={() => downloadPdf(paper)}
                                          >
                                            {busyAction === `pdf-${paper.id}`
                                              ? "PDF..."
                                              : "PDF"}
                                          </button>
                                        </>
                                      )}
                                      {canDelete && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-danger"
                                          onClick={() => handleDelete(paper.id)}
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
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
      </div>
      {/* ================= A4 PREVIEW MODAL ================= */}
      {previewPaper && (
        <div
          className="modal show d-block paper-preview-backdrop erp-paper-modal"
          tabIndex="-1"
          role="dialog"
        >
          <div
            className="modal-dialog modal-xl paper-preview-modal"
            role="document"
          >
            <div className="modal-content">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title mb-0">A4 Exam Paper Preview</h5>
                  <small className="text-muted">
                    A4 portrait · 15 mm professional margin on all sides
                  </small>
                </div>
                <button
                  type="button"
                  className="paper-modal-close"
                  aria-label="Close preview"
                  onClick={() => setPreviewPaper(null)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body p-0">
                <div className="paper-preview-stage">
                  <div
                    className="a4-preview-sheet"
                    dangerouslySetInnerHTML={{
                      __html: previewPaper.paperContent || "",
                    }}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPreviewPaper(null)}
                >
                  Close
                </button>
                {canPrint && (
                  <button
                    type="button"
                    className="btn btn-info"
                    onClick={() =>
                      handlePrint(previewPaper.paperContent, previewPaper)
                    }
                  >
                    Print A4
                  </button>
                )}
                {canDownload && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => downloadWord(previewPaper)}
                    >
                      Download Word
                    </button>
                    <button
                      type="button"
                      className="btn btn-success"
                      onClick={() => downloadPdf(previewPaper)}
                    >
                      Download PDF
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ================= EDIT MODAL ================= */}
      {editModalOpen && (
        <div
          className="modal show d-block erp-paper-modal"
          tabIndex="-1"
          style={{ background: "rgba(0,0,0,.55)" }}
        >
          <div className="modal-dialog modal-xl">
            <div className="modal-content">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title mb-0">Edit Exam Paper</h5>
                  <small className="text-muted">
                    Rich editing with optional Word/HTML/TXT import
                  </small>
                </div>
                <button
                  type="button"
                  className="paper-modal-close"
                  aria-label="Close editor"
                  onClick={() => setEditModalOpen(false)}
                >
                  ×
                </button>
              </div>
              <div className="modal-body">
                <div className="editor-toolbar">
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("undo")}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("redo")}
                  >
                    Redo
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("bold")}
                  >
                    <b>B</b>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("italic")}
                  >
                    <i>I</i>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("underline")}
                  >
                    <u>U</u>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("superscript")}
                  >
                    X<sup>2</sup>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("subscript")}
                  >
                    X<sub>2</sub>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("insertUnorderedList")}
                  >
                    • List
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("insertOrderedList")}
                  >
                    1. List
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("justifyLeft")}
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("justifyCenter")}
                  >
                    Center
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("justifyRight")}
                  >
                    Right
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={() => execCommand("removeFormat")}
                  >
                    Clear Format
                  </button>
                  {canImport && canEdit && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary ml-auto"
                        disabled={busyAction === "import"}
                        onClick={() => importFileRef.current?.click()}
                      >
                        {busyAction === "import"
                          ? "Importing..."
                          : "Import Word / HTML / TXT"}
                      </button>
                      <input
                        ref={importFileRef}
                        type="file"
                        accept=".docx,.html,.htm,.txt"
                        style={{ display: "none" }}
                        onChange={handleImportDocument}
                      />
                    </>
                  )}
                </div>
                <div
                  ref={editorRef}
                  contentEditable={canEdit}
                  suppressContentEditableWarning
                  className="form-control exam-paper-editor"
                  dangerouslySetInnerHTML={{ __html: editingContent }}
                />
                <div className="mt-2 text-muted" style={{ fontSize: 11 }}>
                  PDF import is intentionally not used because it can destroy
                  table structure. Import the editable DOCX version instead.
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditModalOpen(false)}
                >
                  Cancel
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={handleSaveEdit}
                  >
                    Save Changes
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
export default AdminExamView;
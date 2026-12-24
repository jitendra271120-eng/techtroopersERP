import React, { useEffect, useMemo, useRef, useState } from "react";

import {

  addDoc,

  collection,

  doc,

  getDoc,

  getDocs,

  query,

  serverTimestamp,

  updateDoc,

  where

} from "firebase/firestore";

import { auth, db } from "../firebase/firebase";

import { onAuthStateChanged } from "firebase/auth";

import { usePagePermissions } from "../hooks/usePagePermissions";

import RichTextEditor from "../RichTextEditor/RichTextEditor";

import * as mammoth from "mammoth";

import htmlDocx from "html-docx-js/dist/html-docx";

import html2pdf from "html2pdf.js";



const PURPLE = "#6f1496";

const normalizeRole = (value = "") =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");



const initialFormState = {

  collegeId: "",

  departmentId: "",

  branchId: "",

  session: "",

  schemeValue: "",

  subjectKey: "",

  subjectId: "",

  examScheduleId: ""

};



const unique = (items = []) =>

  [...new Set(items.filter((v) => v !== undefined && v !== null && String(v).trim() !== "").map(String))];



const safeText = (value = "") =>

  String(value)

    .replace(/&/g, "&amp;")

    .replace(/</g, "&lt;")

    .replace(/>/g, "&gt;")

    .replace(/"/g, "&quot;")

    .replace(/'/g, "&#039;");



const stripHtml = (html = "") => {

  if (!html) return "";

  const tmp = document.createElement("div");

  tmp.innerHTML = html;

  return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();

};



const normalizeSchemeValues = (row = {}) => {

  const values = [];



  if (Array.isArray(row.schemeValues)) values.push(...row.schemeValues);

  if (row.schemeValue !== undefined && row.schemeValue !== null) values.push(row.schemeValue);

  if (row.semester !== undefined && row.semester !== null) values.push(row.semester);

  if (row.semesterId !== undefined && row.semesterId !== null) values.push(row.semesterId);

  if (row.year !== undefined && row.year !== null) values.push(row.year);



  return unique(values);

};



const AdminExamCreation = () => {

  const importWordRef = useRef(null);


  /* ========================= PAGE PERMISSIONS ========================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canImport,
    canExport,
    canPrint
  } = usePagePermissions();

  const isSuperAdmin = normalizeRole(activeRole) === "superadmin";
  const isFacultyRole = normalizeRole(activeRole) === "faculty";

  /* ========================= CURRENT ERP USER ========================= */

  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [authUid, setAuthUid] = useState("");

  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.collegeCode ||
    (typeof currentERPUser?.college === "string" ? currentERPUser.college : "") ||
    currentERPUser?.collegeName ||
    "";

  const currentUserFacultyCode =
    currentERPUser?.facultyCode ||
    currentERPUser?.employeeCode ||
    currentERPUser?.code ||
    "";




  /* ========================= MASTER DATA ========================= */



  const [colleges, setColleges] = useState([]);

  const [allDepartments, setAllDepartments] = useState([]);

  const [allBranches, setAllBranches] = useState([]);



  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessionRows, setSessionRows] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [schemeValues, setSchemeValues] = useState([]);

  const [schemeType, setSchemeType] = useState("semester");



  const [subjects, setSubjects] = useState([]);

  const [selectedSubject, setSelectedSubject] = useState(null);



  const [form, setForm] = useState(initialFormState);



  /* ========================= PAPER STATE ========================= */



  const [paperContent, setPaperContent] = useState("");

  const [paperId, setPaperId] = useState(null);

  const [paperStatus, setPaperStatus] = useState("new");

  const [editorEnabled, setEditorEnabled] = useState(true);



  const [loadingMaster, setLoadingMaster] = useState(true);

  const [loadingSubjects, setLoadingSubjects] = useState(false);

  const [loadingPaper, setLoadingPaper] = useState(false);

  const [saving, setSaving] = useState(false);

  const [notice, setNotice] = useState({ type: "", text: "" });



  /* ========================= CURRENT USER / COLLEGE SCOPE ========================= */

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setCurrentUserLoading(true);
      setScopeError("");
      setAuthUid(firebaseUser?.uid || "");

      if (!firebaseUser) {
        setCurrentERPUser(null);
        setCurrentUserLoading(false);
        return;
      }

      try {
        let userData = null;

        const directSnap = await getDoc(doc(db, "users", firebaseUser.uid));

        if (directSnap.exists()) {
          userData = { id: directSnap.id, ...directSnap.data() };
        }

        if (!userData && firebaseUser.email) {
          const userQuery = query(
            collection(db, "users"),
            where("email", "==", firebaseUser.email)
          );

          const userSnap = await getDocs(userQuery);

          if (!userSnap.empty) {
            userData = {
              id: userSnap.docs[0].id,
              ...userSnap.docs[0].data()
            };
          }
        }

        setCurrentERPUser(userData);
      } catch (error) {
        console.error("ERP user load error:", error);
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
      const directSnap = await getDoc(
        doc(db, "colleges", String(currentUserCollegeKey))
      );

      if (directSnap.exists()) {
        return { id: directSnap.id, ...directSnap.data() };
      }
    } catch (error) {
      console.warn("Direct college lookup failed:", error);
    }

    const lookupFields = [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName"
    ];

    for (const field of lookupFields) {
      try {
        const snap = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", currentUserCollegeKey)
          )
        );

        if (!snap.empty) {
          return { id: snap.docs[0].id, ...snap.docs[0].data() };
        }
      } catch (error) {
        console.warn(`College lookup by ${field} failed:`, error);
      }
    }

    return null;
  };

  const canAccessCollege = (collegeId) => {
    if (isSuperAdmin) return true;
    return Boolean(scopedCollegeId) && collegeId === scopedCollegeId;
  };

  const scheduleBelongsToCurrentFaculty = (schedule = {}) => {
    if (!isFacultyRole) return true;

    const userIds = unique([
      currentERPUser?.id,
      currentERPUser?.uid,
      authUid
    ]);

    const scheduleFacultyId = String(schedule.facultyId || "");
    const scheduleFacultyCode = String(schedule.facultyCode || "");
    const scheduleFacultyEmail = String(schedule.facultyEmail || "").toLowerCase();

    const userEmail = String(currentERPUser?.email || "").toLowerCase();
    const userCode = String(currentUserFacultyCode || "");

    const idMatch =
      Boolean(scheduleFacultyId) &&
      userIds.some((id) => String(id) === scheduleFacultyId);

    const codeMatch =
      Boolean(scheduleFacultyCode) &&
      Boolean(userCode) &&
      scheduleFacultyCode === userCode;

    const emailMatch =
      Boolean(scheduleFacultyEmail) &&
      Boolean(userEmail) &&
      scheduleFacultyEmail === userEmail;

    return idMatch || codeMatch || emailMatch;
  };

  const loadMasterData = async () => {
    try {
      setLoadingMaster(true);
      setScopeError("");

      if (isSuperAdmin) {
        const [collegeSnap, depSnap, branchSnap] = await Promise.all([
          getDocs(collection(db, "colleges")),
          getDocs(collection(db, "departments")),
          getDocs(collection(db, "branches"))
        ]);

        setColleges(collegeSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setAllDepartments(depSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setAllBranches(branchSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setDepartments([]);
        setBranches([]);
        setScopedCollegeId("");
        setForm(initialFormState);
        setSessionRows([]);
        setSessions([]);
        setSchemeValues([]);
        setSubjects([]);
        setSelectedSubject(null);
        setPaperContent("");
        setPaperId(null);
        setPaperStatus("new");
        setEditorEnabled(true);
        return;
      }

      const ownCollege = await resolveOwnCollege();

      if (!ownCollege) {
        setColleges([]);
        setAllDepartments([]);
        setAllBranches([]);
        setDepartments([]);
        setBranches([]);
        setScopedCollegeId("");
        setForm(initialFormState);
        setScopeError(
          "Your assigned college could not be matched with the Colleges master."
        );
        return;
      }

      const depSnap = await getDocs(
        query(
          collection(db, "departments"),
          where("collegeId", "==", ownCollege.id)
        )
      );

      const departmentList = depSnap.docs.map((d) => ({
        id: d.id,
        ...d.data()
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
                branch.collegeId === ownCollege.id ||
                branch.collegeId === currentUserCollegeKey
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
        ...initialFormState,
        collegeId: ownCollege.id
      });

      setSessionRows([]);
      setSessions([]);
      setSchemeValues([]);
      setSubjects([]);
      setSelectedSubject(null);
      setPaperContent("");
      setPaperId(null);
      setPaperStatus("new");
      setEditorEnabled(true);
    } catch (error) {
      console.error("Master data error:", error);
      setNotice({ type: "danger", text: "Unable to load master data." });
    } finally {
      setLoadingMaster(false);
    }
  };

  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;

    if (!canView) {
      setColleges([]);
      setAllDepartments([]);
      setAllBranches([]);
      setDepartments([]);
      setBranches([]);
      return;
    }

    if (!isSuperAdmin && !currentUserCollegeKey) {
      setScopeError("No college is assigned to your ERP account.");
      setColleges([]);
      setAllDepartments([]);
      setAllBranches([]);
      setDepartments([]);
      setBranches([]);
      return;
    }

    loadMasterData();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeKey
  ]);

  /* ========================= DERIVED VALUES ========================= */



  const selectedCollege = useMemo(

    () => colleges.find((x) => x.id === form.collegeId),

    [colleges, form.collegeId]

  );



  const selectedDepartment = useMemo(

    () => allDepartments.find((x) => x.id === form.departmentId),

    [allDepartments, form.departmentId]

  );



  const selectedBranch = useMemo(

    () => allBranches.find((x) => x.id === form.branchId),

    [allBranches, form.branchId]

  );



  const plainText = useMemo(() => stripHtml(paperContent), [paperContent]);

  const wordCount = useMemo(

    () => (plainText ? plainText.split(/\s+/).filter(Boolean).length : 0),

    [plainText]

  );



  const localDraftKey = useMemo(() => {

    if (!form.examScheduleId || !form.subjectId) return "";

    return `erp_exam_paper\_${form.examScheduleId}\_${form.subjectId}`;

  }, [form.examScheduleId, form.subjectId]);

  const hasPaperWritePermission = paperId ? canEdit : canAdd;
  const canModifyPaper = Boolean(editorEnabled && hasPaperWritePermission);



  /* ========================= RESET HELPERS ========================= */



  const resetPaperOnly = () => {

    setSelectedSubject(null);

    setPaperContent("");

    setPaperId(null);

    setPaperStatus("new");

    setEditorEnabled(true);

    setForm((prev) => ({

      ...prev,

      subjectKey: "",

      subjectId: "",

      examScheduleId: ""

    }));

  };



  const resetFrom = (level) => {

    if (level === "college") {

      setDepartments([]);

      setBranches([]);

      setSessionRows([]);

      setSessions([]);

      setSchemeValues([]);

      setSubjects([]);

      setForm((prev) => ({

        ...prev,

        departmentId: "",

        branchId: "",

        session: "",

        schemeValue: "",

        subjectKey: "",

        subjectId: "",

        examScheduleId: ""

      }));

    }



    if (level === "department") {

      setBranches([]);

      setSessionRows([]);

      setSessions([]);

      setSchemeValues([]);

      setSubjects([]);

      setForm((prev) => ({

        ...prev,

        branchId: "",

        session: "",

        schemeValue: "",

        subjectKey: "",

        subjectId: "",

        examScheduleId: ""

      }));

    }



    if (level === "branch") {

      setSessionRows([]);

      setSessions([]);

      setSchemeValues([]);

      setSubjects([]);

      setForm((prev) => ({

        ...prev,

        session: "",

        schemeValue: "",

        subjectKey: "",

        subjectId: "",

        examScheduleId: ""

      }));

    }



    if (level === "session") {

      setSchemeValues([]);

      setSubjects([]);

      setForm((prev) => ({

        ...prev,

        schemeValue: "",

        subjectKey: "",

        subjectId: "",

        examScheduleId: ""

      }));

    }



    if (level === "scheme") {

      setSubjects([]);

      setForm((prev) => ({

        ...prev,

        subjectKey: "",

        subjectId: "",

        examScheduleId: ""

      }));

    }



    setSelectedSubject(null);

    setPaperContent("");

    setPaperId(null);

    setPaperStatus("new");

    setEditorEnabled(true);

  };



  const resetAll = () => {
    const lockedCollegeId = isSuperAdmin ? "" : scopedCollegeId;

    setForm({
      ...initialFormState,
      collegeId: lockedCollegeId
    });

    setDepartments(
      lockedCollegeId
        ? allDepartments.filter((d) => d.collegeId === lockedCollegeId)
        : []
    );

    setBranches([]);
    setSessionRows([]);
    setSessions([]);
    setSchemeValues([]);
    setSubjects([]);
    setSelectedSubject(null);
    setPaperContent("");
    setPaperId(null);
    setPaperStatus("new");
    setEditorEnabled(true);
    setNotice({ type: "", text: "" });
  };



  /* ========================= DEPENDENCY HANDLERS ========================= */



  const handleCollegeChange = (value) => {

    if (!isSuperAdmin) return;

    resetFrom("college");

    setForm((prev) => ({ ...prev, collegeId: value }));

    setDepartments(allDepartments.filter((d) => d.collegeId === value));

  };



  const handleDepartmentChange = (value) => {

    if (!canAccessCollege(form.collegeId)) return;

    resetFrom("department");

    setForm((prev) => ({ ...prev, departmentId: value }));



    const dept = allDepartments.find((d) => d.id === value);

    setBranches(allBranches.filter((b) => b.departmentId === value));

    setSchemeType(String(dept?.schemeType || "semester").toLowerCase());

    setSchemeValues(unique(dept?.schemeValues || []));

  };



  const handleBranchChange = async (value) => {

    if (!canAccessCollege(form.collegeId)) return;

    resetFrom("branch");

    setForm((prev) => ({ ...prev, branchId: value }));



    if (!value) return;



    try {

      const q = query(collection(db, "sessions"), where("branchId", "==", value));

      const snap = await getDocs(q);

      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));



      setSessionRows(rows);

      setSessions(unique(rows.map((row) => row.session)));

    } catch (error) {

      console.error("Session load error:", error);

      setNotice({ type: "danger", text: "Could not load sessions for this branch." });

    }

  };



  const handleSessionChange = (value) => {

    if (!canAccessCollege(form.collegeId)) return;

    resetFrom("session");

    setForm((prev) => ({ ...prev, session: value }));



    const matchingRows = sessionRows.filter((row) => String(row.session) === String(value));

    const fromSessions = matchingRows.flatMap(normalizeSchemeValues);

    const fromDepartment = selectedDepartment?.schemeValues || [];



    setSchemeValues(unique(fromSessions.length ? fromSessions : fromDepartment));

  };



  const handleSchemeChange = (value) => {

    if (!canAccessCollege(form.collegeId)) return;

    resetFrom("scheme");

    setForm((prev) => ({ ...prev, schemeValue: value }));

  };



  /* ========================= LOAD SCHEDULED SUBJECTS ========================= */



  useEffect(() => {

    const loadScheduledSubjects = async () => {

      if (

        !canView ||

        !form.collegeId ||

        !form.departmentId ||

        !form.branchId ||

        !form.session ||

        !form.schemeValue

      ) {

        setSubjects([]);

        return;

      }



      try {

        setLoadingSubjects(true);

        setSubjects([]);

        resetPaperOnly();



        // Only one Firestore where clause is used here. The rest is filtered on

        // the client to avoid requiring a large composite index for this page.

        const q = query(

          collection(db, "exam_schedules"),

          where("branchId", "==", form.branchId)

        );



        const snap = await getDocs(q);

        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));



        const matchingSchedules = rows.filter((row) => {

          const sameCollege = !row.collegeId || row.collegeId === form.collegeId;

          const sameDepartment = !row.departmentId || row.departmentId === form.departmentId;

          const sameSession = String(row.session || "") === String(form.session);

          const rowScheme = row.schemeValue ?? row.semesterId ?? row.semester ?? row.year ?? "";

          const sameScheme = String(rowScheme) === String(form.schemeValue);



          const sameFaculty = scheduleBelongsToCurrentFaculty(row);

          return (
            sameCollege &&
            sameDepartment &&
            sameSession &&
            sameScheme &&
            sameFaculty &&
            canAccessCollege(form.collegeId)
          );

        });



        const flattened = [];



        matchingSchedules.forEach((schedule) => {

          const scheduleSubjects = Array.isArray(schedule.subjects) ? schedule.subjects : [];



          scheduleSubjects.forEach((sub) => {

            const subjectId = sub.subjectId || sub.id || `${sub.subjectCode || "subject"}\_${sub.subjectName || ""}`;

            const subjectKey = `${schedule.id}\_\_${subjectId}`;



            flattened.push({

              subjectKey,

              examScheduleId: schedule.id,

              subjectId,

              subjectName: sub.subjectName || "Unnamed Subject",

              subjectCode: sub.subjectCode || "",

              facultyId: schedule.facultyId || "",

              facultyName: schedule.facultyName || "Not Assigned",

              facultyCode: schedule.facultyCode || "",

              totalMarks: schedule.totalMarks || 0,

              examId: schedule.examId || "",

              examName: schedule.examName || "Examination",

              examCategory: schedule.examCategory || schedule.examType || "",

              sections: Array.isArray(schedule.sections) ? schedule.sections : [],

              examDate: sub.date || schedule.examDate || "",

              examTime: sub.time || schedule.examTime || "",

              roomNumber: sub.roomNumber || schedule.roomNumber || ""

            });

          });

        });



        // A schedule+subject key is unique, so repeated subject IDs in different

        // exam schedules remain selectable without collisions.

        const deduped = Array.from(

          new Map(flattened.map((item) => [item.subjectKey, item])).values()

        );



        deduped.sort((a, b) =>

          `${a.examName} ${a.subjectCode} ${a.subjectName}`.localeCompare(

            `${b.examName} ${b.subjectCode} ${b.subjectName}`

          )

        );



        setSubjects(deduped);

      } catch (error) {

        console.error("Subject schedule error:", error);

        setNotice({ type: "danger", text: "Unable to load scheduled subjects." });

      } finally {

        setLoadingSubjects(false);

      }

    };



    loadScheduledSubjects();

  }, [

    form.collegeId,

    form.departmentId,

    form.branchId,

    form.session,

    form.schemeValue,
    canView,
    activeRole,
    scopedCollegeId,
    currentERPUser?.id,
    currentUserFacultyCode,
    authUid

  ]);



  /* ========================= EXISTING PAPER ========================= */



  const loadExistingPaper = async (subject) => {

    if (!subject?.examScheduleId || !subject?.subjectId) return;



    try {

      setLoadingPaper(true);

      setPaperId(null);

      setPaperStatus("new");

      setPaperContent("");

      setEditorEnabled(true);



      const q = query(

        collection(db, "exam_papers"),

        where("examScheduleId", "==", subject.examScheduleId)

      );



      const snap = await getDocs(q);

      const match = snap.docs.find(

        (d) => String(d.data().subjectId) === String(subject.subjectId)

      );



      if (match) {

        const data = match.data();

        setPaperId(match.id);

        setPaperContent(data.paperContent || "");

        setPaperStatus(data.status || "draft");

        setEditorEnabled((data.status || "draft") !== "submitted");

      } else {

        const draftKey = `erp_exam_paper\_${subject.examScheduleId}\_${subject.subjectId}`;

        const localDraft = localStorage.getItem(draftKey);

        setPaperContent(localDraft || "");

        setPaperStatus(localDraft ? "local-draft" : "new");

        setEditorEnabled(true);

      }

    } catch (error) {

      console.error("Existing paper error:", error);

      setNotice({ type: "danger", text: "Unable to check the existing paper." });

    } finally {

      setLoadingPaper(false);

    }

  };



  const handleSubjectChange = async (subjectKey) => {

    if (!canView || !canAccessCollege(form.collegeId)) return;

    const subject = subjects.find((s) => s.subjectKey === subjectKey) || null;

    if (subject && isFacultyRole && !scheduleBelongsToCurrentFaculty(subject)) {
      setNotice({
        type: "danger",
        text: "This scheduled subject is not assigned to the logged-in faculty account."
      });
      return;
    }



    setSelectedSubject(subject);

    setForm((prev) => ({

      ...prev,

      subjectKey,

      subjectId: subject?.subjectId || "",

      examScheduleId: subject?.examScheduleId || ""

    }));



    if (subject) await loadExistingPaper(subject);

  };



  /* ========================= LOCAL DRAFT SAFETY ========================= */



  useEffect(() => {

    if (!localDraftKey || !canModifyPaper) return;



    const timer = setTimeout(() => {

      if (paperContent.trim()) localStorage.setItem(localDraftKey, paperContent);

    }, 800);



    return () => clearTimeout(timer);

  }, [localDraftKey, paperContent, canModifyPaper]);



  /* ========================= QUICK INSERTS ========================= */



  const appendHtml = (html) => {

    if (!canModifyPaper) return;

    setPaperContent((prev) => `${prev || ""}${html}`);

  };



  const addSection = () =>

    appendHtml(

      `<h3 style="text-align:center;margin-top:18px;">SECTION A</h3><p><em>Attempt all questions.</em></p>`

    );



  const addQuestion = () =>

    appendHtml(

      `<p><strong>Q.</strong>&nbsp; Type question here <strong style="float:right;">[ Marks ]</strong></p>`

    );



  const addSubQuestion = () =>

    appendHtml(`<p style="margin-left:24px;"><strong>(a)</strong>&nbsp; Type sub-question here</p>`);



  const addOr = () =>

    appendHtml(`<p style="text-align:center;"><strong>OR</strong></p>`);



  const addInstruction = () =>

    appendHtml(`<p><strong>Instruction:</strong>&nbsp; Write instruction here.</p>`);



  const addMarksTable = () =>

    appendHtml(`

      <table style="width:100%;border-collapse:collapse;" border="1" cellpadding="6">

        <tbody>

          <tr><th>Question</th><th>Marks</th><th>CO</th><th>Bloom Level</th></tr>

          <tr><td>Q1</td><td></td><td></td><td></td></tr>

        </tbody>

      </table><p></p>

    `);



  /* ========================= SAVE / SUBMIT ========================= */



  const savePaper = async (nextStatus) => {

    if (paperId && !canEdit) {
      setNotice({
        type: "warning",
        text: "You do not have Edit permission for this question paper."
      });
      return;
    }

    if (!paperId && !canAdd) {
      setNotice({
        type: "warning",
        text: "You do not have Add permission to create a question paper."
      });
      return;
    }

    if (!canAccessCollege(form.collegeId)) {
      setNotice({
        type: "danger",
        text: "You cannot manage another college's question paper."
      });
      return;
    }

    if (isFacultyRole && selectedSubject && !scheduleBelongsToCurrentFaculty(selectedSubject)) {
      setNotice({
        type: "danger",
        text: "This exam schedule is not assigned to the logged-in faculty account."
      });
      return;
    }


    if (!selectedSubject || !form.examScheduleId || !form.subjectId) {

      setNotice({ type: "warning", text: "Please select a scheduled subject first." });

      return;

    }



    if (!plainText) {

      setNotice({ type: "warning", text: "Question paper content cannot be empty." });

      return;

    }



    try {

      setSaving(true);



      const payload = {

        collegeId: form.collegeId,

        collegeName: selectedCollege?.name || "",

        departmentId: form.departmentId,

        departmentName: selectedDepartment?.name || "",

        branchId: form.branchId,

        branchName: selectedBranch?.name || "",

        session: form.session,

        schemeValue: form.schemeValue,

        schemeType,



        examScheduleId: selectedSubject.examScheduleId,

        examId: selectedSubject.examId || "",

        examName: selectedSubject.examName || "",

        examCategory: selectedSubject.examCategory || "",

        totalMarks: selectedSubject.totalMarks || 0,

        sections: selectedSubject.sections || [],

        examDate: selectedSubject.examDate || "",

        examTime: selectedSubject.examTime || "",

        roomNumber: selectedSubject.roomNumber || "",



        subjectId: selectedSubject.subjectId,

        subjectName: selectedSubject.subjectName || "",

        subjectCode: selectedSubject.subjectCode || "",

        facultyId: selectedSubject.facultyId || "",

        facultyName: selectedSubject.facultyName || "",

        facultyCode: selectedSubject.facultyCode || "",



        paperContent,

        wordCount,

        status: nextStatus,

        updatedByUid: authUid || "",
        updatedByUserId: currentERPUser?.id || "",
        updatedByName: currentERPUser?.name || "",
        updatedByEmail: currentERPUser?.email || "",

        updatedAt: serverTimestamp()

      };



      if (paperId) {

        await updateDoc(doc(db, "exam_papers", paperId), payload);

      } else {

        const ref = await addDoc(collection(db, "exam_papers"), {

          ...payload,

          createdByUid: authUid || "",
          createdByUserId: currentERPUser?.id || "",
          createdByName: currentERPUser?.name || "",
          createdByEmail: currentERPUser?.email || "",

          createdAt: serverTimestamp()

        });

        setPaperId(ref.id);

      }



      setPaperStatus(nextStatus);

      setEditorEnabled(nextStatus !== "submitted");



      if (localDraftKey) {

        if (nextStatus === "submitted") localStorage.removeItem(localDraftKey);

        else localStorage.setItem(localDraftKey, paperContent);

      }



      setNotice({

        type: "success",

        text: nextStatus === "submitted" ? "Question paper submitted successfully." : "Draft saved successfully."

      });

    } catch (error) {

      console.error("Save paper error:", error);

      setNotice({ type: "danger", text: "Unable to save the question paper." });

    } finally {

      setSaving(false);

    }

  };



  /* ========================= WORD IMPORT ========================= */



  const handleImportWord = async (event) => {

    const file = event.target.files?.[0];

    event.target.value = "";



    if (!file) return;

    if (!canImport) {

      setNotice({ type: "warning", text: "You do not have Import permission." });

      return;

    }

    if (!canModifyPaper) {

      setNotice({ type: "warning", text: "You do not have permission to modify this question paper." });

      return;

    }



    if (!file.name.toLowerCase().endsWith(".docx")) {

      setNotice({ type: "warning", text: "Please select a .docx Word file." });

      return;

    }



    try {

      const arrayBuffer = await file.arrayBuffer();

      const result = await mammoth.convertToHtml({ arrayBuffer });



      setPaperContent(result.value || "");

      setNotice({

        type: result.messages?.length ? "warning" : "success",

        text: result.messages?.length

          ? "Word imported. Please review formatting before saving."

          : "Word document imported successfully."

      });

    } catch (error) {

      console.error("Word import error:", error);

      setNotice({ type: "danger", text: "Unable to import this Word file." });

    }

  };



  /* ========================= PAPER HTML ========================= */



  const getPaperBodyHtml = () => {

    const subject = selectedSubject || {};

    const sectionText = Array.isArray(subject.sections) ? subject.sections.join(", ") : "";



    return `

      <div class="exam-paper-document">

        <div class="exam-heading">

          <div class="institution">${safeText(selectedCollege?.name || "Institution Name")}</div>

          <div class="exam-name">${safeText(subject.examName || "Examination")}</div>

        </div>



        <table class="meta-table">

          <tbody>

            <tr>

              <td><strong>Department:</strong> ${safeText(selectedDepartment?.name || "-")}</td>

              <td><strong>Session:</strong> ${safeText(form.session || "-")}</td>

            </tr>

            <tr>

              <td><strong>Course/Branch:</strong> ${safeText(selectedBranch?.name || "-")}</td>

              <td><strong>${safeText(schemeType === "year" ? "Year" : "Semester")}:</strong> ${safeText(form.schemeValue || "-")}</td>

            </tr>

            <tr>

              <td><strong>Subject:</strong> ${safeText(subject.subjectName || "-")} (${safeText(subject.subjectCode || "-")})</td>

              <td><strong>Maximum Marks:</strong> ${safeText(subject.totalMarks || "-")}</td>

            </tr>

            <tr>

              <td><strong>Date:</strong> ${safeText(subject.examDate || "-")}</td>

              <td><strong>Time:</strong> ${safeText(subject.examTime || "-")}</td>

            </tr>

            <tr>

              <td><strong>Sections:</strong> ${safeText(sectionText || "-")}</td>

              <td><strong>Exam Type:</strong> ${safeText(subject.examCategory || "-")}</td>

            </tr>

          </tbody>

        </table>



        <div class="paper-content">${paperContent || "<p></p>"}</div>

      </div>

    `;

  };



  const getFullDocumentHtml = () => `

    <!DOCTYPE html>

    <html>

      <head>

        <meta charset="utf-8" />

        <style>

          @page { size: A4; margin: 16mm; }

          body { font-family: Arial, Helvetica, sans-serif; color:#111; font-size:12pt; line-height:1.45; }

          .exam-paper-document { width:100%; }

          .exam-heading { text-align:center; margin-bottom:12px; }

          .institution { font-size:18pt; font-weight:700; }

          .exam-name { font-size:13pt; font-weight:700; margin-top:4px; }

          .meta-table { width:100%; border-collapse:collapse; margin:12px 0 18px; }

          .meta-table td { width:50%; border:1px solid #444; padding:7px; vertical-align:top; }

          .paper-content table { border-collapse:collapse; width:100%; }

          .paper-content td, .paper-content th { border:1px solid #444; padding:6px; }

          img { max-width:100%; height:auto; }

          p { margin:6px 0; }

          h1,h2,h3,h4 { page-break-after:avoid; }

        </style>

      </head>

      <body>${getPaperBodyHtml()}</body>

    </html>

  `;



  const cleanFileName = () => {

    const code = selectedSubject?.subjectCode || "Subject";

    const exam = selectedSubject?.examName || "Exam";

    return `${code}\_${exam}\_Question_Paper`.replace(/[^a-z0-9-\_]+/gi, "\_");

  };



  /* ========================= EXPORT WORD ========================= */



  const exportWord = () => {

    if (!canExport) {
      setNotice({ type: "warning", text: "You do not have Export permission." });
      return;
    }

    if (!selectedSubject) {

      setNotice({ type: "warning", text: "Select a subject before exporting." });

      return;

    }



    try {

      const blob = htmlDocx.asBlob(getFullDocumentHtml(), {

        orientation: "portrait",

        margins: {

          top: 720,

          right: 720,

          bottom: 720,

          left: 720,

          header: 360,

          footer: 360,

          gutter: 0

        }

      });



      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");

      a.href = url;

      a.download = `${cleanFileName()}.docx`;

      document.body.appendChild(a);

      a.click();

      a.remove();

      URL.revokeObjectURL(url);

    } catch (error) {

      console.error("Word export error:", error);

      setNotice({ type: "danger", text: "Unable to export Word document." });

    }

  };



  /* ========================= EXPORT PDF ========================= */



  const exportPdf = async () => {

    if (!canExport) {
      setNotice({ type: "warning", text: "You do not have Export permission." });
      return;
    }

    if (!selectedSubject) {

      setNotice({ type: "warning", text: "Select a subject before exporting." });

      return;

    }



    const wrapper = document.createElement("div");

    wrapper.innerHTML = getPaperBodyHtml();

    wrapper.style.width = "190mm";

    wrapper.style.padding = "0";

    wrapper.style.background = "#fff";

    wrapper.style.fontFamily = "Arial, Helvetica, sans-serif";

    wrapper.style.fontSize = "12pt";

    wrapper.style.lineHeight = "1.45";



    const style = document.createElement("style");

    style.textContent = `

      .exam-heading{text-align:center;margin-bottom:12px}

      .institution{font-size:18pt;font-weight:700}

      .exam-name{font-size:13pt;font-weight:700;margin-top:4px}

      .meta-table{width:100%;border-collapse:collapse;margin:12px 0 18px}

      .meta-table td{width:50%;border:1px solid #444;padding:7px;vertical-align:top}

      .paper-content table{border-collapse:collapse;width:100%}

      .paper-content td,.paper-content th{border:1px solid #444;padding:6px}

      img{max-width:100%;height:auto}

      p{margin:6px 0}

    `;

    wrapper.prepend(style);



    try {

      await html2pdf()

        .set({

          margin: [12, 10, 12, 10],

          filename: `${cleanFileName()}.pdf`,

          image: { type: "jpeg", quality: 0.98 },

          html2canvas: { scale: 2, useCORS: true },

          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },

          pagebreak: { mode: ["css", "legacy"] }

        })

        .from(wrapper)

        .save();

    } catch (error) {

      console.error("PDF export error:", error);

      setNotice({ type: "danger", text: "Unable to export PDF." });

    }

  };



  /* ========================= PREVIEW / PRINT ========================= */



  const previewPaper = () => {

    if (!canPrint) {
      setNotice({ type: "warning", text: "You do not have Print permission." });
      return;
    }

    if (!selectedSubject) return;



    const preview = window.open("", "\_blank", "width=1100,height=800");

    if (!preview) {

      setNotice({ type: "warning", text: "Popup blocked. Please allow popups for preview." });

      return;

    }



    preview.document.open();

    preview.document.write(getFullDocumentHtml());

    preview.document.close();

  };



  /* ========================= PAGE ACCESS ========================= */

  if (permissionLoading || currentUserLoading) {
    return (
      <div className="container-fluid exam-create-page">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">Create Exam Paper</li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-body text-center p-4">
                  <div className="spinner-border text-primary" role="status" />
                  <div className="mt-2">Loading permissions and login details...</div>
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
      <div className="container-fluid exam-create-page">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Examination</li>
            <li className="breadcrumb-item active">Create Exam Paper</li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title"><u>Access Restricted</u></div>
                </div>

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

  /* ========================= UI ========================= */

  return (

    <>

      {/*

        IMPORTANT:

        The OUTER layout below intentionally uses the exact same structure

        as your existing working ERP pages:



        container-fluid

          -> page-header

          -> content-wrapper

             -> row gutters

                -> col-*

                   -> card



        Do not add custom margin/background/padding to container-fluid,

        page-header, content-wrapper or row gutters here. Your existing ERP

        stylesheet will control them exactly like the other pages.

      */}



      <style>{`

        /* Only page-specific INTERNAL styling is kept here.

           Outer ERP spacing/background comes from your existing global CSS. */



        .exam-create-page .form-control,

        .exam-create-page .btn {

          border-radius: 0 !important;

        }



        .exam-create-page .dependency-select {

          min-height: 38px;

          font-size: 13px;

        }



        .exam-create-page .dependency-select:disabled {

          background: #f5f6f8;

          cursor: not-allowed;

        }



        .exam-create-page .small-help {

          font-size: 11px;

          color: #7a7f87;

          margin-top: 5px;

        }



        .exam-create-page .schedule-info-box {

          border: 1px solid #e1e5ea;

          background: #fff;

          padding: 12px 14px;

          min-height: 76px;

          height: 100%;

        }



        .exam-create-page .schedule-info-label {

          font-size: 11px;

          text-transform: uppercase;

          color: #7b8190;

          margin-bottom: 4px;

        }



        .exam-create-page .schedule-info-value {

          font-size: 13px;

          font-weight: 600;

          color: #20242a;

          line-height: 1.45;

        }



        .exam-create-page .paper-toolbar {

          display: flex;

          flex-wrap: wrap;

          gap: 7px;

        }



        .exam-create-page .paper-editor-wrapper {

          border: 1px solid #dfe3e8;

          background: #fff;

        }



        .exam-create-page .paper-footer-bar {

          border-top: 1px solid #e3e6eb;

          padding-top: 15px;

          margin-top: 16px;

        }



        .exam-create-page .paper-status {

          display: inline-block;

          border: 1px solid #dfe3e8;

          background: #fff;

          padding: 4px 9px;

          font-size: 11px;

          font-weight: 600;

        }



        .exam-create-page .question-helper-title {

          font-size: 12px;

          font-weight: 600;

          color: #555;

          margin-bottom: 7px;

        }



        .exam-create-page .paper-meta-line {

          color: #6c757d;

          font-size: 12px;

        }



        @media (max-width: 767px) {

          .exam-create-page .paper-toolbar .btn {

            width: 100%;

            margin-left: 0 !important;

            margin-right: 0 !important;

          }

          .exam-create-page .paper-footer-actions {

            display: flex;

            flex-direction: column;

            gap: 8px;

            width: 100%;

          }

          .exam-create-page .paper-footer-actions .btn {

            width: 100%;

            margin: 0 !important;

          }

          .exam-create-page .paper-editor-wrapper {

            overflow-x: auto;

            -webkit-overflow-scrolling: touch;

          }

          .exam-create-page .schedule-info-box {

            min-height: auto;

          }

          .exam-create-page .card-header .d-flex {

            gap: 8px;

          }

        }

      `}</style>



      <div className="container-fluid exam-create-page">

        {/* EXACT SAME HEADER STRUCTURE AS YOUR WORKING ERP PAGE */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">Examination</li>

            <li className="breadcrumb-item active">Create Exam Paper</li>

          </ol>

        </div>



        <div className="content-wrapper">

          {scopeError && (
            <div className="row gutters">
              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
                <div className="alert alert-danger mb-3" role="alert">
                  {scopeError}
                </div>
              </div>
            </div>
          )}

          {!isSuperAdmin && scopedCollegeId && (
            <div className="row gutters">
              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
                <div className="alert alert-info mb-3 py-2" role="alert">
                  Logged in as <strong>{currentERPUser?.name || currentERPUser?.email || "ERP User"}</strong>
                  {" · "}
                  Active Role: <strong>{activeRole || "-"}</strong>
                  {" · "}
                  College: <strong>{selectedCollege?.name || currentERPUser?.collegeName || "-"}</strong>
                  {isFacultyRole && (
                    <>
                      {" · "}
                      Showing only exam schedules assigned to this faculty login.
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MESSAGE */}

          {notice.text && (

            <div className="row gutters">

              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

                <div className={`alert alert-${notice.type || "info"} mb-3`} role="alert">

                  <div className="d-flex justify-content-between align-items-center">

                    <span>{notice.text}</span>

                    <button

                      type="button"

                      className="btn btn-sm btn-link p-0 text-dark"

                      onClick={() => setNotice({ type: "", text: "" })}

                    >

                      ×

                    </button>

                  </div>

                </div>

              </div>

            </div>

          )}



          {/* =====================================================

              ACADEMIC / EXAM SELECTION

          ====================================================== */}

          <div className="row gutters">

            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    <u>Subject Creation Manager</u>

                  </div>

                </div>



                <div className="card-body">

                  <div className="row">

                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">College</label>

                      {isSuperAdmin ? (
                        <select
                          className="form-control dependency-select"
                          value={form.collegeId}
                          disabled={loadingMaster}
                          onChange={(e) => handleCollegeChange(e.target.value)}
                        >
                          <option value="">Select College</option>
                          {colleges.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name || c.collegeName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          className="form-control dependency-select"
                          value={selectedCollege?.name || selectedCollege?.collegeName || currentERPUser?.collegeName || ""}
                          readOnly
                        />
                      )}

                    </div>



                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">Department</label>

                      <select

                        className="form-control dependency-select"

                        value={form.departmentId}

                        disabled={!form.collegeId}

                        onChange={(e) => handleDepartmentChange(e.target.value)}

                      >

                        <option value="">Select Department</option>

                        {departments.map((d) => (

                          <option key={d.id} value={d.id}>{d.name}</option>

                        ))}

                      </select>

                    </div>



                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">Branch</label>

                      <select

                        className="form-control dependency-select"

                        value={form.branchId}

                        disabled={!form.departmentId}

                        onChange={(e) => handleBranchChange(e.target.value)}

                      >

                        <option value="">Select Branch</option>

                        {branches.map((b) => (

                          <option key={b.id} value={b.id}>{b.name}</option>

                        ))}

                      </select>

                    </div>



                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">Session</label>

                      <select

                        className="form-control dependency-select"

                        value={form.session}

                        disabled={!form.branchId || !sessions.length}

                        onChange={(e) => handleSessionChange(e.target.value)}

                      >

                        <option value="">Select Session</option>

                        {sessions.map((s) => (

                          <option key={s} value={s}>{s}</option>

                        ))}

                      </select>

                    </div>



                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">

                        {schemeType === "year" ? "Year" : "Semester"}

                      </label>

                      <select

                        className="form-control dependency-select"

                        value={form.schemeValue}

                        disabled={!form.session || !schemeValues.length}

                        onChange={(e) => handleSchemeChange(e.target.value)}

                      >

                        <option value="">

                          Select {schemeType === "year" ? "Year" : "Semester"}

                        </option>

                        {schemeValues.map((v) => (

                          <option key={v} value={v}>{v}</option>

                        ))}

                      </select>

                    </div>



                    <div className="col-xl-2 col-lg-4 col-md-6 col-sm-12 mb-3">

                      <label className="small font-weight-bold mb-1">Exam Schedule / Subject</label>

                      <select

                        className="form-control dependency-select"

                        value={form.subjectKey}

                        disabled={!form.schemeValue || loadingSubjects || !subjects.length}

                        onChange={(e) => handleSubjectChange(e.target.value)}

                      >

                        <option value="">

                          {loadingSubjects ? "Loading..." : "Select Exam Schedule"}

                        </option>

                        {subjects.map((sub) => (

                          <option key={sub.subjectKey} value={sub.subjectKey}>

                            {sub.examName} | {sub.subjectCode} - {sub.subjectName} | {sub.facultyName}

                          </option>

                        ))}

                      </select>



                      {form.schemeValue && !loadingSubjects && subjects.length === 0 && (

                        <div className="small-help">

                          No scheduled subject found for this selection.

                        </div>

                      )}

                    </div>

                  </div>



                  <div className="d-flex justify-content-end">

                    <button

                      type="button"

                      className="btn btn-sm btn-secondary"

                      onClick={resetAll}

                    >

                      Reset Selection

                    </button>

                  </div>

                </div>

              </div>

            </div>

          </div>



          {selectedSubject && (

            <>

              {/* =====================================================

                  SELECTED EXAM SCHEDULE DETAILS

              ====================================================== */}

              <div className="row gutters mt-3">

                <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

                  <div className="card">

                    <div className="card-header">

                      <div className="d-flex flex-wrap justify-content-between align-items-center w-100">

                        <div className="card-title">

                          <u>Selected Exam Schedule</u>

                        </div>

                        <span className="paper-status">

                          {loadingPaper ? "Checking..." : `Status: ${paperStatus}`}

                        </span>

                      </div>

                    </div>



                    <div className="card-body">

                      <div className="row">

                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                          <div className="schedule-info-box">

                            <div className="schedule-info-label">Examination</div>

                            <div className="schedule-info-value">

                              {selectedSubject.examName}

                              {selectedSubject.examCategory

                                ? ` (${selectedSubject.examCategory})`

                                : ""}

                            </div>

                          </div>

                        </div>



                        <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">

                          <div className="schedule-info-box">

                            <div className="schedule-info-label">Subject</div>

                            <div className="schedule-info-value">

                              {selectedSubject.subjectCode} - {selectedSubject.subjectName}

                            </div>

                          </div>

                        </div>



                        <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                          <div className="schedule-info-box">

                            <div className="schedule-info-label">Faculty</div>

                            <div className="schedule-info-value">

                              {selectedSubject.facultyName || "-"}

                              {selectedSubject.facultyCode

                                ? <><br /><span className="font-weight-normal">{selectedSubject.facultyCode}</span></>

                                : null}

                            </div>

                          </div>

                        </div>



                        <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                          <div className="schedule-info-box">

                            <div className="schedule-info-label">Sections</div>

                            <div className="schedule-info-value">

                              {selectedSubject.sections?.length

                                ? selectedSubject.sections.join(", ")

                                : "-"}

                            </div>

                          </div>

                        </div>



                        <div className="col-xl-2 col-lg-2 col-md-6 col-sm-12 mb-3">

                          <div className="schedule-info-box">

                            <div className="schedule-info-label">Marks / Date / Time</div>

                            <div className="schedule-info-value">

                              {selectedSubject.totalMarks || 0} Marks

                              <br />

                              <span className="font-weight-normal">

                                {selectedSubject.examDate || "-"}

                                {selectedSubject.examTime

                                  ? ` | ${selectedSubject.examTime}`

                                  : ""}

                              </span>

                            </div>

                          </div>

                        </div>

                      </div>

                    </div>

                  </div>

                </div>

              </div>



              {/* =====================================================

                  QUESTION PAPER WORKSPACE

              ====================================================== */}

              <div className="row gutters mt-3">

                <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">

                  <div className="card">

                    <div className="card-header">

                      <div className="d-flex flex-wrap justify-content-between align-items-center w-100">

                        <div className="card-title">

                          <u>Question Paper Workspace</u>

                        </div>

                        <div className="paper-meta-line">

                          {wordCount} words | {plainText.length} characters

                        </div>

                      </div>

                    </div>



                    <div className="card-body">

                      {/* IMPORT / EXPORT */}

                      <div className="paper-toolbar mb-3">

                        <input

                          ref={importWordRef}

                          type="file"

                          accept=".docx"

                          style={{ display: "none" }}

                          onChange={handleImportWord}

                        />



                        <button

                          type="button"

                          className="btn btn-sm btn-primary"

                          onClick={() => importWordRef.current?.click()}

                          disabled={!canImport || !canModifyPaper}

                        >

                          Import Word

                        </button>



                        {canExport && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={exportWord}
                          >
                            Export Word
                          </button>
                        )}



                        {canExport && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={exportPdf}
                          >
                            Export PDF
                          </button>
                        )}



                        {canPrint && (
                          <button
                            type="button"
                            className="btn btn-sm btn-info"
                            onClick={previewPaper}
                          >
                            Preview / Print
                          </button>
                        )}



                        {!editorEnabled && canEdit && (

                          <button

                            type="button"

                            className="btn btn-sm btn-warning"

                            onClick={() => setEditorEnabled(true)}

                          >

                            Edit Submitted Paper

                          </button>

                        )}

                      </div>



                      {/* QUICK QUESTION TOOLS */}

                      <div className="question-helper-title">Quick Insert</div>

                      <div className="paper-toolbar mb-3">

                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addSection}

                          disabled={!canModifyPaper}

                        >

                          + Section

                        </button>



                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addQuestion}

                          disabled={!canModifyPaper}

                        >

                          + Question

                        </button>



                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addSubQuestion}

                          disabled={!canModifyPaper}

                        >

                          + Sub-question

                        </button>



                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addOr}

                          disabled={!canModifyPaper}

                        >

                          + OR

                        </button>



                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addInstruction}

                          disabled={!canModifyPaper}

                        >

                          + Instruction

                        </button>



                        <button

                          type="button"

                          className="btn btn-sm btn-light border"

                          onClick={addMarksTable}

                          disabled={!canModifyPaper}

                        >

                          + Marks / CO / Bloom Table

                        </button>

                      </div>



                      {/* RICH TEXT EDITOR */}

                      <div className="paper-editor-wrapper">

                        <RichTextEditor

                          value={paperContent}

                          onChange={setPaperContent}

                          minHeight="620px"

                          readOnly={!canModifyPaper}

                          placeholder="Create the question paper here..."

                        />

                      </div>



                      {/* SAVE / SUBMIT */}

                      <div className="paper-footer-bar">

                        <div className="row align-items-center">

                          <div className="col-xl-7 col-lg-7 col-md-12 mb-2 mb-lg-0">

                            <div className="small text-muted">

                              {paperStatus === "local-draft" &&

                                "A local browser draft was recovered."}

                              {paperStatus === "draft" &&

                                "This paper is currently saved as a draft in Firestore."}

                              {paperStatus === "submitted" &&

                                "This question paper has already been submitted."}

                              {paperStatus === "new" &&

                                "This is a new question paper."}

                            </div>

                          </div>



                          <div className="col-xl-5 col-lg-5 col-md-12 text-lg-end paper-footer-actions">

                            <button

                              type="button"

                              className="btn btn-secondary mr-2"

                              onClick={() => savePaper("draft")}

                              disabled={!canModifyPaper || saving}

                            >

                              {saving ? "Saving..." : "Save Draft"}

                            </button>



                            <button

                              type="button"

                              className="btn btn-primary"

                              onClick={() => savePaper("submitted")}

                              disabled={!canModifyPaper || saving}

                            >

                              {saving ? "Please wait..." : "Submit Paper"}

                            </button>

                          </div>

                        </div>

                      </div>

                    </div>

                  </div>

                </div>

              </div>

            </>

          )}

        </div>

      </div>

    </>

  );

};



export default AdminExamCreation;

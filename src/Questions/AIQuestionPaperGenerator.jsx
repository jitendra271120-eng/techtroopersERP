import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  addDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import * as XLSX from "xlsx";
import app, { db } from "../firebase/firebase";

const BLOOM_LEVELS = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

const DIFFICULTY_LEVELS = ["Easy", "Medium", "Hard"];

const QUESTION_TYPES = [
  "Short Answer",
  "Long Answer",
  "Theory",
  "MCQ",
  "Programming",
  "Numerical",
  "Case Study",
];

const AI_QUESTION_MODES = [
  { value: "MCQ", label: "Only MCQ" },
  { value: "Theory", label: "Only Theory" },
  { value: "Programming", label: "Only Programming" },
  { value: "MCQ + Theory", label: "MCQ + Theory" },
  { value: "Mixed", label: "Mixed Questions" },
];

const MARK_OPTIONS = [1, 2, 3, 4, 5, 7, 10, 15];

const initialBlueprintRow = {
  unitNo: "1",
  questionType: "Short Answer",
  marks: "5",
  count: "2",
  difficulty: "Medium",
  bloomLevel: "Understand",
  co: "CO1",
};

const initialAiForm = {
  subjectName: "",
  level: "Medium",
  questionMode: "Mixed",
  unitNo: "1",
  marks: "5",
  count: "5",
  bloomLevel: "Understand",
  co: "CO1",
  topics: "",
  specialInstruction:
    "Generate exam-oriented questions suitable for B.Tech students.",
};

export function AIQuestionPaperGenerator() {
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [subjects, setSubjects] = useState([]);

  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeType: "",
    schemeValue: "",
    subjectId: "",
    examName: "",
    totalMarks: "",
    duration: "3 Hours",
    instructions:
      "Attempt all questions. Marks are indicated against each question.",
  });

  const [aiForm, setAiForm] = useState(initialAiForm);
  const [blueprint, setBlueprint] = useState([initialBlueprintRow]);
  const [questionBank, setQuestionBank] = useState([]);
  const [generatedPaper, setGeneratedPaper] = useState([]);
  const [missingRequirements, setMissingRequirements] = useState([]);
  const [aiSuggestions, setAiSuggestions] = useState([]);

  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [customAiLoading, setCustomAiLoading] = useState(false);
  const [savingPaper, setSavingPaper] = useState(false);
  const [searchPaper, setSearchPaper] = useState("");

  const selectedCollege = colleges.find((x) => x.id === filters.collegeId);
  const selectedDepartment = departments.find((x) => x.id === filters.departmentId);
  const selectedBranch = branches.find((x) => x.id === filters.branchId);
  const selectedSubject = subjects.find((x) => x.id === filters.subjectId);

  const schemeValues = useMemo(() => {
    if (!selectedDepartment) return [];
    if (Array.isArray(selectedDepartment.schemeValues)) {
      return selectedDepartment.schemeValues;
    }
    return [];
  }, [selectedDepartment]);

  const totalBlueprintMarks = blueprint.reduce((sum, row) => {
    return sum + Number(row.marks || 0) * Number(row.count || 0);
  }, 0);

  const totalGeneratedMarks = generatedPaper.reduce((sum, q) => {
    return sum + Number(q.marks || 0);
  }, 0);

  const bankQuestionsUsed = generatedPaper.filter(
    (q) => q.source === "Question Bank"
  ).length;

  const aiQuestionsUsed = generatedPaper.filter(
    (q) => q.source === "AI Suggested" || q.source === "AI Approved" || q.source === "Direct AI"
  ).length;

  const filteredGeneratedPaper = generatedPaper.filter((item) => {
    const text = `
      ${item.questionText || ""}
      ${item.unitNo || ""}
      ${item.questionType || ""}
      ${item.difficulty || ""}
      ${item.bloomLevel || ""}
      ${item.co || ""}
      ${item.po || ""}
      ${item.source || ""}
    `.toLowerCase();

    return text.includes(searchPaper.toLowerCase());
  });

  useEffect(() => {
    loadColleges();
  }, []);

  useEffect(() => {
    if (filters.collegeId) {
      loadDepartments(filters.collegeId);
      loadSessions(filters.collegeId);
    } else {
      setDepartments([]);
      setSessions([]);
    }

    setBranches([]);
    setSubjects([]);
    setQuestionBank([]);
    setGeneratedPaper([]);
    setMissingRequirements([]);
    setAiSuggestions([]);

    setFilters((prev) => ({
      ...prev,
      departmentId: "",
      branchId: "",
      session: "",
      schemeType: "",
      schemeValue: "",
      subjectId: "",
    }));
  }, [filters.collegeId]);

  useEffect(() => {
    if (filters.departmentId) {
      loadBranches(filters.departmentId);
    } else {
      setBranches([]);
    }

    setSubjects([]);
    setQuestionBank([]);
    setGeneratedPaper([]);
    setMissingRequirements([]);
    setAiSuggestions([]);

    setFilters((prev) => ({
      ...prev,
      branchId: "",
      schemeType: "",
      schemeValue: "",
      subjectId: "",
    }));
  }, [filters.departmentId]);

  useEffect(() => {
    if (
      filters.collegeId &&
      filters.departmentId &&
      filters.branchId &&
      filters.schemeType &&
      filters.schemeValue
    ) {
      loadSubjects();
    } else {
      setSubjects([]);
    }

    setQuestionBank([]);
    setGeneratedPaper([]);
    setMissingRequirements([]);
    setAiSuggestions([]);

    setFilters((prev) => ({
      ...prev,
      subjectId: "",
    }));
  }, [filters.branchId, filters.schemeType, filters.schemeValue]);

  useEffect(() => {
    if (filters.subjectId) {
      loadQuestionBank();

      const sub = subjects.find((x) => x.id === filters.subjectId);
      if (sub) {
        setAiForm((prev) => ({
          ...prev,
          subjectName: getSubjectName(sub),
        }));
      }
    } else {
      setQuestionBank([]);
    }

    setGeneratedPaper([]);
    setMissingRequirements([]);
    setAiSuggestions([]);
  }, [filters.subjectId]);

  const getCollegeName = (item) => item?.collegeName || item?.name || item?.title || "";
  const getDepartmentName = (item) => item?.departmentName || item?.name || item?.title || "";
  const getBranchName = (item) => item?.branchName || item?.name || item?.title || "";
  const getSubjectName = (item) => item?.subjectName || item?.name || item?.title || "";

  const loadColleges = async () => {
    try {
      const snap = await getDocs(collection(db, "colleges"));
      setColleges(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load colleges.");
    }
  };

  const loadDepartments = async (collegeId) => {
    try {
      const q = query(
        collection(db, "departments"),
        where("collegeId", "==", collegeId)
      );
      const snap = await getDocs(q);
      setDepartments(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load departments.");
    }
  };

  const loadBranches = async (departmentId) => {
    try {
      const q = query(
        collection(db, "branches"),
        where("departmentId", "==", departmentId)
      );
      const snap = await getDocs(q);
      setBranches(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load branches.");
    }
  };

  const loadSessions = async (collegeId) => {
    try {
      const q = query(collection(db, "sessions"), where("collegeId", "==", collegeId));
      const snap = await getDocs(q);
      const uniqueSessions = [
        ...new Set(snap.docs.map((d) => d.data().session).filter(Boolean)),
      ];
      setSessions(uniqueSessions);
    } catch (error) {
      console.error(error);
      alert("Failed to load sessions.");
    }
  };

  const loadSubjects = async () => {
    try {
      const q = query(
        collection(db, "subjects"),
        where("collegeId", "==", filters.collegeId),
        where("departmentId", "==", filters.departmentId),
        where("branchId", "==", filters.branchId),
        where("schemeType", "==", filters.schemeType),
        where("schemeValue", "==", filters.schemeValue)
      );

      const snap = await getDocs(q);
      setSubjects(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load subjects.");
    }
  };

  const loadQuestionBank = async () => {
    try {
      const q = query(
        collection(db, "question_bank"),
        where("collegeId", "==", filters.collegeId),
        where("departmentId", "==", filters.departmentId),
        where("branchId", "==", filters.branchId),
        where("subjectId", "==", filters.subjectId),
        where("status", "==", "Active")
      );

      const snap = await getDocs(q);
      setQuestionBank(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load question bank.");
    }
  };

  const handleFilterChange = (e) => {
    const { name, value } = e.target;

    setFilters((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleAiFormChange = (e) => {
    const { name, value } = e.target;

    setAiForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleClear = () => {
    setFilters({
      collegeId: "",
      departmentId: "",
      branchId: "",
      session: "",
      schemeType: "",
      schemeValue: "",
      subjectId: "",
      examName: "",
      totalMarks: "",
      duration: "3 Hours",
      instructions:
        "Attempt all questions. Marks are indicated against each question.",
    });

    setAiForm(initialAiForm);
    setBlueprint([initialBlueprintRow]);
    setQuestionBank([]);
    setGeneratedPaper([]);
    setMissingRequirements([]);
    setAiSuggestions([]);
    setSearchPaper("");
  };

  const addBlueprintRow = () => {
    setBlueprint((prev) => [
      ...prev,
      {
        unitNo: "",
        questionType: "Short Answer",
        marks: "5",
        count: "1",
        difficulty: "Medium",
        bloomLevel: "Understand",
        co: "",
      },
    ]);
  };

  const updateBlueprint = (index, field, value) => {
    const copy = [...blueprint];
    copy[index][field] = value;
    setBlueprint(copy);
  };

  const removeBlueprintRow = (index) => {
    if (blueprint.length === 1) {
      alert("At least one blueprint row is required.");
      return;
    }

    setBlueprint((prev) => prev.filter((_, i) => i !== index));
  };

  const duplicateBlueprintRow = (index) => {
    const copy = [...blueprint];
    copy.splice(index + 1, 0, { ...blueprint[index] });
    setBlueprint(copy);
  };

  const validateGenerate = () => {
    if (!filters.collegeId) return "Please select college.";
    if (!filters.departmentId) return "Please select department.";
    if (!filters.branchId) return "Please select branch.";
    if (!filters.session) return "Please select session.";
    if (!filters.schemeType) return "Please select scheme type.";
    if (!filters.schemeValue) return "Please select scheme value.";
    if (!filters.subjectId) return "Please select subject.";
    if (!filters.examName.trim()) return "Please enter exam name.";

    for (let i = 0; i < blueprint.length; i++) {
      const row = blueprint[i];

      if (!row.unitNo) return `Please enter unit number in row ${i + 1}.`;
      if (!row.questionType) return `Please select question type in row ${i + 1}.`;
      if (!row.marks) return `Please select marks in row ${i + 1}.`;
      if (!row.count) return `Please enter count in row ${i + 1}.`;
      if (!row.difficulty) return `Please select difficulty in row ${i + 1}.`;
      if (!row.bloomLevel) return `Please select Bloom level in row ${i + 1}.`;
      if (!row.co) return `Please enter CO in row ${i + 1}.`;
    }

    return "";
  };

  const validateDirectAI = () => {
    if (!aiForm.subjectName.trim()) return "Please type subject name.";
    if (!aiForm.level) return "Please select level.";
    if (!aiForm.questionMode) return "Please select question type.";
    if (!aiForm.count || Number(aiForm.count) <= 0) return "Please enter valid question count.";
    if (!aiForm.marks || Number(aiForm.marks) <= 0) return "Please select marks.";
    if (!filters.examName.trim()) return "Please enter exam name.";
    return "";
  };

  const shuffleArray = (array) => {
    const copy = [...array];

    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
  };

  const generatePaper = () => {
    const validation = validateGenerate();

    if (validation) {
      alert(validation);
      return;
    }

    setLoading(true);

    try {
      let finalPaper = [];
      let missing = [];
      let usedQuestionIds = new Set();

      blueprint.forEach((rule, ruleIndex) => {
        const requiredCount = Number(rule.count || 0);

        const matchedQuestions = questionBank.filter((q) => {
          const alreadyUsed = usedQuestionIds.has(q.id);

          return (
            !alreadyUsed &&
            String(q.unitNo || "") === String(rule.unitNo || "") &&
            String(q.marks || "") === String(rule.marks || "") &&
            String(q.questionType || "") === String(rule.questionType || "") &&
            String(q.difficulty || "") === String(rule.difficulty || "") &&
            String(q.bloomLevel || "") === String(rule.bloomLevel || "") &&
            String(q.co || "").toUpperCase() === String(rule.co || "").toUpperCase()
          );
        });

        const selectedQuestions = shuffleArray(matchedQuestions).slice(0, requiredCount);

        selectedQuestions.forEach((q) => {
          usedQuestionIds.add(q.id);

          finalPaper.push({
            ...q,
            source: "Question Bank",
            paperQuestionId: `bank-${q.id}-${Date.now()}-${Math.random()}`,
            ruleIndex,
          });
        });

        if (selectedQuestions.length < requiredCount) {
          missing.push({
            ...rule,
            required: requiredCount,
            found: selectedQuestions.length,
            missing: requiredCount - selectedQuestions.length,
            ruleIndex,
          });
        }
      });

      setGeneratedPaper(finalPaper);
      setMissingRequirements(missing);
      setAiSuggestions([]);

      if (missing.length > 0) {
        alert(
          "Paper generated from available question bank. Some questions are missing. Use highlighted AI button to generate suggestions."
        );
      } else {
        alert("Question paper generated successfully from question bank.");
      }
    } catch (error) {
      console.error(error);
      alert("Failed to generate paper.");
    }

    setLoading(false);
  };

  const formatAiQuestions = (questions, source = "AI Suggested") => {
    return questions.map((q, index) => ({
      id: `ai-${Date.now()}-${index}`,
      paperQuestionId: `ai-${Date.now()}-${index}`,
      unitNo: q.unitNo || aiForm.unitNo || "",
      questionText: q.questionText || q.question || "",
      questionType: q.questionType || aiForm.questionMode || "Theory",
      marks: Number(q.marks || aiForm.marks || 0),
      difficulty: q.difficulty || aiForm.level || "Medium",
      bloomLevel: q.bloomLevel || aiForm.bloomLevel || "Understand",
      co: q.co || aiForm.co || "",
      po: q.po || "",
      answerHint: q.answerHint || q.answer || "",
      status: source,
      source,
      approved: false,
      addedToPaper: false,
    }));
  };

  const generateAISuggestions = async () => {
    if (!missingRequirements.length) {
      alert("No missing questions found. Generate paper first.");
      return;
    }

    setAiLoading(true);

    try {
      const functions = getFunctions(app);
      const generateGeminiQuestions = httpsCallable(functions, "generateQuestionWithGemini");

      const result = await generateGeminiQuestions({
        collegeName: getCollegeName(selectedCollege),
        departmentName: getDepartmentName(selectedDepartment),
        branchName: getBranchName(selectedBranch),
        subjectName: aiForm.subjectName || getSubjectName(selectedSubject),
        subjectCode: selectedSubject?.subjectCode || "",
        examName: filters.examName,
        questionRequirement: "Generate missing questions based on blueprint.",
        topics: aiForm.topics,
        specialInstruction: aiForm.specialInstruction,
        blueprint: missingRequirements,
      });

      const questions = result.data?.questions || [];

      if (!questions.length) {
        alert("AI did not return any question. Please try again.");
        setAiLoading(false);
        return;
      }

      setAiSuggestions(formatAiQuestions(questions, "AI Suggested"));
      alert("AI suggestions generated successfully.");
    } catch (error) {
  console.error("AI ERROR:", error);
  alert(error?.message || "AI generation failed. Check Firebase function logs.");
}

    setAiLoading(false);
  };

  const generateDirectAIQuestions = async () => {
    const validation = validateDirectAI();

    if (validation) {
      alert(validation);
      return;
    }

    setCustomAiLoading(true);

    try {
      const functions = getFunctions(app);
      const generateGeminiQuestions = httpsCallable(functions, "generateGeminiQuestions");

      const aiBlueprint = [
        {
          unitNo: aiForm.unitNo,
          questionType: aiForm.questionMode,
          marks: aiForm.marks,
          count: aiForm.count,
          difficulty: aiForm.level,
          bloomLevel: aiForm.bloomLevel,
          co: aiForm.co,
          required: Number(aiForm.count || 0),
          found: 0,
          missing: Number(aiForm.count || 0),
          topics: aiForm.topics,
        },
      ];

      const result = await generateGeminiQuestions({
        collegeName: getCollegeName(selectedCollege),
        departmentName: getDepartmentName(selectedDepartment),
        branchName: getBranchName(selectedBranch),
        subjectName: aiForm.subjectName,
        subjectCode: selectedSubject?.subjectCode || "",
        examName: filters.examName,
        difficulty: aiForm.level,
        questionMode: aiForm.questionMode,
        topics: aiForm.topics,
        specialInstruction: aiForm.specialInstruction,
        blueprint: aiBlueprint,
      });

      const questions = result.data?.questions || [];

      if (!questions.length) {
        alert("AI did not return any question. Please try again.");
        setCustomAiLoading(false);
        return;
      }

      setAiSuggestions(formatAiQuestions(questions, "Direct AI"));
      alert("AI questions generated successfully.");
    } catch (error) {
      console.error(error);
      alert("AI generation failed. Please check Firebase Function deployment and Gemini API key.");
    }

    setCustomAiLoading(false);
  };

  const addAiQuestionToPaper = (item) => {
    setGeneratedPaper((prev) => [
      ...prev,
      {
        ...item,
        source: item.source || "AI Suggested",
        paperQuestionId: `paper-${item.id}-${Date.now()}`,
      },
    ]);

    setAiSuggestions((prev) =>
      prev.map((x) =>
        x.id === item.id ? { ...x, addedToPaper: true, approved: true } : x
      )
    );
  };

  const addAllAiQuestionsToPaper = () => {
    const notAdded = aiSuggestions.filter((x) => !x.addedToPaper);

    if (!notAdded.length) {
      alert("All AI questions are already added.");
      return;
    }

    setGeneratedPaper((prev) => [
      ...prev,
      ...notAdded.map((item) => ({
        ...item,
        paperQuestionId: `paper-${item.id}-${Date.now()}-${Math.random()}`,
      })),
    ]);

    setAiSuggestions((prev) =>
      prev.map((x) => ({ ...x, addedToPaper: true, approved: true }))
    );
  };

  const saveAiQuestionToBank = async (item) => {
    if (!filters.subjectId) {
      alert("Please select subject first to save question in bank.");
      return;
    }

    try {
      await addDoc(collection(db, "question_bank"), {
        collegeId: filters.collegeId,
        collegeName: getCollegeName(selectedCollege),
        departmentId: filters.departmentId,
        departmentName: getDepartmentName(selectedDepartment),
        branchId: filters.branchId,
        branchName: getBranchName(selectedBranch),
        session: filters.session,
        schemeType: filters.schemeType,
        schemeValue: filters.schemeValue,
        subjectId: filters.subjectId,
        subjectName: aiForm.subjectName || getSubjectName(selectedSubject),
        subjectCode: selectedSubject?.subjectCode || "",

        unitNo: item.unitNo,
        questionText: item.questionText,
        questionType: item.questionType,
        marks: Number(item.marks || 0),
        difficulty: item.difficulty,
        bloomLevel: item.bloomLevel,
        co: String(item.co || "").toUpperCase(),
        po: String(item.po || "").toUpperCase(),
        answerHint: item.answerHint || "",

        status: "Active",
        isActive: true,
        source: "AI Approved",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      alert("AI question saved to approved question bank.");
      loadQuestionBank();
    } catch (error) {
      console.error(error);
      alert("Failed to save AI question to bank.");
    }
  };

  const removeQuestionFromPaper = (paperQuestionId) => {
    if (!window.confirm("Remove this question from generated paper?")) return;

    setGeneratedPaper((prev) =>
      prev.filter((q) => q.paperQuestionId !== paperQuestionId)
    );
  };

  const updateGeneratedQuestion = (paperQuestionId, field, value) => {
    setGeneratedPaper((prev) =>
      prev.map((q) =>
        q.paperQuestionId === paperQuestionId ? { ...q, [field]: value } : q
      )
    );
  };

  const saveGeneratedPaper = async () => {
    if (!generatedPaper.length) {
      alert("Please generate question paper first.");
      return;
    }

    setSavingPaper(true);

    try {
      await addDoc(collection(db, "generated_question_papers"), {
        collegeId: filters.collegeId,
        collegeName: getCollegeName(selectedCollege),
        departmentId: filters.departmentId,
        departmentName: getDepartmentName(selectedDepartment),
        branchId: filters.branchId,
        branchName: getBranchName(selectedBranch),
        session: filters.session,
        schemeType: filters.schemeType,
        schemeValue: filters.schemeValue,
        subjectId: filters.subjectId,
        subjectName: aiForm.subjectName || getSubjectName(selectedSubject),
        subjectCode: selectedSubject?.subjectCode || "",

        examName: filters.examName,
        totalMarks: filters.totalMarks || totalGeneratedMarks,
        duration: filters.duration,
        instructions: filters.instructions,

        aiForm,
        blueprint,
        questions: generatedPaper,
        missingRequirements,
        aiSuggestions,
        totalGeneratedMarks,
        bankQuestionsUsed,
        aiQuestionsUsed,

        status: "Generated",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      alert("Question paper saved successfully.");
    } catch (error) {
      console.error(error);
      alert("Failed to save generated paper.");
    }

    setSavingPaper(false);
  };

  const exportExcel = () => {
    if (!generatedPaper.length) {
      alert("No generated question paper available.");
      return;
    }

    const rows = generatedPaper.map((q, index) => ({
      "Q.No": index + 1,
      Unit: q.unitNo,
      Question: q.questionText,
      Type: q.questionType,
      Marks: q.marks,
      Difficulty: q.difficulty,
      "Bloom Level": q.bloomLevel,
      CO: q.co,
      PO: q.po,
      Source: q.source,
      "Answer Hint": q.answerHint || "",
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Generated Paper");
    XLSX.writeFile(wb, "AI_Question_Paper.xlsx");
  };

  const printPaper = () => {
    window.print();
  };

  return (
  <div className="container-fluid">
    <div className="page-header">
      <ol className="breadcrumb">
        <li className="breadcrumb-item">Examination</li>
        <li className="breadcrumb-item active">AI Question Paper Generator</li>
      </ol>
    </div>

    <div className="content-wrapper">
      <div className="row gutters">
        <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <u>AI Question Paper Generator</u>
              </div>
            </div>

            <div className="card-body">

              <div className="row mb-3">
                <div className="col-md-3 mb-3">
                  <select className="form-control" name="collegeId" value={filters.collegeId} onChange={handleFilterChange}>
                    <option value="">Select College</option>
                    {colleges.map((item) => (
                      <option key={item.id} value={item.id}>{getCollegeName(item)}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="departmentId" value={filters.departmentId} onChange={handleFilterChange} disabled={!filters.collegeId}>
                    <option value="">Select Department</option>
                    {departments.map((item) => (
                      <option key={item.id} value={item.id}>{getDepartmentName(item)}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="branchId" value={filters.branchId} onChange={handleFilterChange} disabled={!filters.departmentId}>
                    <option value="">Select Branch</option>
                    {branches.map((item) => (
                      <option key={item.id} value={item.id}>{getBranchName(item)}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="session" value={filters.session} onChange={handleFilterChange} disabled={!filters.collegeId}>
                    <option value="">Select Session</option>
                    {sessions.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="schemeType" value={filters.schemeType} onChange={handleFilterChange} disabled={!filters.departmentId}>
                    <option value="">Scheme Type</option>
                    <option value="semester">Semester</option>
                    <option value="year">Year</option>
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="schemeValue" value={filters.schemeValue} onChange={handleFilterChange} disabled={!filters.schemeType}>
                    <option value="">Scheme Value</option>
                    {schemeValues.map((item, index) => (
                      <option key={index} value={item}>
                        {filters.schemeType === "year" ? "Year" : "Semester"} {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <select className="form-control" name="subjectId" value={filters.subjectId} onChange={handleFilterChange} disabled={!filters.schemeValue}>
                    <option value="">Select Subject</option>
                    {subjects.map((item) => (
                      <option key={item.id} value={item.id}>
                        {getSubjectName(item)} {item.subjectCode ? `(${item.subjectCode})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-md-3 mb-3">
                  <input className="form-control" name="examName" value={filters.examName} onChange={handleFilterChange} placeholder="Exam Name e.g. PUT / CT" />
                </div>

                <div className="col-md-3 mb-3">
                  <input className="form-control" name="totalMarks" value={filters.totalMarks} onChange={handleFilterChange} placeholder="Total Marks" />
                </div>

                <div className="col-md-3 mb-3">
                  <input className="form-control" name="duration" value={filters.duration} onChange={handleFilterChange} placeholder="Duration" />
                </div>

                <div className="col-md-6 mb-3">
                  <input className="form-control" value={searchPaper} onChange={(e) => setSearchPaper(e.target.value)} placeholder="Search generated paper" />
                </div>

                <div className="col-md-12 mb-3">
                  <textarea className="form-control" name="instructions" value={filters.instructions} onChange={handleFilterChange} rows="2" placeholder="Paper instructions" />
                </div>
              </div>

              <div className="card mb-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>Direct AI Generation</u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row">
                    <div className="col-md-3 mb-3">
                      <input className="form-control" name="subjectName" value={aiForm.subjectName} onChange={handleAiFormChange} placeholder="Type Subject Name e.g. Python" />
                    </div>

                    <div className="col-md-2 mb-3">
                      <select className="form-control" name="level" value={aiForm.level} onChange={handleAiFormChange}>
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </div>

                    <div className="col-md-3 mb-3">
                      <select className="form-control" name="questionMode" value={aiForm.questionMode} onChange={handleAiFormChange}>
                        <option value="MCQ">Only MCQ</option>
                        <option value="Theory">Only Theory</option>
                        <option value="Programming">Only Programming</option>
                        <option value="MCQ + Theory">MCQ + Theory</option>
                        <option value="Mixed">Mixed</option>
                      </select>
                    </div>

                    <div className="col-md-1 mb-3">
                      <input className="form-control" name="unitNo" value={aiForm.unitNo} onChange={handleAiFormChange} placeholder="Unit" />
                    </div>

                    <div className="col-md-1 mb-3">
                      <input className="form-control" name="marks" value={aiForm.marks} onChange={handleAiFormChange} placeholder="Marks" />
                    </div>

                    <div className="col-md-2 mb-3">
                      <input type="number" className="form-control" name="count" value={aiForm.count} onChange={handleAiFormChange} placeholder="No. of Questions" />
                    </div>

                    <div className="col-md-3 mb-3">
                      <input className="form-control" name="topics" value={aiForm.topics} onChange={handleAiFormChange} placeholder="Topics e.g. loops, OOPs" />
                    </div>

                    <div className="col-md-3 mb-3">
                      <select className="form-control" name="bloomLevel" value={aiForm.bloomLevel} onChange={handleAiFormChange}>
                        {BLOOM_LEVELS.map((item) => (
                          <option key={item} value={item}>{item}</option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-2 mb-3">
                      <input className="form-control" name="co" value={aiForm.co} onChange={(e) => setAiForm((p) => ({ ...p, co: e.target.value.toUpperCase() }))} placeholder="CO1" />
                    </div>

                    <div className="col-md-4 mb-3">
                      <button className="btn btn-primary w-100" onClick={generateDirectAIQuestions} disabled={customAiLoading}>
                        {customAiLoading ? "Generating..." : "✨ Generate Questions With AI"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="row mb-3">
                <div className="col-md-3 mb-3">
                  <button className="btn btn-primary w-100" onClick={generatePaper} disabled={loading}>
                    {loading ? "Generating..." : "Generate From Question Bank"}
                  </button>
                </div>

                <div className="col-md-3 mb-3">
                  <button className="btn btn-warning w-100" onClick={generateAISuggestions} disabled={aiLoading || !missingRequirements.length}>
                    {aiLoading ? "Generating..." : "Generate Missing With AI"}
                  </button>
                </div>

                <div className="col-md-2 mb-3">
                  <button className="btn btn-success w-100" onClick={exportExcel}>Export</button>
                </div>

                <div className="col-md-2 mb-3">
                  <button className="btn btn-secondary w-100" onClick={printPaper}>Print</button>
                </div>

                <div className="col-md-2 mb-3">
                  <button className="btn btn-info text-white w-100" onClick={saveGeneratedPaper} disabled={savingPaper}>
                    {savingPaper ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>

              <table className="table table-bordered table-hover">
                <thead>
                  <tr>
                    <th>Q.No</th>
                    <th>Question</th>
                    <th>Type</th>
                    <th>Marks</th>
                    <th>CO</th>
                    <th>Bloom</th>
                    <th>Source</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredGeneratedPaper.length > 0 ? (
                    filteredGeneratedPaper.map((item, index) => (
                      <tr key={item.paperQuestionId}>
                        <td>{index + 1}</td>
                        <td>
                          <textarea
                            className="form-control"
                            rows="2"
                            value={item.questionText}
                            onChange={(e) =>
                              updateGeneratedQuestion(item.paperQuestionId, "questionText", e.target.value)
                            }
                          />
                        </td>
                        <td>{item.questionType}</td>
                        <td>
                          <input
                            className="form-control"
                            value={item.marks}
                            onChange={(e) =>
                              updateGeneratedQuestion(item.paperQuestionId, "marks", e.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="form-control"
                            value={item.co}
                            onChange={(e) =>
                              updateGeneratedQuestion(item.paperQuestionId, "co", e.target.value.toUpperCase())
                            }
                          />
                        </td>
                        <td>{item.bloomLevel}</td>
                        <td>
                          <span className={item.source === "Question Bank" ? "badge badge-success" : "badge badge-warning"}>
                            {item.source}
                          </span>
                        </td>
                        <td>
                          <button className="btn btn-sm btn-danger" onClick={() => removeQuestionFromPaper(item.paperQuestionId)}>
                            🗑
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="8" className="text-center">
                        No Question Paper Generated
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);
}
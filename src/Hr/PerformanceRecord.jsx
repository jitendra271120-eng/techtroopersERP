import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  where
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer
} from "recharts";

export const PerformanceRecord = () => {
  const fileInputRef = useRef(null);

  const [colleges, setColleges] = useState([]);
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [records, setRecords] = useState([]);
  const [salaryHistory, setSalaryHistory] = useState([]);

  const [collegeId, setCollegeId] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [ratingFilter, setRatingFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");

  const [loading, setLoading] = useState(false);
  const [editId, setEditId] = useState(null);

  const [form, setForm] = useState({
    appraisalTitle: "",
    appraisalPeriod: "",
    reviewDate: "",

    rating: "",
    punctualityRating: "",
    teamworkRating: "",
    technicalRating: "",
    communicationRating: "",
    leadershipRating: "",

    feedback: "",
    workReport: "",
    achievements: "",
    improvementAreas: "",
    hrRemarks: "",

    promotionRecommendation: "No",
    promotedRole: "",

    incrementRecommendation: "No",
    incrementPercentage: "",

    finalStatus: "submitted",
    approvalStatus: "pending_admin"
  });

  useEffect(() => {
    fetchColleges();
    fetchUsers();
    fetchRoles();
  }, []);

  useEffect(() => {
    if (collegeId) fetchPerformanceRecords();
    else setRecords([]);
  }, [collegeId]);

  useEffect(() => {
    if (selectedUserId) fetchSalaryHistory(selectedUserId);
    else setSalaryHistory([]);
  }, [selectedUserId]);

  const fetchColleges = async () => {
    const snap = await getDocs(collection(db, "colleges"));
    setColleges(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchRoles = async () => {
    const q = query(collection(db, "role_master"), where("status", "==", "active"));
    const snap = await getDocs(q);

    setRoles(
      snap.docs
        .map(d => ({
          id: d.data().value,
          label: d.data().label
        }))
        .filter(r => r.id !== "student")
    );
  };

  const fetchUsers = async () => {
    const snap = await getDocs(collection(db, "users"));

    const data = snap.docs
      .map(d => ({
        id: d.id,
        ...d.data(),
        roles: d.data().roles || (d.data().role ? [d.data().role] : []),
        salary: Number(d.data().salary || 0)
      }))
      .filter(u => !u.roles.includes("student"));

    setUsers(data);
  };

  const fetchPerformanceRecords = async () => {
    const q = query(
      collection(db, "performance_records"),
      where("collegeId", "==", collegeId)
    );

    const snap = await getDocs(q);
    setRecords(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchSalaryHistory = async userId => {
    const q = query(
      collection(db, "salary_history"),
      where("userId", "==", userId)
    );

    const snap = await getDocs(q);

    setSalaryHistory(
      snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.createdAtText || "").localeCompare(String(a.createdAtText || "")))
    );
  };

  const getCollegeName = id =>
    colleges.find(c => c.id === id)?.name || "-";

  const selectedCollegeUsers = users.filter(u => u.collegeId === collegeId);

  const selectedUser = selectedCollegeUsers.find(u => u.id === selectedUserId);

  const resetForm = () => {
    setEditId(null);
    setSelectedUserId("");
    setSalaryHistory([]);

    setForm({
      appraisalTitle: "",
      appraisalPeriod: "",
      reviewDate: "",

      rating: "",
      punctualityRating: "",
      teamworkRating: "",
      technicalRating: "",
      communicationRating: "",
      leadershipRating: "",

      feedback: "",
      workReport: "",
      achievements: "",
      improvementAreas: "",
      hrRemarks: "",

      promotionRecommendation: "No",
      promotedRole: "",

      incrementRecommendation: "No",
      incrementPercentage: "",

      finalStatus: "submitted",
      approvalStatus: "pending_admin"
    });
  };

  const calculateAverageRating = () => {
    const ratings = [
      Number(form.rating || 0),
      Number(form.punctualityRating || 0),
      Number(form.teamworkRating || 0),
      Number(form.technicalRating || 0),
      Number(form.communicationRating || 0),
      Number(form.leadershipRating || 0)
    ].filter(n => n > 0);

    if (ratings.length === 0) return 0;

    return ratings.reduce((sum, n) => sum + n, 0) / ratings.length;
  };

  const savePerformanceRecord = async () => {
    if (!collegeId) return alert("Please select college");
    if (!selectedUserId) return alert("Please select user");
    if (!form.appraisalTitle) return alert("Please enter appraisal title");
    if (!form.appraisalPeriod) return alert("Please enter appraisal period");
    if (!form.reviewDate) return alert("Please select review date");

    if (
      form.promotionRecommendation === "Yes" &&
      !form.promotedRole
    ) {
      return alert("Please select promoted role");
    }

    try {
      setLoading(true);

      const payload = {
        collegeId,
        collegeName: getCollegeName(collegeId),

        userId: selectedUserId,
        userName: selectedUser?.name || "-",
        userEmail: selectedUser?.email || "-",
        facultyCode: selectedUser?.facultyCode || "",
        currentRoles: selectedUser?.roles || [],
        currentSalary: Number(selectedUser?.salary || 0),

        ...form,

        rating: Number(form.rating || 0),
        punctualityRating: Number(form.punctualityRating || 0),
        teamworkRating: Number(form.teamworkRating || 0),
        technicalRating: Number(form.technicalRating || 0),
        communicationRating: Number(form.communicationRating || 0),
        leadershipRating: Number(form.leadershipRating || 0),
        incrementPercentage: Number(form.incrementPercentage || 0),
        averageRating: Number(calculateAverageRating().toFixed(2)),

        updatedAt: serverTimestamp()
      };

      if (editId) {
        await updateDoc(doc(db, "performance_records", editId), payload);
        alert("Performance record updated successfully");
      } else {
        await addDoc(collection(db, "performance_records"), {
          ...payload,
          createdAt: serverTimestamp()
        });
        alert("Performance record submitted for Admin approval");
      }

      resetForm();
      fetchPerformanceRecords();
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  const recalculatePayrollAfterIncrement = async ({
    userId,
    newSalary,
    collegeId
  }) => {
    const q = query(
      collection(db, "payroll_records"),
      where("collegeId", "==", collegeId)
    );

    const snap = await getDocs(q);

    for (const payrollDoc of snap.docs) {
      const payrollData = payrollDoc.data();
      const recordsArray = payrollData.records || [];

      const hasUser = recordsArray.some(r => r.userId === userId);

      if (!hasUser) continue;

      const updatedRecords = recordsArray.map(row => {
        if (row.userId !== userId) return row;

        const workingDays = Number(row.workingDays || payrollData.workingDays || 1);
        const unpaidLeaveDays = Number(row.unpaidLeaveDays || 0);

        const perDaySalary = Number(newSalary) / workingDays;
        const unpaidDeduction = unpaidLeaveDays * perDaySalary;
        const netSalary = Number(newSalary) - unpaidDeduction;

        return {
          ...row,
          basicSalary: Number(newSalary),
          perDaySalary: Number(perDaySalary.toFixed(2)),
          unpaidDeduction: Number(unpaidDeduction.toFixed(2)),
          netSalary: Number(netSalary.toFixed(2)),
          recalculatedAfterIncrement: true
        };
      });

      await updateDoc(doc(db, "payroll_records", payrollDoc.id), {
        records: updatedRecords,
        totalSalary: updatedRecords.reduce((sum, r) => sum + Number(r.basicSalary || 0), 0),
        totalDeduction: updatedRecords.reduce((sum, r) => sum + Number(r.unpaidDeduction || 0), 0),
        totalNetSalary: updatedRecords.reduce((sum, r) => sum + Number(r.netSalary || 0), 0),
        updatedAt: serverTimestamp()
      });
    }
  };

  const approveRecord = async record => {
    if (!window.confirm("Approve this appraisal and apply salary/role changes?")) return;

    try {
      setLoading(true);

      const latestUser = users.find(u => u.id === record.userId);
      const oldSalary = Number(latestUser?.salary || record.currentSalary || 0);

      const incrementPercent = Number(
        record.incrementPercentage ||
        record.incrementPercent ||
        0
      );

      const isIncrementYes =
        String(record.incrementRecommendation || "").toLowerCase() === "yes" &&
        incrementPercent > 0;

      let incrementAmount = 0;
      let newSalary = oldSalary;

      if (isIncrementYes) {
        incrementAmount = (oldSalary * incrementPercent) / 100;
        newSalary = oldSalary + incrementAmount;
      }

      let updatedRoles = latestUser?.roles || record.currentRoles || [];

      const isPromotionYes =
        String(record.promotionRecommendation || "").toLowerCase() === "yes";

      if (
        isPromotionYes &&
        record.promotedRole &&
        !updatedRoles.includes(record.promotedRole)
      ) {
        updatedRoles = [...updatedRoles, record.promotedRole];
      }

      await updateDoc(doc(db, "users", record.userId), {
        salary: Number(newSalary.toFixed(2)),
        roles: updatedRoles,
        updatedAt: serverTimestamp()
      });

      if (isIncrementYes) {
        await addDoc(collection(db, "salary_history"), {
          userId: record.userId,
          userName: record.userName,
          userEmail: record.userEmail,
          facultyCode: record.facultyCode,

          collegeId: record.collegeId,
          collegeName: record.collegeName,

          performanceRecordId: record.id,
          appraisalTitle: record.appraisalTitle,
          appraisalPeriod: record.appraisalPeriod,

          oldSalary,
          incrementPercentage: incrementPercent,
          incrementAmount: Number(incrementAmount.toFixed(2)),
          newSalary: Number(newSalary.toFixed(2)),

          reason: "Performance appraisal increment approved",
          createdAtText: new Date().toISOString(),
          createdAt: serverTimestamp()
        });

        await recalculatePayrollAfterIncrement({
          userId: record.userId,
          newSalary,
          collegeId: record.collegeId
        });
      }

      await updateDoc(doc(db, "performance_records", record.id), {
        incrementRecommendation: isIncrementYes ? "Yes" : record.incrementRecommendation,
        incrementPercentage: incrementPercent,

        approvalStatus: "approved_by_admin",
        finalStatus: "approved",
        approvedAt: serverTimestamp(),

        oldSalary,
        incrementAmount: Number(incrementAmount.toFixed(2)),
        appliedSalary: Number(newSalary.toFixed(2)),
        appliedRoles: updatedRoles,

        updatedAt: serverTimestamp()
      });

      alert(`Approved successfully. New Salary: ₹${newSalary.toFixed(2)}`);

      fetchUsers();
      fetchPerformanceRecords();
      if (selectedUserId) fetchSalaryHistory(selectedUserId);

    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  const rejectRecord = async record => {
    const reason = window.prompt("Enter rejection reason:");

    if (reason === null) return;

    await updateDoc(doc(db, "performance_records", record.id), {
      approvalStatus: "rejected_by_admin",
      finalStatus: "rejected",
      rejectionReason: reason,
      rejectedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    alert("Record rejected");
    fetchPerformanceRecords();
  };

  const editRecord = record => {
    setEditId(record.id);
    setSelectedUserId(record.userId);

    setForm({
      appraisalTitle: record.appraisalTitle || "",
      appraisalPeriod: record.appraisalPeriod || "",
      reviewDate: record.reviewDate || "",

      rating: record.rating || "",
      punctualityRating: record.punctualityRating || "",
      teamworkRating: record.teamworkRating || "",
      technicalRating: record.technicalRating || "",
      communicationRating: record.communicationRating || "",
      leadershipRating: record.leadershipRating || "",

      feedback: record.feedback || "",
      workReport: record.workReport || "",
      achievements: record.achievements || "",
      improvementAreas: record.improvementAreas || "",
      hrRemarks: record.hrRemarks || "",

      promotionRecommendation: record.promotionRecommendation || "No",
      promotedRole: record.promotedRole || "",

      incrementRecommendation: record.incrementRecommendation || "No",
      incrementPercentage: record.incrementPercentage || "",

      finalStatus: record.finalStatus || "submitted",
      approvalStatus: record.approvalStatus || "pending_admin"
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteRecord = async id => {
    if (!window.confirm("Delete this performance record?")) return;

    await deleteDoc(doc(db, "performance_records", id));
    fetchPerformanceRecords();
  };

  const filteredRecords = records.filter(r => {
    const text = searchText.toLowerCase();

    const matchesSearch =
      String(r.userName || "").toLowerCase().includes(text) ||
      String(r.userEmail || "").toLowerCase().includes(text) ||
      String(r.facultyCode || "").toLowerCase().includes(text) ||
      String(r.appraisalTitle || "").toLowerCase().includes(text);

    const matchesRating =
      ratingFilter === "" || Number(r.averageRating || 0) >= Number(ratingFilter);

    const matchesPeriod =
      periodFilter === "" ||
      String(r.appraisalPeriod || "").toLowerCase().includes(periodFilter.toLowerCase());

    return matchesSearch && matchesRating && matchesPeriod;
  });

  const graphData = useMemo(() => {
    return filteredRecords.map(r => ({
      name: r.userName,
      rating: Number(r.averageRating || 0)
    }));
  }, [filteredRecords]);

  const exportExcel = () => {
    if (filteredRecords.length === 0) return alert("No data to export");

    const data = filteredRecords.map(r => ({
      College: r.collegeName,
      Name: r.userName,
      Email: r.userEmail,
      "Faculty Code": r.facultyCode,
      "Current Salary": r.currentSalary,
      "Applied Salary": r.appliedSalary || "",
      "Current Roles": r.currentRoles?.join(", "),
      "Applied Roles": r.appliedRoles?.join(", "),
      Title: r.appraisalTitle,
      Period: r.appraisalPeriod,
      "Review Date": r.reviewDate,
      "Overall Rating": r.rating,
      Punctuality: r.punctualityRating,
      Teamwork: r.teamworkRating,
      Technical: r.technicalRating,
      Communication: r.communicationRating,
      Leadership: r.leadershipRating,
      "Average Rating": r.averageRating,
      Feedback: r.feedback,
      "Work Report": r.workReport,
      Achievements: r.achievements,
      "Improvement Areas": r.improvementAreas,
      "HR Remarks": r.hrRemarks,
      Promotion: r.promotionRecommendation,
      "Promoted Role": r.promotedRole,
      Increment: r.incrementRecommendation,
      "Increment %": r.incrementPercentage,
      Status: r.finalStatus,
      Approval: r.approvalStatus
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Performance Records");
    XLSX.writeFile(wb, `Performance_Records_${getCollegeName(collegeId)}.xlsx`);
  };

  const exportPDF = () => {
    if (filteredRecords.length === 0) return alert("No data to export");

    const pdf = new jsPDF("landscape");

    pdf.setFontSize(14);
    pdf.text("Performance Records Report", 14, 15);

    pdf.setFontSize(10);
    pdf.text(`College: ${getCollegeName(collegeId)}`, 14, 23);

    autoTable(pdf, {
      startY: 30,
      head: [[
        "Name",
        "Code",
        "Title",
        "Period",
        "Avg",
        "Increment",
        "Promotion",
        "Approval",
        "Status"
      ]],
      body: filteredRecords.map(r => [
        r.userName,
        r.facultyCode,
        r.appraisalTitle,
        r.appraisalPeriod,
        r.averageRating,
        r.incrementRecommendation === "Yes"
          ? `${r.incrementPercentage}%`
          : "No",
        r.promotionRecommendation === "Yes"
          ? r.promotedRole
          : "No",
        r.approvalStatus,
        r.finalStatus
      ]),
      styles: { fontSize: 8 }
    });

    pdf.save(`Performance_Records_${getCollegeName(collegeId)}.pdf`);
  };

  const importExcel = e => {
    const file = e.target.files[0];
    if (!file) return;

    if (!collegeId) {
      alert("Please select college first");
      return;
    }

    const reader = new FileReader();

    reader.onload = async event => {
      try {
        const workbook = XLSX.read(event.target.result, { type: "binary" });
        const sheetName = workbook.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);

        if (rows.length === 0) return alert("Excel file is empty");

        setLoading(true);

        for (const row of rows) {
          await addDoc(collection(db, "performance_records"), {
            collegeId,
            collegeName: getCollegeName(collegeId),

            userId: row.UserId || "",
            userName: row.Name || "",
            userEmail: row.Email || "",
            facultyCode: row["Faculty Code"] || "",

            appraisalTitle: row.Title || "",
            appraisalPeriod: row.Period || "",
            reviewDate: row["Review Date"] || "",

            rating: Number(row["Overall Rating"] || 0),
            punctualityRating: Number(row.Punctuality || 0),
            teamworkRating: Number(row.Teamwork || 0),
            technicalRating: Number(row.Technical || 0),
            communicationRating: Number(row.Communication || 0),
            leadershipRating: Number(row.Leadership || 0),
            averageRating: Number(row["Average Rating"] || 0),

            feedback: row.Feedback || "",
            workReport: row["Work Report"] || "",
            achievements: row.Achievements || "",
            improvementAreas: row["Improvement Areas"] || "",
            hrRemarks: row["HR Remarks"] || "",

            promotionRecommendation: row.Promotion || "No",
            promotedRole: row["Promoted Role"] || "",

            incrementRecommendation: row.Increment || "No",
            incrementPercentage: Number(row["Increment %"] || 0),

            finalStatus: "submitted",
            approvalStatus: "pending_admin",

            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }

        alert("Performance records imported successfully");
        fetchPerformanceRecords();
      } catch (error) {
        alert(error.message);
      } finally {
        setLoading(false);
        e.target.value = "";
      }
    };

    reader.readAsBinaryString(file);
  };

  return (
    <div className="container-fluid">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">HR</li>
          <li className="breadcrumb-item active">Performance Record</li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>Advanced Performance, Appraisal & Increment Workflow</u>
                </div>
              </div>

              <div className="card-body">
                <div className="row mb-3">
                  <div className="col-md-4">
                    <label>Select College First</label>
                    <select
                      className="form-control"
                      value={collegeId}
                      onChange={e => {
                        setCollegeId(e.target.value);
                        resetForm();
                      }}
                    >
                      <option value="">Select College</option>
                      {colleges.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-8 d-flex align-items-end justify-content-end">
                    <button className="btn btn-warning me-2" onClick={exportExcel}>
                      Export Excel
                    </button>
                    &nbsp;
                    <button className="btn btn-danger me-2" onClick={exportPDF}>
                      Export PDF
                    </button>
                    &nbsp;
                    <button
                      className="btn btn-info"
                      onClick={() => fileInputRef.current.click()}
                    >
                      Import Excel
                    </button>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept=".xlsx,.xls"
                      style={{ display: "none" }}
                      onChange={importExcel}
                    />
                  </div>
                </div>

                {!collegeId && (
                  <div className="alert alert-info">
                    Please select college first to manage performance records.
                  </div>
                )}

                {collegeId && (
                  <>
                    <div className="card mb-3">
                      <div className="card-header">
                        <strong>{editId ? "Update Appraisal Record" : "Add Appraisal Record"}</strong>
                      </div>

                      <div className="card-body">
                        <div className="row">
                          <div className="col-md-4 mb-2">
                            <label>Select User</label>
                            <select
                              className="form-control"
                              value={selectedUserId}
                              onChange={e => setSelectedUserId(e.target.value)}
                            >
                              <option value="">Select User</option>
                              {selectedCollegeUsers.map(u => (
                                <option key={u.id} value={u.id}>
                                  {u.name} - {u.email} - ₹{Number(u.salary || 0).toFixed(2)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-md-4 mb-2">
                            <label>Appraisal Title</label>
                            <input
                              className="form-control"
                              value={form.appraisalTitle}
                              onChange={e =>
                                setForm({ ...form, appraisalTitle: e.target.value })
                              }
                              placeholder="Example: Monthly Performance Review"
                            />
                          </div>

                          <div className="col-md-4 mb-2">
                            <label>Appraisal Period</label>
                            <input
                              className="form-control"
                              value={form.appraisalPeriod}
                              onChange={e =>
                                setForm({ ...form, appraisalPeriod: e.target.value })
                              }
                              placeholder="Example: May 2026"
                            />
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Review Date</label>
                            <input
                              type="date"
                              className="form-control"
                              value={form.reviewDate}
                              onChange={e =>
                                setForm({ ...form, reviewDate: e.target.value })
                              }
                            />
                          </div>

                          {[
                            ["rating", "Overall Rating"],
                            ["punctualityRating", "Punctuality"],
                            ["teamworkRating", "Teamwork"],
                            ["technicalRating", "Technical Skill"],
                            ["communicationRating", "Communication"],
                            ["leadershipRating", "Leadership"]
                          ].map(([key, label]) => (
                            <div className="col-md-3 mb-2" key={key}>
                              <label>{label} / 5</label>
                              <select
                                className="form-control"
                                value={form[key]}
                                onChange={e =>
                                  setForm({ ...form, [key]: e.target.value })
                                }
                              >
                                <option value="">Select</option>
                                <option value="1">1 - Poor</option>
                                <option value="2">2 - Average</option>
                                <option value="3">3 - Good</option>
                                <option value="4">4 - Very Good</option>
                                <option value="5">5 - Excellent</option>
                              </select>
                            </div>
                          ))}

                          <div className="col-md-3 mb-2">
                            <label>Increment Recommendation</label>
                            <select
                              className="form-control"
                              value={form.incrementRecommendation}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  incrementRecommendation: e.target.value
                                })
                              }
                            >
                              <option>No</option>
                              <option>Yes</option>
                              <option>Hold</option>
                            </select>
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Increment %</label>
                            <input
                              type="number"
                              className="form-control"
                              value={form.incrementPercentage}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  incrementPercentage: e.target.value
                                })
                              }
                            />
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Promotion Recommendation</label>
                            <select
                              className="form-control"
                              value={form.promotionRecommendation}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  promotionRecommendation: e.target.value
                                })
                              }
                            >
                              <option>No</option>
                              <option>Yes</option>
                              <option>Hold</option>
                            </select>
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Promoted Role</label>
                            <select
                              className="form-control"
                              value={form.promotedRole}
                              disabled={form.promotionRecommendation !== "Yes"}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  promotedRole: e.target.value
                                })
                              }
                            >
                              <option value="">Select Role</option>
                              {roles.map(r => (
                                <option key={r.id} value={r.id}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Final Status</label>
                            <select
                              className="form-control"
                              value={form.finalStatus}
                              onChange={e =>
                                setForm({ ...form, finalStatus: e.target.value })
                              }
                            >
                              <option value="submitted">Submitted</option>
                              <option value="draft">Draft</option>
                            </select>
                          </div>

                          <div className="col-md-3 mb-2">
                            <label>Approval Status</label>
                            <input
                              className="form-control"
                              value={form.approvalStatus}
                              disabled
                            />
                          </div>

                          {[
                            ["feedback", "Feedback"],
                            ["workReport", "Work Report"],
                            ["achievements", "Achievements"],
                            ["improvementAreas", "Improvement Areas"],
                            ["hrRemarks", "HR Remarks"]
                          ].map(([key, label]) => (
                            <div className="col-md-6 mb-2" key={key}>
                              <label>{label}</label>
                              <textarea
                                className="form-control"
                                rows="3"
                                value={form[key]}
                                onChange={e =>
                                  setForm({ ...form, [key]: e.target.value })
                                }
                              />
                            </div>
                          ))}

                          <div className="col-md-12 mt-2">
                            <div className="alert alert-secondary">
                              Current Salary:{" "}
                              <strong>
                                ₹{Number(selectedUser?.salary || 0).toFixed(2)}
                              </strong>
                              &nbsp; | Average Rating:{" "}
                              <strong>{calculateAverageRating().toFixed(2)} / 5</strong>
                            </div>
                          </div>

                          <div className="col-md-12">
                            <button
                              className="btn btn-success"
                              onClick={savePerformanceRecord}
                              disabled={loading}
                            >
                              {loading
                                ? "Saving..."
                                : editId
                                  ? "Update Record"
                                  : "Submit for Admin Approval"}
                            </button>
                            &nbsp;
                            <button className="btn btn-secondary" onClick={resetForm}>
                              Reset
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {selectedUserId && (
                      <div className="card mb-3">
                        <div className="card-header">
                          <strong>Salary History Timeline</strong>
                        </div>

                        <div className="card-body table-responsive">
                          <table className="table table-bordered">
                            <thead>
                              <tr>
                                <th>Appraisal</th>
                                <th>Period</th>
                                <th>Old Salary</th>
                                <th>Increment %</th>
                                <th>Increment Amount</th>
                                <th>New Salary</th>
                                <th>Reason</th>
                                <th>Date</th>
                              </tr>
                            </thead>

                            <tbody>
                              {salaryHistory.length === 0 ? (
                                <tr>
                                  <td colSpan="8" className="text-center">
                                    No salary history found
                                  </td>
                                </tr>
                              ) : (
                                salaryHistory.map(h => (
                                  <tr key={h.id}>
                                    <td>{h.appraisalTitle}</td>
                                    <td>{h.appraisalPeriod}</td>
                                    <td>₹{Number(h.oldSalary || 0).toFixed(2)}</td>
                                    <td>{h.incrementPercentage}%</td>
                                    <td>₹{Number(h.incrementAmount || 0).toFixed(2)}</td>
                                    <td className="text-success fw-bold">
                                      ₹{Number(h.newSalary || 0).toFixed(2)}
                                    </td>
                                    <td>{h.reason}</td>
                                    <td>
                                      {h.createdAtText
                                        ? h.createdAtText.split("T")[0]
                                        : "-"}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="card mb-3">
                      <div className="card-header">
                        <strong>Performance Graph</strong>
                      </div>

                      <div className="card-body" style={{ height: 350 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={graphData}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="name" />
                            <YAxis domain={[0, 5]} />
                            <Tooltip />
                            <Bar dataKey="rating" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="row mb-3">
                      <div className="col-md-6">
                        <input
                          className="form-control"
                          placeholder="Search by name, email, code, title..."
                          value={searchText}
                          onChange={e => setSearchText(e.target.value)}
                        />
                      </div>

                      <div className="col-md-3">
                        <select
                          className="form-control"
                          value={ratingFilter}
                          onChange={e => setRatingFilter(e.target.value)}
                        >
                          <option value="">All Ratings</option>
                          <option value="1">1+ Rating</option>
                          <option value="2">2+ Rating</option>
                          <option value="3">3+ Rating</option>
                          <option value="4">4+ Rating</option>
                          <option value="5">5 Rating</option>
                        </select>
                      </div>

                      <div className="col-md-3">
                        <input
                          className="form-control"
                          placeholder="Filter by period..."
                          value={periodFilter}
                          onChange={e => setPeriodFilter(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="table-responsive">
                      <table className="table table-bordered table-striped">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Code</th>
                            <th>Title</th>
                            <th>Period</th>
                            <th>Average</th>
                            <th>Increment</th>
                            <th>Promotion</th>
                            <th>Approval</th>
                            <th>Status</th>
                            <th width="260">Actions</th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredRecords.length === 0 ? (
                            <tr>
                              <td colSpan="11" className="text-center">
                                No performance records found
                              </td>
                            </tr>
                          ) : (
                            filteredRecords.map(r => (
                              <tr key={r.id}>
                                <td>{r.userName}</td>
                                <td>{r.userEmail}</td>
                                <td>{r.facultyCode || "-"}</td>
                                <td>{r.appraisalTitle}</td>
                                <td>{r.appraisalPeriod}</td>
                                <td>
                                  <strong>{r.averageRating}/5</strong>
                                </td>
                                <td>
                                  {String(r.incrementRecommendation || "").toLowerCase() === "yes"
                                    ? `${r.incrementPercentage}%`
                                    : r.incrementRecommendation || "No"}
                                </td>
                                <td>
                                  {r.promotionRecommendation === "Yes"
                                    ? r.promotedRole
                                    : r.promotionRecommendation}
                                </td>
                                <td>{r.approvalStatus}</td>
                                <td>{r.finalStatus}</td>
                                <td>
                                  <button
                                    className="btn btn-sm btn-primary"
                                    onClick={() => editRecord(r)}
                                    disabled={r.approvalStatus === "approved_by_admin"}
                                  >
                                    Edit
                                  </button>
                                  &nbsp;
                                  {r.approvalStatus === "pending_admin" && (
                                    <>
                                      <button
                                        className="btn btn-sm btn-success"
                                        onClick={() => approveRecord(r)}
                                        disabled={loading}
                                      >
                                        Approve
                                      </button>
                                      &nbsp;
                                      <button
                                        className="btn btn-sm btn-warning"
                                        onClick={() => rejectRecord(r)}
                                      >
                                        Reject
                                      </button>
                                      &nbsp;
                                    </>
                                  )}
                                  <button
                                    className="btn btn-sm btn-danger"
                                    onClick={() => deleteRecord(r.id)}
                                  >
                                    Delete
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PerformanceRecord;
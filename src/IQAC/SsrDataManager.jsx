import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/firebase";

export const SsrDataManager = () => {
  const [colleges, setColleges] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterCycle, setFilterCycle] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");

  const defaultCriteriaSections = [
    { criteriaNo: 1, criteriaName: "Curricular Aspects", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 2, criteriaName: "Teaching-Learning & Evaluation", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 3, criteriaName: "Research, Innovations & Extension", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 4, criteriaName: "Infrastructure & Learning Resources", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 5, criteriaName: "Student Support & Progression", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 6, criteriaName: "Governance, Leadership & Management", weightage: "", score: "", status: "Pending", remarks: "" },
    { criteriaNo: 7, criteriaName: "Institutional Values & Best Practices", weightage: "", score: "", status: "Pending", remarks: "" },
  ];

  const [form, setForm] = useState({
    collegeId: "",
    collegeName: "",
    ssrTitle: "",
    ssrCycle: "",
    accreditationType: "NAAC",
    preparedBy: "",
    approvedBy: "",
    status: "Draft",
    submissionDate: "",
    overallScore: "",
    remarks: "",
    criteriaSections: defaultCriteriaSections,
    supportingDocuments: [],
  });

  useEffect(() => {
    fetchColleges();
    fetchRecords();
  }, []);

  const getCollegeName = (college) =>
    college?.name || college?.collegeName || college?.college_name || "";

  const getTodayDate = () => new Date().toISOString().split("T")[0];

  const fetchColleges = async () => {
    try {
      const snap = await getDocs(collection(db, "colleges"));
      setColleges(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load colleges");
    }
  };

  const fetchRecords = async () => {
    try {
      setLoading(true);
      const snap = await getDocs(collection(db, "iqac_ssr"));
      setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load SSR records");
    } finally {
      setLoading(false);
    }
  };

  const handleCollegeChange = (e) => {
    const collegeId = e.target.value;
    const college = colleges.find((c) => c.id === collegeId);

    setForm({
      ...form,
      collegeId,
      collegeName: getCollegeName(college),
    });
  };

  const updateCriteria = (index, field, value) => {
    const updated = [...form.criteriaSections];
    updated[index][field] = value;

    const totalScore = updated.reduce(
      (sum, item) => sum + Number(item.score || 0),
      0
    );

    setForm({
      ...form,
      criteriaSections: updated,
      overallScore: totalScore,
    });
  };

  const addDocument = () => {
    setForm({
      ...form,
      supportingDocuments: [
        ...form.supportingDocuments,
        {
          title: "",
          criteriaNo: "",
          documentType: "",
          status: "Pending",
          remarks: "",
        },
      ],
    });
  };

  const updateDocument = (index, field, value) => {
    const updated = [...form.supportingDocuments];
    updated[index][field] = value;
    setForm({ ...form, supportingDocuments: updated });
  };

  const removeDocument = (index) => {
    const updated = [...form.supportingDocuments];
    updated.splice(index, 1);
    setForm({ ...form, supportingDocuments: updated });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      collegeId: "",
      collegeName: "",
      ssrTitle: "",
      ssrCycle: "",
      accreditationType: "NAAC",
      preparedBy: "",
      approvedBy: "",
      status: "Draft",
      submissionDate: "",
      overallScore: "",
      remarks: "",
      criteriaSections: defaultCriteriaSections,
      supportingDocuments: [],
    });
  };

  const saveRecord = async (e) => {
    e.preventDefault();

    if (!form.collegeId || !form.ssrTitle || !form.ssrCycle) {
      alert("Please select college, SSR title and cycle");
      return;
    }

    try {
      setLoading(true);

      const payload = {
        ...form,
        overallScore: Number(form.overallScore || 0),
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        await updateDoc(doc(db, "iqac_ssr", editingId), payload);
        alert("SSR updated successfully");
      } else {
        await addDoc(collection(db, "iqac_ssr"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        alert("SSR saved successfully");
      }

      resetForm();
      fetchRecords();
    } catch (error) {
      console.error(error);
      alert("Failed to save SSR");
    } finally {
      setLoading(false);
    }
  };

  const editRecord = (item) => {
    setEditingId(item.id);

    setForm({
      collegeId: item.collegeId || "",
      collegeName: item.collegeName || "",
      ssrTitle: item.ssrTitle || "",
      ssrCycle: item.ssrCycle || "",
      accreditationType: item.accreditationType || "NAAC",
      preparedBy: item.preparedBy || "",
      approvedBy: item.approvedBy || "",
      status: item.status || "Draft",
      submissionDate: item.submissionDate || "",
      overallScore: item.overallScore || "",
      remarks: item.remarks || "",
      criteriaSections: item.criteriaSections || defaultCriteriaSections,
      supportingDocuments: item.supportingDocuments || [],
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteRecord = async (id) => {
    if (!window.confirm("Delete this SSR record?")) return;

    try {
      setLoading(true);
      await deleteDoc(doc(db, "iqac_ssr", id));
      alert("SSR deleted successfully");
      fetchRecords();
    } catch (error) {
      console.error(error);
      alert("Failed to delete SSR");
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    return records.filter((item) => {
      const collegeMatch = filterCollegeId
        ? item.collegeId === filterCollegeId
        : true;

      const cycleMatch = filterCycle ? item.ssrCycle === filterCycle : true;
      const statusMatch = filterStatus ? item.status === filterStatus : true;

      const text = `
        ${item.collegeName || ""}
        ${item.ssrTitle || ""}
        ${item.ssrCycle || ""}
        ${item.accreditationType || ""}
        ${item.preparedBy || ""}
        ${item.approvedBy || ""}
        ${item.status || ""}
        ${item.remarks || ""}
      `.toLowerCase();

      return (
        collegeMatch &&
        cycleMatch &&
        statusMatch &&
        text.includes(searchText.toLowerCase())
      );
    });
  }, [records, filterCollegeId, filterCycle, filterStatus, searchText]);

  const cycleOptions = useMemo(() => {
    return [...new Set(records.map((r) => r.ssrCycle).filter(Boolean))];
  }, [records]);

  const stats = useMemo(() => {
    const total = filteredRecords.length;

    const draft = filteredRecords.filter((r) => r.status === "Draft").length;
    const submitted = filteredRecords.filter(
      (r) => r.status === "Submitted" || r.status === "Approved"
    ).length;
    const underReview = filteredRecords.filter(
      (r) => r.status === "Under Review"
    ).length;
    const rejected = filteredRecords.filter((r) => r.status === "Rejected").length;

    const totalScore = filteredRecords.reduce(
      (sum, r) => sum + Number(r.overallScore || 0),
      0
    );

    const avgScore = total ? (totalScore / total).toFixed(2) : "0.00";

    const totalDocuments = filteredRecords.reduce(
      (sum, r) => sum + Number(r.supportingDocuments?.length || 0),
      0
    );

    return {
      total,
      draft,
      submitted,
      underReview,
      rejected,
      avgScore,
      totalDocuments,
    };
  }, [filteredRecords]);

  const clearFilters = () => {
    setFilterCollegeId("");
    setFilterCycle("");
    setFilterStatus("");
    setSearchText("");
    fetchRecords();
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
          .map((header) => `"${String(row[header] ?? "").replace(/"/g, '""')}"`)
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
    const rows = filteredRecords.map((item) => ({
      College: item.collegeName || "",
      SSRTitle: item.ssrTitle || "",
      Cycle: item.ssrCycle || "",
      AccreditationType: item.accreditationType || "",
      PreparedBy: item.preparedBy || "",
      ApprovedBy: item.approvedBy || "",
      Status: item.status || "",
      SubmissionDate: item.submissionDate || "",
      OverallScore: item.overallScore || 0,
      Documents: item.supportingDocuments?.length || 0,
      Remarks: item.remarks || "",
    }));

    exportToCSV("SSR_Records", rows);
  };

  return (
    <div className="container-fluid">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">IQAC & Accreditation</li>
          <li className="breadcrumb-item active">SSR Data Manager</li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>SSR Data Manager</u>
                </div>
              </div>

              <div className="card-body">
                <form onSubmit={saveRecord}>
                  <div className="row mb-3">
                    <div className="col-md-3">
                      <select
                        className="form-control defineDrop"
                        value={form.collegeId}
                        onChange={handleCollegeChange}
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
                      <input
                        className="form-control"
                        placeholder="SSR Title"
                        value={form.ssrTitle}
                        onChange={(e) =>
                          setForm({ ...form, ssrTitle: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        className="form-control"
                        placeholder="Cycle 1 / Cycle 2"
                        value={form.ssrCycle}
                        onChange={(e) =>
                          setForm({ ...form, ssrCycle: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <select
                        className="form-control defineDrop"
                        value={form.accreditationType}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            accreditationType: e.target.value,
                          })
                        }
                      >
                        <option>NAAC</option>
                        <option>NBA</option>
                        <option>Autonomous</option>
                      </select>
                    </div>

                    <div className="col-md-2">
                      <select
                        className="form-control defineDrop"
                        value={form.status}
                        onChange={(e) =>
                          setForm({ ...form, status: e.target.value })
                        }
                      >
                        <option>Draft</option>
                        <option>Under Review</option>
                        <option>Submitted</option>
                        <option>Approved</option>
                        <option>Rejected</option>
                      </select>
                    </div>
                  </div>

                  <div className="row mb-3">
                    <div className="col-md-2">
                      <input
                        className="form-control"
                        placeholder="Prepared By"
                        value={form.preparedBy}
                        onChange={(e) =>
                          setForm({ ...form, preparedBy: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        className="form-control"
                        placeholder="Approved By"
                        value={form.approvedBy}
                        onChange={(e) =>
                          setForm({ ...form, approvedBy: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        type="date"
                        className="form-control"
                        value={form.submissionDate}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            submissionDate: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        type="number"
                        className="form-control"
                        placeholder="Overall Score"
                        value={form.overallScore}
                        onChange={(e) =>
                          setForm({ ...form, overallScore: e.target.value })
                        }
                      />
                    </div>

                    <div className="col-md-2">
                      <button type="submit" className="btn btn-success w-100">
                        {editingId ? "Update" : "Save"}
                      </button>
                    </div>

                    <div className="col-md-2">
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
                    <div className="col-md-12">
                      <input
                        className="form-control"
                        placeholder="Remarks"
                        value={form.remarks}
                        onChange={(e) =>
                          setForm({ ...form, remarks: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="row mb-4">
                    <div className="col-md-12">
                      <div className="card">
                        <div className="card-header">
                          <div className="card-title">
                            <u>Criteria-wise SSR Score</u>
                          </div>
                        </div>

                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>Criteria</th>
                                  <th>Name</th>
                                  <th>Weightage</th>
                                  <th>Score</th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                </tr>
                              </thead>

                              <tbody>
                                {form.criteriaSections.map((item, index) => (
                                  <tr key={item.criteriaNo}>
                                    <td>Criteria {item.criteriaNo}</td>
                                    <td>{item.criteriaName}</td>
                                    <td>
                                      <input
                                        type="number"
                                        className="form-control"
                                        value={item.weightage}
                                        onChange={(e) =>
                                          updateCriteria(
                                            index,
                                            "weightage",
                                            e.target.value
                                          )
                                        }
                                      />
                                    </td>
                                    <td>
                                      <input
                                        type="number"
                                        className="form-control"
                                        value={item.score}
                                        onChange={(e) =>
                                          updateCriteria(
                                            index,
                                            "score",
                                            e.target.value
                                          )
                                        }
                                      />
                                    </td>
                                    <td>
                                      <select
                                        className="form-control"
                                        value={item.status}
                                        onChange={(e) =>
                                          updateCriteria(
                                            index,
                                            "status",
                                            e.target.value
                                          )
                                        }
                                      >
                                        <option>Pending</option>
                                        <option>In Progress</option>
                                        <option>Completed</option>
                                        <option>Verified</option>
                                      </select>
                                    </td>
                                    <td>
                                      <input
                                        className="form-control"
                                        value={item.remarks}
                                        onChange={(e) =>
                                          updateCriteria(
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

                  <div className="row mb-4">
                    <div className="col-md-12">
                      <div className="card">
                        <div className="card-header d-flex justify-content-between align-items-center">
                          <div className="card-title">
                            <u>Supporting Documents</u>
                          </div>

                          <button
                            type="button"
                            className="btn btn-primary btn-sm defineButton"
                            onClick={addDocument}
                          >
                            Add Document
                          </button>
                        </div>

                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>Document Title</th>
                                  <th>Criteria</th>
                                  <th>Type</th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                  <th>Action</th>
                                </tr>
                              </thead>

                              <tbody>
                                {form.supportingDocuments.length === 0 ? (
                                  <tr>
                                    <td colSpan="6" className="text-center">
                                      No document added
                                    </td>
                                  </tr>
                                ) : (
                                  form.supportingDocuments.map((item, index) => (
                                    <tr key={index}>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={item.title}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "title",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                      <td>
                                        <select
                                          className="form-control"
                                          value={item.criteriaNo}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "criteriaNo",
                                              e.target.value
                                            )
                                          }
                                        >
                                          <option value="">Select</option>
                                          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                                            <option key={n} value={n}>
                                              Criteria {n}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={item.documentType}
                                          onChange={(e) =>
                                            updateDocument(
                                              index,
                                              "documentType",
                                              e.target.value
                                            )
                                          }
                                        />
                                      </td>
                                      <td>
                                        <select
                                          className="form-control"
                                          value={item.status}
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
                                          <option>Verified</option>
                                          <option>Approved</option>
                                          <option>Rejected</option>
                                        </select>
                                      </td>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={item.remarks}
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
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() => removeDocument(index)}
                                        >
                                          Remove
                                        </button>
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

                <div className="row mb-3">
                  <div className="col-md-3">
                    <select
                      className="form-control defineDrop"
                      value={filterCollegeId}
                      onChange={(e) => setFilterCollegeId(e.target.value)}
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
                      value={filterCycle}
                      onChange={(e) => setFilterCycle(e.target.value)}
                    >
                      <option value="">All Cycles</option>
                      {cycleOptions.map((cycle) => (
                        <option key={cycle} value={cycle}>
                          {cycle}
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
                      <option>Draft</option>
                      <option>Under Review</option>
                      <option>Submitted</option>
                      <option>Approved</option>
                      <option>Rejected</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <input
                      className="form-control"
                      placeholder="Search SSR"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                  </div>

                  <div className="col-md-1">
                    <button className="btn btn-secondary w-100" onClick={clearFilters}>
                      Clear
                    </button>
                  </div>

                  <div className="col-md-1">
                    <button className="btn btn-success w-100" onClick={exportRecords}>
                      Export
                    </button>
                  </div>
                </div>

                {loading ? (
                  <div className="alert alert-info">Loading SSR records...</div>
                ) : (
                  <>
                    <div className="row mb-4">
                      <div className="col-md-2">
                        <div className="alert alert-info mb-0">
                          <b>Total SSR:</b> {stats.total}
                          <br />
                          <small>SSR records</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-success mb-0">
                          <b>Submitted:</b> {stats.submitted}
                          <br />
                          <small>Submitted/Approved</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-warning mb-0">
                          <b>Under Review:</b> {stats.underReview}
                          <br />
                          <small>Review pending</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-danger mb-0">
                          <b>Draft:</b> {stats.draft}
                          <br />
                          <small>Draft reports</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-primary mb-0">
                          <b>Avg Score:</b> {stats.avgScore}
                          <br />
                          <small>SSR score average</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-success mb-0">
                          <b>Documents:</b> {stats.totalDocuments}
                          <br />
                          <small>Supporting proofs</small>
                        </div>
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Saved SSR Records</u>
                            </div>
                          </div>

                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>SSR</th>
                                    <th>Cycle</th>
                                    <th>Type</th>
                                    <th>Score</th>
                                    <th>Status</th>
                                    <th>Submission Date</th>
                                    <th>Action</th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {filteredRecords.length === 0 ? (
                                    <tr>
                                      <td colSpan="8" className="text-center">
                                        No SSR records found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRecords.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.collegeName}</td>
                                        <td>{item.ssrTitle}</td>
                                        <td>{item.ssrCycle}</td>
                                        <td>{item.accreditationType}</td>
                                        <td>{item.overallScore || 0}</td>
                                        <td>{item.status}</td>
                                        <td>{item.submissionDate || "-"}</td>
                                        <td>
                                          <button
                                            className="btn btn-primary btn-sm mr-1"
                                            onClick={() => editRecord(item)}
                                          >
                                            Edit
                                          </button>

                                          <button
                                            className="btn btn-danger btn-sm"
                                            onClick={() => deleteRecord(item.id)}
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
    </div>
  );
};
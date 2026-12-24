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

export const AqarManagement = () => {
  const [colleges, setColleges] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");

  const defaultCriteriaData = [
    { criteriaNo: 1, criteriaName: "Curricular Aspects", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 2, criteriaName: "Teaching-Learning & Evaluation", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 3, criteriaName: "Research, Innovations & Extension", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 4, criteriaName: "Infrastructure & Learning Resources", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 5, criteriaName: "Student Support & Progression", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 6, criteriaName: "Governance, Leadership & Management", progress: "", status: "Pending", remarks: "" },
    { criteriaNo: 7, criteriaName: "Institutional Values & Best Practices", progress: "", status: "Pending", remarks: "" },
  ];

  const [form, setForm] = useState({
    collegeId: "",
    collegeName: "",
    academicYear: "",
    aqarTitle: "",
    coordinatorName: "",
    submissionStatus: "Draft",
    submissionDate: "",
    overallProgress: "",
    remarks: "",
    criteriaData: defaultCriteriaData,
    evidenceList: [],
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
      const snap = await getDocs(collection(db, "iqac_aqar"));
      setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (error) {
      console.error(error);
      alert("Failed to load AQAR records");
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
    const updated = [...form.criteriaData];
    updated[index][field] = value;

    const total = updated.reduce((sum, item) => sum + Number(item.progress || 0), 0);
    const avg = updated.length ? Math.round(total / updated.length) : 0;

    setForm({
      ...form,
      criteriaData: updated,
      overallProgress: avg,
    });
  };

  const addEvidence = () => {
    setForm({
      ...form,
      evidenceList: [
        ...form.evidenceList,
        {
          title: "",
          criteriaNo: "",
          status: "Pending",
          remarks: "",
        },
      ],
    });
  };

  const updateEvidence = (index, field, value) => {
    const updated = [...form.evidenceList];
    updated[index][field] = value;
    setForm({ ...form, evidenceList: updated });
  };

  const removeEvidence = (index) => {
    const updated = [...form.evidenceList];
    updated.splice(index, 1);
    setForm({ ...form, evidenceList: updated });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      collegeId: "",
      collegeName: "",
      academicYear: "",
      aqarTitle: "",
      coordinatorName: "",
      submissionStatus: "Draft",
      submissionDate: "",
      overallProgress: "",
      remarks: "",
      criteriaData: defaultCriteriaData,
      evidenceList: [],
    });
  };

  const saveRecord = async (e) => {
    e.preventDefault();

    if (!form.collegeId || !form.academicYear || !form.aqarTitle) {
      alert("Please select college, academic year and AQAR title");
      return;
    }

    try {
      setLoading(true);

      const payload = {
        ...form,
        overallProgress: Number(form.overallProgress || 0),
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        await updateDoc(doc(db, "iqac_aqar", editingId), payload);
        alert("AQAR updated successfully");
      } else {
        await addDoc(collection(db, "iqac_aqar"), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        alert("AQAR saved successfully");
      }

      resetForm();
      fetchRecords();
    } catch (error) {
      console.error(error);
      alert("Failed to save AQAR");
    } finally {
      setLoading(false);
    }
  };

  const editRecord = (item) => {
    setEditingId(item.id);

    setForm({
      collegeId: item.collegeId || "",
      collegeName: item.collegeName || "",
      academicYear: item.academicYear || "",
      aqarTitle: item.aqarTitle || "",
      coordinatorName: item.coordinatorName || "",
      submissionStatus: item.submissionStatus || "Draft",
      submissionDate: item.submissionDate || "",
      overallProgress: item.overallProgress || "",
      remarks: item.remarks || "",
      criteriaData: item.criteriaData || defaultCriteriaData,
      evidenceList: item.evidenceList || [],
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteRecord = async (id) => {
    if (!window.confirm("Delete this AQAR record?")) return;

    try {
      setLoading(true);
      await deleteDoc(doc(db, "iqac_aqar", id));
      alert("AQAR deleted successfully");
      fetchRecords();
    } catch (error) {
      console.error(error);
      alert("Failed to delete AQAR");
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    return records.filter((item) => {
      const collegeMatch = filterCollegeId ? item.collegeId === filterCollegeId : true;
      const yearMatch = filterYear ? item.academicYear === filterYear : true;
      const statusMatch = filterStatus ? item.submissionStatus === filterStatus : true;

      const text = `
        ${item.collegeName || ""}
        ${item.academicYear || ""}
        ${item.aqarTitle || ""}
        ${item.coordinatorName || ""}
        ${item.submissionStatus || ""}
        ${item.remarks || ""}
      `.toLowerCase();

      return collegeMatch && yearMatch && statusMatch && text.includes(searchText.toLowerCase());
    });
  }, [records, filterCollegeId, filterYear, filterStatus, searchText]);

  const yearOptions = useMemo(() => {
    return [...new Set(records.map((r) => r.academicYear).filter(Boolean))];
  }, [records]);

  const stats = useMemo(() => {
    const total = filteredRecords.length;
    const draft = filteredRecords.filter((r) => r.submissionStatus === "Draft").length;
    const submitted = filteredRecords.filter(
      (r) => r.submissionStatus === "Submitted" || r.submissionStatus === "Approved"
    ).length;
    const underReview = filteredRecords.filter((r) => r.submissionStatus === "Under Review").length;
    const rejected = filteredRecords.filter((r) => r.submissionStatus === "Rejected").length;

    const avgProgress = total
      ? (
          filteredRecords.reduce((sum, r) => sum + Number(r.overallProgress || 0), 0) / total
        ).toFixed(2)
      : "0.00";

    const totalEvidence = filteredRecords.reduce(
      (sum, r) => sum + Number(r.evidenceList?.length || 0),
      0
    );

    return {
      total,
      draft,
      submitted,
      underReview,
      rejected,
      avgProgress,
      totalEvidence,
    };
  }, [filteredRecords]);

  const clearFilters = () => {
    setFilterCollegeId("");
    setFilterYear("");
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
      AcademicYear: item.academicYear || "",
      AQARTitle: item.aqarTitle || "",
      Coordinator: item.coordinatorName || "",
      Status: item.submissionStatus || "",
      SubmissionDate: item.submissionDate || "",
      OverallProgress: `${item.overallProgress || 0}%`,
      EvidenceCount: item.evidenceList?.length || 0,
      Remarks: item.remarks || "",
    }));

    exportToCSV("AQAR_Records", rows);
  };

  return (
    <div className="container-fluid">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">IQAC & Accreditation</li>
          <li className="breadcrumb-item active">AQAR Management</li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>AQAR Management</u>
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

                    <div className="col-md-2">
                      <input
                        className="form-control"
                        placeholder="Academic Year"
                        value={form.academicYear}
                        onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                      />
                    </div>

                    <div className="col-md-3">
                      <input
                        className="form-control"
                        placeholder="AQAR Title"
                        value={form.aqarTitle}
                        onChange={(e) => setForm({ ...form, aqarTitle: e.target.value })}
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        className="form-control"
                        placeholder="Coordinator Name"
                        value={form.coordinatorName}
                        onChange={(e) => setForm({ ...form, coordinatorName: e.target.value })}
                      />
                    </div>

                    <div className="col-md-2">
                      <select
                        className="form-control defineDrop"
                        value={form.submissionStatus}
                        onChange={(e) => setForm({ ...form, submissionStatus: e.target.value })}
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
                        type="date"
                        className="form-control"
                        value={form.submissionDate}
                        onChange={(e) => setForm({ ...form, submissionDate: e.target.value })}
                      />
                    </div>

                    <div className="col-md-2">
                      <input
                        type="number"
                        className="form-control"
                        placeholder="Overall Progress %"
                        value={form.overallProgress}
                        onChange={(e) => setForm({ ...form, overallProgress: e.target.value })}
                      />
                    </div>

                    <div className="col-md-6">
                      <input
                        className="form-control"
                        placeholder="Remarks"
                        value={form.remarks}
                        onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                      />
                    </div>

                    <div className="col-md-1">
                      <button type="submit" className="btn btn-success w-100">
                        {editingId ? "Update" : "Save"}
                      </button>
                    </div>

                    <div className="col-md-1">
                      <button type="button" className="btn btn-secondary w-100" onClick={resetForm}>
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="row mb-4">
                    <div className="col-md-12">
                      <div className="card">
                        <div className="card-header">
                          <div className="card-title">
                            <u>Criteria-wise AQAR Progress</u>
                          </div>
                        </div>

                        <div className="card-body">
                          <div className="table-responsive">
                            <table className="table table-bordered table-hover">
                              <thead>
                                <tr>
                                  <th>Criteria</th>
                                  <th>Name</th>
                                  <th>Progress %</th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                </tr>
                              </thead>

                              <tbody>
                                {form.criteriaData.map((item, index) => (
                                  <tr key={item.criteriaNo}>
                                    <td>Criteria {item.criteriaNo}</td>
                                    <td>{item.criteriaName}</td>
                                    <td>
                                      <input
                                        type="number"
                                        className="form-control"
                                        value={item.progress}
                                        onChange={(e) =>
                                          updateCriteria(index, "progress", e.target.value)
                                        }
                                      />
                                    </td>
                                    <td>
                                      <select
                                        className="form-control"
                                        value={item.status}
                                        onChange={(e) =>
                                          updateCriteria(index, "status", e.target.value)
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
                                          updateCriteria(index, "remarks", e.target.value)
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
                            <u>Evidence Checklist</u>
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
                                  <th>Evidence Title</th>
                                  <th>Criteria</th>
                                  <th>Status</th>
                                  <th>Remarks</th>
                                  <th>Action</th>
                                </tr>
                              </thead>

                              <tbody>
                                {form.evidenceList.length === 0 ? (
                                  <tr>
                                    <td colSpan="5" className="text-center">
                                      No evidence added
                                    </td>
                                  </tr>
                                ) : (
                                  form.evidenceList.map((item, index) => (
                                    <tr key={index}>
                                      <td>
                                        <input
                                          className="form-control"
                                          value={item.title}
                                          onChange={(e) =>
                                            updateEvidence(index, "title", e.target.value)
                                          }
                                        />
                                      </td>
                                      <td>
                                        <select
                                          className="form-control"
                                          value={item.criteriaNo}
                                          onChange={(e) =>
                                            updateEvidence(index, "criteriaNo", e.target.value)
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
                                        <select
                                          className="form-control"
                                          value={item.status}
                                          onChange={(e) =>
                                            updateEvidence(index, "status", e.target.value)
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
                                            updateEvidence(index, "remarks", e.target.value)
                                          }
                                        />
                                      </td>
                                      <td>
                                        <button
                                          type="button"
                                          className="btn btn-danger btn-sm"
                                          onClick={() => removeEvidence(index)}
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
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                    >
                      <option value="">All Years</option>
                      {yearOptions.map((year) => (
                        <option key={year} value={year}>
                          {year}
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
                      placeholder="Search AQAR"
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
                  <div className="alert alert-info">Loading AQAR records...</div>
                ) : (
                  <>
                    <div className="row mb-4">
                      <div className="col-md-2">
                        <div className="alert alert-info mb-0">
                          <b>Total AQAR:</b> {stats.total}
                          <br />
                          <small>Annual reports</small>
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
                          <b>Avg Progress:</b> {stats.avgProgress}%
                          <br />
                          <small>Overall AQAR progress</small>
                        </div>
                      </div>

                      <div className="col-md-2">
                        <div className="alert alert-success mb-0">
                          <b>Evidence:</b> {stats.totalEvidence}
                          <br />
                          <small>Linked proofs</small>
                        </div>
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Saved AQAR Records</u>
                            </div>
                          </div>

                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>AQAR</th>
                                    <th>Year</th>
                                    <th>Coordinator</th>
                                    <th>Progress</th>
                                    <th>Status</th>
                                    <th>Submission Date</th>
                                    <th>Action</th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {filteredRecords.length === 0 ? (
                                    <tr>
                                      <td colSpan="8" className="text-center">
                                        No AQAR records found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRecords.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.collegeName}</td>
                                        <td>{item.aqarTitle}</td>
                                        <td>{item.academicYear}</td>
                                        <td>{item.coordinatorName || "-"}</td>
                                        <td>{item.overallProgress || 0}%</td>
                                        <td>{item.submissionStatus}</td>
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
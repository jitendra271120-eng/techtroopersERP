import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  getDoc,
  doc,
  query,
  where,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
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
export const IqacDashboard = () => {
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport,
  } = usePagePermissions();
  const isSuperAdmin = normalizeRole(activeRole) === "superadmin";
  const [currentERPUser, setCurrentERPUser] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [colleges, setColleges] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [aqar, setAqar] = useState([]);
  const [ssr, setSsr] = useState([]);
  const [actionPlans, setActionPlans] = useState([]);
  const [filterCollegeId, setFilterCollegeId] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(false);
  const getCollegeName = (college) => {
    return college?.name || college?.collegeName || college?.college_name || "";
  };
  const getTodayDate = () => {
    return new Date().toISOString().split("T")[0];
  };
  const clearRoleScopedData = () => {
    setColleges([]);
    setCriteria([]);
    setMeetings([]);
    setDocuments([]);
    setAqar([]);
    setSsr([]);
    setActionPlans([]);
    setScopedCollegeId("");
    setFilterCollegeId("");
    setFilterType("");
    setFilterDate("");
    setSearchText("");
  };
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setCurrentUserLoading(true);
      setScopeError("");
      if (!firebaseUser) {
        setCurrentERPUser(null);
        setScopeError("Please login to ERP to access IQAC Dashboard.");
        setCurrentUserLoading(false);
        return;
      }
      try {
        let userData = null;
        const direct = await getDoc(doc(db, "users", firebaseUser.uid));
        if (direct.exists()) {
          userData = { id: direct.id, ...direct.data() };
        } else if (firebaseUser.email) {
          const snap = await getDocs(
            query(
              collection(db, "users"),
              where("email", "==", firebaseUser.email)
            )
          );
          if (!snap.empty) {
            userData = { id: snap.docs[0].id, ...snap.docs[0].data() };
          }
        }
        if (!userData) {
          setScopeError("ERP user profile not found for the logged-in account.");
        }
        setCurrentERPUser(userData);
      } catch (error) {
        console.error("IQAC Dashboard ERP user error:", error);
        setCurrentERPUser(null);
        setScopeError("Unable to determine logged-in ERP user's college.");
      } finally {
        setCurrentUserLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);
  const resolveOwnCollege = async (profile = currentERPUser) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string" ? profile.college : "") ||
      profile?.collegeName ||
      "";
    if (!collegeKey) return null;
    try {
      const direct = await getDoc(doc(db, "colleges", String(collegeKey)));
      if (direct.exists()) {
        return { id: direct.id, ...direct.data() };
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
          query(collection(db, "colleges"), where(field, "==", collegeKey))
        );
        if (!snap.empty) {
          return { id: snap.docs[0].id, ...snap.docs[0].data() };
        }
      } catch (error) {
        console.warn(`College lookup failed for ${field}:`, error);
      }
    }
    return null;
  };
  const canAccessCollege = (collegeId, explicitScopedCollegeId = "") => {
    if (isSuperAdmin) return true;
    const allowedCollegeId =
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId && clean(collegeId) === clean(allowedCollegeId)
    );
  };
  const fetchColleges = async () => {
    try {
      if (!isSuperAdmin) return [];
      const snap = await getDocs(collection(db, "colleges"));
      const data = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => getCollegeName(a).localeCompare(getCollegeName(b)));
      setColleges(data);
      return data;
    } catch (error) {
      console.error("College fetch error:", error);
      alert("Failed to load colleges");
      setColleges([]);
      return [];
    }
  };
  const fetchCollectionData = async (
    collectionName,
    collegeId = "",
    explicitScopedCollegeId = ""
  ) => {
    try {
      if (collegeId && !canAccessCollege(collegeId, explicitScopedCollegeId)) {
        return [];
      }
      let snap;
      if (collegeId) {
        snap = await getDocs(
          query(
            collection(db, collectionName),
            where("collegeId", "==", collegeId)
          )
        );
      } else if (isSuperAdmin) {
        snap = await getDocs(collection(db, collectionName));
      } else {
        return [];
      }
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (error) {
      console.warn(`${collectionName} not found`, error);
      return [];
    }
  };
  const fetchDashboardData = async (
    collegeId = isSuperAdmin ? "" : scopedCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (!canView) return;
    if (collegeId && !canAccessCollege(collegeId, explicitScopedCollegeId)) {
      return;
    }
    try {
      setLoading(true);
      const [
        criteriaSnap,
        meetingSnap,
        documentSnap,
        aqarSnap,
        ssrSnap,
        actionSnap,
      ] = await Promise.all([
        fetchCollectionData("iqac_criteria", collegeId, explicitScopedCollegeId),
        fetchCollectionData("iqac_meetings", collegeId, explicitScopedCollegeId),
        fetchCollectionData("iqac_documents", collegeId, explicitScopedCollegeId),
        fetchCollectionData("iqac_aqar", collegeId, explicitScopedCollegeId),
        fetchCollectionData("iqac_ssr", collegeId, explicitScopedCollegeId),
        fetchCollectionData("iqac_action_plans", collegeId, explicitScopedCollegeId),
      ]);
      setCriteria(criteriaSnap);
      setMeetings(meetingSnap);
      setDocuments(documentSnap);
      setAqar(aqarSnap);
      setSsr(ssrSnap);
      setActionPlans(actionSnap);
    } catch (error) {
      console.error("IQAC dashboard fetch error:", error);
      alert("Failed to load IQAC dashboard data");
    } finally {
      setLoading(false);
    }
  };
  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");
      if (isSuperAdmin) {
        setScopedCollegeId("");
        setFilterCollegeId("");
        await Promise.all([fetchColleges(), fetchDashboardData("", "")]);
        return;
      }
      const ownCollege = await resolveOwnCollege(currentERPUser);
      if (!ownCollege) {
        setScopeError("No valid college is assigned to your ERP user account.");
        return;
      }
      setScopedCollegeId(ownCollege.id);
      setColleges([ownCollege]);
      setFilterCollegeId(ownCollege.id);
      await fetchDashboardData(ownCollege.id, ownCollege.id);
    } catch (error) {
      console.error("IQAC Dashboard scope error:", error);
      setScopeError(error.message || "Unable to prepare IQAC Dashboard access.");
    } finally {
      setRoleScopeLoading(false);
    }
  };
  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;
    clearRoleScopedData();
    if (!canView || !currentERPUser) return;
    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    currentERPUser?.id,
  ]);
  const isCommonMatched = (item) => {
    const collegeMatch = filterCollegeId
      ? item.collegeId === filterCollegeId
      : true;
    const typeMatch = filterType
      ? item.accreditationType === filterType ||
        item.reportType === filterType ||
        item.type === filterType
      : true;
    const dateValue =
      item.meetingDate ||
      item.submissionDate ||
      item.targetDate ||
      item.createdDate ||
      item.date ||
      "";
    const dateMatch = filterDate ? dateValue === filterDate : true;
    const text = `
      ${item.collegeName || ""}
      ${item.criteriaName || ""}
      ${item.criteriaNo || ""}
      ${item.coordinatorName || ""}
      ${item.documentTitle || ""}
      ${item.documentType || ""}
      ${item.meetingTitle || ""}
      ${item.aqarTitle || ""}
      ${item.ssrTitle || ""}
      ${item.actionTitle || ""}
      ${item.assignedToName || ""}
      ${item.status || ""}
      ${item.submissionStatus || ""}
      ${item.remarks || ""}
    `.toLowerCase();
    return (
      collegeMatch &&
      typeMatch &&
      dateMatch &&
      text.includes(searchText.toLowerCase())
    );
  };
  const filteredCriteria = useMemo(() => {
    return criteria.filter(isCommonMatched);
  }, [criteria, filterCollegeId, filterType, filterDate, searchText]);
  const filteredMeetings = useMemo(() => {
    return meetings.filter(isCommonMatched);
  }, [meetings, filterCollegeId, filterType, filterDate, searchText]);
  const filteredDocuments = useMemo(() => {
    return documents.filter(isCommonMatched);
  }, [documents, filterCollegeId, filterType, filterDate, searchText]);
  const filteredAqar = useMemo(() => {
    return aqar.filter(isCommonMatched);
  }, [aqar, filterCollegeId, filterType, filterDate, searchText]);
  const filteredSsr = useMemo(() => {
    return ssr.filter(isCommonMatched);
  }, [ssr, filterCollegeId, filterType, filterDate, searchText]);
  const filteredActionPlans = useMemo(() => {
    return actionPlans.filter(isCommonMatched);
  }, [actionPlans, filterCollegeId, filterType, filterDate, searchText]);
  const stats = useMemo(() => {
    const completedCriteria = filteredCriteria.filter(
      (c) =>
        c.status === "Completed" ||
        c.status === "Verified" ||
        c.status === "Approved"
    ).length;
    const pendingCriteria = filteredCriteria.filter(
      (c) => !c.status || c.status === "Pending"
    ).length;
    const verifiedDocuments = filteredDocuments.filter(
      (d) =>
        d.status === "Verified" ||
        d.status === "Approved" ||
        d.status === "Submitted"
    ).length;
    const pendingDocuments = filteredDocuments.filter(
      (d) => !d.status || d.status === "Pending"
    ).length;
    const completedMeetings = filteredMeetings.filter(
      (m) => m.status === "Completed"
    ).length;
    const pendingActions = filteredActionPlans.filter(
      (a) => !a.status || a.status === "Pending"
    ).length;
    const completedActions = filteredActionPlans.filter(
      (a) => a.status === "Completed" || a.status === "Closed"
    ).length;
    const submittedAqar = filteredAqar.filter(
      (a) =>
        a.submissionStatus === "Submitted" ||
        a.submissionStatus === "Approved" ||
        a.status === "Submitted" ||
        a.status === "Approved"
    ).length;
    const submittedSsr = filteredSsr.filter(
      (s) => s.status === "Submitted" || s.status === "Approved"
    ).length;
    const totalWork =
      filteredCriteria.length +
      filteredDocuments.length +
      filteredActionPlans.length +
      filteredAqar.length +
      filteredSsr.length;
    const completedWork =
      completedCriteria +
      verifiedDocuments +
      completedActions +
      submittedAqar +
      submittedSsr;
    const readiness = totalWork
      ? ((completedWork / totalWork) * 100).toFixed(2)
      : "0.00";
    return {
      totalCriteria: filteredCriteria.length,
      completedCriteria,
      pendingCriteria,
      totalDocuments: filteredDocuments.length,
      verifiedDocuments,
      pendingDocuments,
      totalMeetings: filteredMeetings.length,
      completedMeetings,
      totalActions: filteredActionPlans.length,
      pendingActions,
      completedActions,
      totalAqar: filteredAqar.length,
      submittedAqar,
      totalSsr: filteredSsr.length,
      submittedSsr,
      readiness,
    };
  }, [
    filteredCriteria,
    filteredDocuments,
    filteredMeetings,
    filteredActionPlans,
    filteredAqar,
    filteredSsr,
  ]);
  const criteriaSummary = useMemo(() => {
    const names = [
      "Curricular Aspects",
      "Teaching-Learning & Evaluation",
      "Research, Innovations & Extension",
      "Infrastructure & Learning Resources",
      "Student Support & Progression",
      "Governance, Leadership & Management",
      "Institutional Values & Best Practices",
    ];
    return names.map((name, index) => {
      const found = filteredCriteria.find(
        (c) =>
          Number(c.criteriaNo) === index + 1 ||
          c.criteriaName === name ||
          c.title === name
      );
      return {
        criteriaNo: index + 1,
        criteriaName: name,
        coordinatorName: found?.coordinatorName || found?.coordinator || "-",
        progress: found?.progress || 0,
        status: found?.status || "Pending",
      };
    });
  }, [filteredCriteria]);
  const recentDocuments = useMemo(() => {
    return filteredDocuments.slice(0, 6);
  }, [filteredDocuments]);
  const recentMeetings = useMemo(() => {
    return filteredMeetings.slice(0, 6);
  }, [filteredMeetings]);
  const recentActions = useMemo(() => {
    return filteredActionPlans.slice(0, 6);
  }, [filteredActionPlans]);
  const clearFilters = async () => {
    const collegeId = isSuperAdmin ? "" : scopedCollegeId;
    setFilterCollegeId(collegeId);
    setFilterType("");
    setFilterDate("");
    setSearchText("");
    await fetchDashboardData(
      isSuperAdmin ? "" : scopedCollegeId,
      scopedCollegeId
    );
  };
  const exportToCSV = (title, rows) => {
    if (!canExport) {
      alert("You do not have Export permission.");
      return;
    }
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
  const exportDashboardSummary = () => {
    const rows = [
      {
        Title: "Total Criteria",
        Value: stats.totalCriteria,
        Details: `Completed: ${stats.completedCriteria}, Pending: ${stats.pendingCriteria}`,
      },
      {
        Title: "Total Documents",
        Value: stats.totalDocuments,
        Details: `Verified: ${stats.verifiedDocuments}, Pending: ${stats.pendingDocuments}`,
      },
      {
        Title: "IQAC Meetings",
        Value: stats.totalMeetings,
        Details: `Completed: ${stats.completedMeetings}`,
      },
      {
        Title: "Action Plans",
        Value: stats.totalActions,
        Details: `Completed: ${stats.completedActions}, Pending: ${stats.pendingActions}`,
      },
      {
        Title: "AQAR Records",
        Value: stats.totalAqar,
        Details: `Submitted: ${stats.submittedAqar}`,
      },
      {
        Title: "SSR Records",
        Value: stats.totalSsr,
        Details: `Submitted: ${stats.submittedSsr}`,
      },
      {
        Title: "Overall Readiness",
        Value: `${stats.readiness}%`,
        Details: "IQAC accreditation readiness",
      },
    ];
    exportToCSV("IQAC_Dashboard_Summary", rows);
  };
  const exportCriteriaSummary = () => {
    const rows = criteriaSummary.map((item) => ({
      Criteria: `Criteria ${item.criteriaNo}`,
      Name: item.criteriaName,
      Coordinator: item.coordinatorName,
      Progress: `${item.progress}%`,
      Status: item.status,
    }));
    exportToCSV("IQAC_Criteria_Summary", rows);
  };
  if (permissionLoading || currentUserLoading || roleScopeLoading) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading IQAC Dashboard...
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
            <li className="breadcrumb-item">IQAC & Accreditation</li>
            <li className="breadcrumb-item active">IQAC Dashboard</li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for IQAC Dashboard.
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
    );
  }
  return (
    <div className="container-fluid iqac-dashboard-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">IQAC & Accreditation</li>
          <li className="breadcrumb-item active">IQAC Dashboard</li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-warning">{scopeError}</div>
        )}
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>IQAC Dashboard Manager</u>
                </div>
              </div>
              <div className="card-body">
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    {isSuperAdmin ? (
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
                    ) : (
                      <input
                        className="form-control"
                        readOnly
                        value={
                          getCollegeName(
                            colleges.find((college) => college.id === scopedCollegeId)
                          ) || currentERPUser?.collegeName || ""
                        }
                      />
                    )}
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <select
                      className="form-control defineDrop"
                      value={filterType}
                      onChange={(e) => setFilterType(e.target.value)}
                    >
                      <option value="">All Types</option>
                      <option value="NAAC">NAAC</option>
                      <option value="NBA">NBA</option>
                      <option value="AQAR">AQAR</option>
                      <option value="SSR">SSR</option>
                      <option value="IQAC">IQAC</option>
                    </select>
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <input
                      className="form-control"
                      placeholder="Search dashboard"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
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
                      onClick={() =>
                        fetchDashboardData(
                          isSuperAdmin ? "" : scopedCollegeId,
                          scopedCollegeId
                        )
                      }
                      disabled={loading}
                    >
                      ↻
                    </button>
                  </div>
                  <div className="col-12 col-md-1 mb-2">
                    {canExport ? (
                      <button
                        className="btn btn-success w-100"
                        onClick={exportDashboardSummary}
                      >
                        Export
                      </button>
                    ) : (
                      <button
                        className="btn btn-secondary w-100"
                        disabled
                        title="Export permission required"
                      >
                        Export
                      </button>
                    )}
                  </div>
                </div>
                {loading ? (
                  <div className="alert alert-info">
                    Loading IQAC dashboard...
                  </div>
                ) : (
                  <>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>NAAC Readiness:</b> {stats.readiness}%
                          <br />
                          <small>Overall accreditation progress</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Total Criteria:</b> {stats.totalCriteria}
                          <br />
                          <small>Completed: {stats.completedCriteria}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>IQAC Documents:</b> {stats.totalDocuments}
                          <br />
                          <small>Verified: {stats.verifiedDocuments}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>IQAC Meetings:</b> {stats.totalMeetings}
                          <br />
                          <small>Completed: {stats.completedMeetings}</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>Pending Criteria:</b> {stats.pendingCriteria}
                          <br />
                          <small>Need criteria review</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-danger mb-0">
                          <b>Pending Documents:</b> {stats.pendingDocuments}
                          <br />
                          <small>Evidence verification pending</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>AQAR Submitted:</b> {stats.submittedAqar}
                          <br />
                          <small>Total AQAR: {stats.totalAqar}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>SSR Submitted:</b> {stats.submittedSsr}
                          <br />
                          <small>Total SSR: {stats.totalSsr}</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>Action Plans:</b> {stats.totalActions}
                          <br />
                          <small>Completed: {stats.completedActions}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>Pending Actions:</b> {stats.pendingActions}
                          <br />
                          <small>IQAC follow-up required</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>Today:</b> {getTodayDate()}
                          <br />
                          <small>Dashboard reference date</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>System Status:</b> Active
                          <br />
                          <small>IQAC operations running</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-2">
                        <div className="card">
                          <div className="card-header d-flex justify-content-between align-items-center">
                            <div className="card-title">
                              <u>NAAC Criteria Summary</u>
                            </div>
                            {canExport && (
                              <button
                                className="btn btn-sm btn-success"
                                onClick={exportCriteriaSummary}
                              >
                                Export
                              </button>
                            )}
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Criteria</th>
                                    <th>Coordinator</th>
                                    <th>Progress</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {criteriaSummary.length === 0 ? (
                                    <tr>
                                      <td colSpan="4" className="text-center">
                                        No criteria data found
                                      </td>
                                    </tr>
                                  ) : (
                                    criteriaSummary.map((item) => (
                                      <tr key={item.criteriaNo}>
                                        <td>
                                          Criteria {item.criteriaNo}
                                          <br />
                                          <small>{item.criteriaName}</small>
                                        </td>
                                        <td>{item.coordinatorName}</td>
                                        <td>{item.progress || 0}%</td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-md-6 mb-2">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Accreditation Status Summary</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Module</th>
                                    <th>Total</th>
                                    <th>Completed</th>
                                    <th>Pending</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr>
                                    <td>NAAC Criteria</td>
                                    <td>{stats.totalCriteria}</td>
                                    <td>{stats.completedCriteria}</td>
                                    <td>{stats.pendingCriteria}</td>
                                  </tr>
                                  <tr>
                                    <td>Documents</td>
                                    <td>{stats.totalDocuments}</td>
                                    <td>{stats.verifiedDocuments}</td>
                                    <td>{stats.pendingDocuments}</td>
                                  </tr>
                                  <tr>
                                    <td>AQAR</td>
                                    <td>{stats.totalAqar}</td>
                                    <td>{stats.submittedAqar}</td>
                                    <td>{stats.totalAqar - stats.submittedAqar}</td>
                                  </tr>
                                  <tr>
                                    <td>SSR</td>
                                    <td>{stats.totalSsr}</td>
                                    <td>{stats.submittedSsr}</td>
                                    <td>{stats.totalSsr - stats.submittedSsr}</td>
                                  </tr>
                                  <tr>
                                    <td>Action Plans</td>
                                    <td>{stats.totalActions}</td>
                                    <td>{stats.completedActions}</td>
                                    <td>{stats.pendingActions}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                            <div className="mt-3">
                              <b>Overall Readiness</b>
                              <div className="progress mt-2">
                                <div
                                  className="progress-bar"
                                  style={{ width: `${stats.readiness}%` }}
                                >
                                  {stats.readiness}%
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-2">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent IQAC Documents</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Document</th>
                                    <th>Type</th>
                                    <th>Criteria</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentDocuments.length === 0 ? (
                                    <tr>
                                      <td colSpan="4" className="text-center">
                                        No document found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentDocuments.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.documentTitle}</td>
                                        <td>{item.documentType}</td>
                                        <td>
                                          {item.criteriaNo
                                            ? `Criteria ${item.criteriaNo}`
                                            : "-"}
                                        </td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-md-6 mb-2">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent IQAC Meetings</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Meeting</th>
                                    <th>Date</th>
                                    <th>Chairperson</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentMeetings.length === 0 ? (
                                    <tr>
                                      <td colSpan="4" className="text-center">
                                        No meeting found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentMeetings.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.meetingTitle}</td>
                                        <td>{item.meetingDate}</td>
                                        <td>{item.chairpersonName || "-"}</td>
                                        <td>{item.status}</td>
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
                    <div className="row mb-4">
                      <div className="col-12 col-md-12 mb-2">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Recent Action Plans</u>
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
                                    <th>Target Date</th>
                                    <th>Status</th>
                                    <th>Remarks</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {recentActions.length === 0 ? (
                                    <tr>
                                      <td colSpan="6" className="text-center">
                                        No action plan found
                                      </td>
                                    </tr>
                                  ) : (
                                    recentActions.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.collegeName}</td>
                                        <td>{item.actionTitle || item.title}</td>
                                        <td>{item.assignedToName || "-"}</td>
                                        <td>{item.targetDate || "-"}</td>
                                        <td>{item.status}</td>
                                        <td>{item.remarks || "-"}</td>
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
      <style>{`
        .iqac-dashboard-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .iqac-dashboard-page .table {
          min-width: 680px;
        }
        @media (max-width: 767px) {
          .iqac-dashboard-page .btn,
          .iqac-dashboard-page .form-control {
            min-width: 0;
          }
          .iqac-dashboard-page .card-body {
            overflow-wrap: anywhere;
          }
          .iqac-dashboard-page .alert {
            height: 100%;
          }
        }
      `}</style>
    </div>
  );
};
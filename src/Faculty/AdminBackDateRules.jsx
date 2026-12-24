import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  collection,
  getDocs,
  query,
  where,
  addDoc,
  updateDoc,
  doc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "../firebase/firebase";


export const AdminBackDateRules = () => {

  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);

  const [branches, setBranches] = useState([]);

  const [sessions, setSessions] = useState([]);


  /* ============================================================
     FILTERS
  ============================================================ */

  const [selectedCollege, setSelectedCollege] = useState("");

  const [selectedDepartment, setSelectedDepartment] = useState("");

  const [selectedBranch, setSelectedBranch] = useState("");

  const [selectedSession, setSelectedSession] = useState("");


  /* ============================================================
     RULE
  ============================================================ */

  const [allowedDays, setAllowedDays] = useState("");

  const [existingRuleId, setExistingRuleId] = useState(null);

  const [rulesList, setRulesList] = useState([]);


  /* ============================================================
     UI
  ============================================================ */

  const [loading, setLoading] = useState(false);

  const [loadingRules, setLoadingRules] = useState(false);

  const [searchText, setSearchText] = useState("");

  const [message, setMessage] = useState("");


  /* ============================================================
     INITIAL LOAD
  ============================================================ */

  useEffect(() => {

    fetchColleges();

  }, []);


  /* ============================================================
     FETCH COLLEGES
  ============================================================ */

  const fetchColleges = async () => {

    try {

      const snapshot = await getDocs(
        collection(db, "colleges")
      );


      const data = snapshot.docs.map(
        (item) => ({
          id: item.id,
          ...item.data(),
        })
      );


      data.sort((a, b) =>
        String(
          a.name ||
          a.collegeName ||
          ""
        ).localeCompare(
          String(
            b.name ||
            b.collegeName ||
            ""
          )
        )
      );


      setColleges(data);

    } catch (error) {

      console.error(
        "College fetch error:",
        error
      );

    }

  };


  /* ============================================================
     COLLEGE CHANGE
  ============================================================ */

  const handleCollegeChange = async (value) => {

    setSelectedCollege(value);

    setSelectedDepartment("");

    setSelectedBranch("");

    setSelectedSession("");

    setDepartments([]);

    setBranches([]);

    setSessions([]);

    setRulesList([]);

    setAllowedDays("");

    setExistingRuleId(null);

    setSearchText("");

    setMessage("");


    if (!value) {

      return;

    }


    await fetchDepartments(value);

  };


  /* ============================================================
     FETCH DEPARTMENTS
  ============================================================ */

  const fetchDepartments = async (collegeId) => {

    if (!collegeId) {

      return;

    }


    try {

      const departmentQuery = query(
        collection(db, "departments"),

        where(
          "collegeId",
          "==",
          collegeId
        )
      );


      const snapshot = await getDocs(
        departmentQuery
      );


      const data = snapshot.docs.map(
        (item) => ({
          id: item.id,
          ...item.data(),
        })
      );


      data.sort((a, b) =>
        String(
          a.name ||
          a.departmentName ||
          ""
        ).localeCompare(
          String(
            b.name ||
            b.departmentName ||
            ""
          )
        )
      );


      setDepartments(data);

    } catch (error) {

      console.error(
        "Department fetch error:",
        error
      );

    }

  };


  /* ============================================================
     DEPARTMENT CHANGE
  ============================================================ */

  const handleDepartmentChange = async (value) => {

    setSelectedDepartment(value);

    setSelectedBranch("");

    setSelectedSession("");

    setBranches([]);

    setSessions([]);

    setRulesList([]);

    setAllowedDays("");

    setExistingRuleId(null);

    setSearchText("");

    setMessage("");


    if (!value) {

      return;

    }


    await fetchBranches(value);

  };


  /* ============================================================
     FETCH BRANCHES
  ============================================================ */

  const fetchBranches = async (departmentId) => {

    if (!departmentId) {

      return;

    }


    try {

      const branchQuery = query(
        collection(db, "branches"),

        where(
          "departmentId",
          "==",
          departmentId
        )
      );


      const snapshot = await getDocs(
        branchQuery
      );


      const data = snapshot.docs.map(
        (item) => ({
          id: item.id,
          ...item.data(),
        })
      );


      data.sort((a, b) =>
        String(
          a.name ||
          a.branchName ||
          ""
        ).localeCompare(
          String(
            b.name ||
            b.branchName ||
            ""
          )
        )
      );


      setBranches(data);

    } catch (error) {

      console.error(
        "Branch fetch error:",
        error
      );

    }

  };


  /* ============================================================
     BRANCH CHANGE
  ============================================================ */

  const handleBranchChange = async (value) => {

    setSelectedBranch(value);

    setSelectedSession("");

    setSessions([]);

    setRulesList([]);

    setAllowedDays("");

    setExistingRuleId(null);

    setSearchText("");

    setMessage("");


    if (!value) {

      return;

    }


    await Promise.all([
      fetchSessions(value),
      fetchRules(
        selectedCollege,
        selectedDepartment,
        value
      ),
    ]);

  };


  /* ============================================================
     FETCH SESSIONS
  ============================================================ */

  const fetchSessions = async (branchId) => {

    if (!branchId) {

      return;

    }


    try {

      const sessionQuery = query(
        collection(db, "sessions"),

        where(
          "branchId",
          "==",
          branchId
        )
      );


      const snapshot = await getDocs(
        sessionQuery
      );


      /*
       * Remove duplicate/empty sessions.
       */

      const sessionValues = [
        ...new Set(
          snapshot.docs
            .map((item) =>
              item.data()?.session
            )
            .filter(Boolean)
        ),
      ];


      sessionValues.sort();


      setSessions(
        sessionValues
      );

    } catch (error) {

      console.error(
        "Session fetch error:",
        error
      );

    }

  };


  /* ============================================================
     SESSION CHANGE
  ============================================================ */

  const handleSessionChange = async (value) => {

    setSelectedSession(value);

    setAllowedDays("");

    setExistingRuleId(null);

    setMessage("");


    if (
      selectedCollege &&
      selectedDepartment &&
      selectedBranch
    ) {

      await fetchRules(
        selectedCollege,
        selectedDepartment,
        selectedBranch,
        value
      );

    }


    if (value) {

      await fetchExistingRule(
        selectedCollege,
        selectedDepartment,
        selectedBranch,
        value
      );

    }

  };


  /* ============================================================
     FETCH EXACT RULE
  ============================================================ */

  const fetchExistingRule = async (
    collegeId,
    departmentId,
    branchId,
    session
  ) => {

    if (
      !collegeId ||
      !departmentId ||
      !branchId ||
      !session
    ) {

      setExistingRuleId(null);

      setAllowedDays("");

      return;

    }


    try {

      const ruleQuery = query(
        collection(
          db,
          "attendance_backdate_rules"
        ),

        where(
          "collegeId",
          "==",
          collegeId
        ),

        where(
          "departmentId",
          "==",
          departmentId
        ),

        where(
          "branchId",
          "==",
          branchId
        ),

        where(
          "session",
          "==",
          session
        )
      );


      const snapshot = await getDocs(
        ruleQuery
      );


      if (!snapshot.empty) {

        const documentSnapshot =
          snapshot.docs[0];


        const data =
          documentSnapshot.data();


        setExistingRuleId(
          documentSnapshot.id
        );


        setAllowedDays(
          data.allowedDays ?? ""
        );

      } else {

        setExistingRuleId(null);

        setAllowedDays("");

      }

    } catch (error) {

      console.error(
        "Existing rule fetch error:",
        error
      );

    }

  };


  /* ============================================================
     FETCH RULE LIST
  ============================================================ */

  const fetchRules = async (
    collegeId = selectedCollege,
    departmentId = selectedDepartment,
    branchId = selectedBranch,
    session = ""
  ) => {

    if (
      !collegeId ||
      !departmentId ||
      !branchId
    ) {

      setRulesList([]);

      return;

    }


    try {

      setLoadingRules(true);


      const rulesQuery = query(
        collection(
          db,
          "attendance_backdate_rules"
        ),

        where(
          "collegeId",
          "==",
          collegeId
        ),

        where(
          "departmentId",
          "==",
          departmentId
        ),

        where(
          "branchId",
          "==",
          branchId
        )
      );


      const snapshot = await getDocs(
        rulesQuery
      );


      let list = snapshot.docs.map(
        (item) => ({
          id: item.id,
          ...item.data(),
        })
      );


      /*
       * Optional session filter.
       */

      if (session) {

        list = list.filter(
          (rule) =>
            String(rule.session) ===
            String(session)
        );

      }


      list.sort((a, b) =>
        String(
          a.session || ""
        ).localeCompare(
          String(
            b.session || ""
          )
        )
      );


      setRulesList(list);

    } catch (error) {

      console.error(
        "Rules fetch error:",
        error
      );

    } finally {

      setLoadingRules(false);

    }

  };


  /* ============================================================
     SAVE RULE
  ============================================================ */

  const handleSave = async () => {

    if (!selectedCollege) {

      alert(
        "Please select College."
      );

      return;

    }


    if (!selectedDepartment) {

      alert(
        "Please select Department."
      );

      return;

    }


    if (!selectedBranch) {

      alert(
        "Please select Branch."
      );

      return;

    }


    if (!selectedSession) {

      alert(
        "Please select Session."
      );

      return;

    }


    if (
      allowedDays === ""
    ) {

      alert(
        "Please enter Allowed Days."
      );

      return;

    }


    const days =
      Number(
        allowedDays
      );


    if (
      Number.isNaN(days) ||
      days < 0
    ) {

      alert(
        "Allowed Days must be 0 or greater."
      );

      return;

    }


    if (
      !Number.isInteger(days)
    ) {

      alert(
        "Allowed Days must be a whole number."
      );

      return;

    }


    const college =
      colleges.find(
        (item) =>
          item.id ===
          selectedCollege
      );


    const department =
      departments.find(
        (item) =>
          item.id ===
          selectedDepartment
      );


    const branch =
      branches.find(
        (item) =>
          item.id ===
          selectedBranch
      );


    const payload = {

      collegeId:
        selectedCollege,

      collegeName:
        college?.name ||
        college?.collegeName ||
        "",

      departmentId:
        selectedDepartment,

      departmentName:
        department?.name ||
        department?.departmentName ||
        "",

      branchId:
        selectedBranch,

      branchName:
        branch?.name ||
        branch?.branchName ||
        "",

      session:
        selectedSession,

      allowedDays:
        days,

      updatedAt:
        serverTimestamp(),

    };


    try {

      setLoading(true);

      setMessage("");


      /*
       * UPDATE
       */

      if (existingRuleId) {

        await updateDoc(
          doc(
            db,
            "attendance_backdate_rules",
            existingRuleId
          ),
          payload
        );


        setMessage(
          "Backdate attendance rule updated successfully."
        );

      }


      /*
       * CREATE
       */

      else {

        const createdDocument =
          await addDoc(
            collection(
              db,
              "attendance_backdate_rules"
            ),
            {
              ...payload,

              createdAt:
                serverTimestamp(),
            }
          );


        setExistingRuleId(
          createdDocument.id
        );


        setMessage(
          "Backdate attendance rule created successfully."
        );

      }


      /*
       * Refresh table after save/update.
       */

      await fetchRules(
        selectedCollege,
        selectedDepartment,
        selectedBranch,
        selectedSession
      );


    } catch (error) {

      console.error(
        "Save rule error:",
        error
      );


      alert(
        `Unable to save rule.\n\n${error.message}`
      );

    } finally {

      setLoading(false);

    }

  };


  /* ============================================================
     LOAD RULE FOR EDIT
  ============================================================ */

  const handleEditRule = (rule) => {

    setSelectedSession(
      String(
        rule.session || ""
      )
    );


    setAllowedDays(
      rule.allowedDays ?? ""
    );


    setExistingRuleId(
      rule.id
    );


    setMessage("");

  };


  /* ============================================================
     DELETE RULE
  ============================================================ */

  const handleDeleteRule = async (rule) => {

    const confirmed =
      window.confirm(
        `Delete backdate attendance rule for session ${rule.session}?`
      );


    if (!confirmed) {

      return;

    }


    try {

      setLoading(true);


      await deleteDoc(
        doc(
          db,
          "attendance_backdate_rules",
          rule.id
        )
      );


      if (
        existingRuleId ===
        rule.id
      ) {

        setExistingRuleId(null);

        setAllowedDays("");

      }


      setMessage(
        "Backdate attendance rule deleted successfully."
      );


      await fetchRules(
        selectedCollege,
        selectedDepartment,
        selectedBranch,
        selectedSession
      );


    } catch (error) {

      console.error(
        "Delete rule error:",
        error
      );


      alert(
        `Unable to delete rule.\n\n${error.message}`
      );

    } finally {

      setLoading(false);

    }

  };


  /* ============================================================
     RESET FORM
  ============================================================ */

  const handleReset = () => {

    setAllowedDays("");

    setExistingRuleId(null);

    setMessage("");


    if (
      selectedSession
    ) {

      fetchExistingRule(
        selectedCollege,
        selectedDepartment,
        selectedBranch,
        selectedSession
      );

    }

  };


  /* ============================================================
     SELECTED NAMES
  ============================================================ */

  const selectedCollegeName =
    useMemo(() => {

      return (
        colleges.find(
          (item) =>
            item.id ===
            selectedCollege
        )?.name ||

        colleges.find(
          (item) =>
            item.id ===
            selectedCollege
        )?.collegeName ||

        "-"
      );

    }, [
      colleges,
      selectedCollege,
    ]);


  const selectedDepartmentName =
    useMemo(() => {

      const item =
        departments.find(
          (department) =>
            department.id ===
            selectedDepartment
        );


      return (
        item?.name ||
        item?.departmentName ||
        "-"
      );

    }, [
      departments,
      selectedDepartment,
    ]);


  const selectedBranchName =
    useMemo(() => {

      const item =
        branches.find(
          (branch) =>
            branch.id ===
            selectedBranch
        );


      return (
        item?.name ||
        item?.branchName ||
        "-"
      );

    }, [
      branches,
      selectedBranch,
    ]);


  /* ============================================================
     FILTER RULE LIST
  ============================================================ */

  const filteredRules =
    useMemo(() => {

      const text =
        searchText
          .trim()
          .toLowerCase();


      if (!text) {

        return rulesList;

      }


      return rulesList.filter(
        (rule) => {

          const searchable = [

            rule.collegeName,

            rule.departmentName,

            rule.branchName,

            rule.session,

            rule.allowedDays,

          ]
            .filter(
              (value) =>
                value !==
                undefined &&
                value !==
                null
            )
            .join(" ")
            .toLowerCase();


          return searchable.includes(
            text
          );

        }
      );

    }, [
      rulesList,
      searchText,
    ]);


  /* ============================================================
     UI
  ============================================================ */

  return (

    <div className="container-fluid">

      {/* ======================================================
          PAGE HEADER
      ====================================================== */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Admin
          </li>

          <li className="breadcrumb-item">
            Attendance
          </li>

          <li className="breadcrumb-item active">
            Backdate Rules
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {/* ======================================================
            FILTER CARD
        ====================================================== */}

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    Backdate Attendance Rules
                  </u>

                </div>

              </div>


              <div className="card-body">

                <div className="row">

                  {/* COLLEGE */}

                  <div className="col-xl-3 col-lg-3 col-md-6">

                    <div className="form-group">

                      <label>
                        College
                      </label>

                      <select
                        className="form-control"
                        value={
                          selectedCollege
                        }
                        onChange={(
                          event
                        ) =>
                          handleCollegeChange(
                            event.target.value
                          )
                        }
                      >

                        <option value="">
                          Select College
                        </option>

                        {colleges.map(
                          (college) => (

                            <option
                              key={
                                college.id
                              }
                              value={
                                college.id
                              }
                            >

                              {
                                college.name ||
                                college.collegeName
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>


                  {/* DEPARTMENT */}

                  <div className="col-xl-3 col-lg-3 col-md-6">

                    <div className="form-group">

                      <label>
                        Department
                      </label>

                      <select
                        className="form-control"
                        value={
                          selectedDepartment
                        }
                        disabled={
                          !selectedCollege
                        }
                        onChange={(
                          event
                        ) =>
                          handleDepartmentChange(
                            event.target.value
                          )
                        }
                      >

                        <option value="">
                          Select Department
                        </option>

                        {departments.map(
                          (department) => (

                            <option
                              key={
                                department.id
                              }
                              value={
                                department.id
                              }
                            >

                              {
                                department.name ||
                                department.departmentName
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>


                  {/* BRANCH */}

                  <div className="col-xl-3 col-lg-3 col-md-6">

                    <div className="form-group">

                      <label>
                        Branch
                      </label>

                      <select
                        className="form-control"
                        value={
                          selectedBranch
                        }
                        disabled={
                          !selectedDepartment
                        }
                        onChange={(
                          event
                        ) =>
                          handleBranchChange(
                            event.target.value
                          )
                        }
                      >

                        <option value="">
                          Select Branch
                        </option>

                        {branches.map(
                          (branch) => (

                            <option
                              key={
                                branch.id
                              }
                              value={
                                branch.id
                              }
                            >

                              {
                                branch.name ||
                                branch.branchName
                              }

                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>


                  {/* SESSION */}

                  <div className="col-xl-3 col-lg-3 col-md-6">

                    <div className="form-group">

                      <label>
                        Session
                      </label>

                      <select
                        className="form-control"
                        value={
                          selectedSession
                        }
                        disabled={
                          !selectedBranch
                        }
                        onChange={(
                          event
                        ) =>
                          handleSessionChange(
                            event.target.value
                          )
                        }
                      >

                        <option value="">
                          Select Session
                        </option>

                        {sessions.map(
                          (
                            session,
                            index
                          ) => (

                            <option
                              key={
                                `${session}_${index}`
                              }
                              value={
                                session
                              }
                            >
                              {
                                session
                              }
                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>

                </div>


                {/* SELECTED PATH */}

                {selectedBranch && (

                  <div className="alert alert-info mb-0">

                    <strong>
                      Selected:
                    </strong>

                    {" "}

                    {
                      selectedCollegeName
                    }

                    {" / "}

                    {
                      selectedDepartmentName
                    }

                    {" / "}

                    {
                      selectedBranchName
                    }


                    {selectedSession && (

                      <>

                        {" / "}

                        {
                          selectedSession
                        }

                      </>

                    )}

                  </div>

                )}

              </div>

            </div>

          </div>

        </div>


        {/* ======================================================
            SUMMARY
        ====================================================== */}

        {selectedBranch && (

          <div className="row gutters">

            {/* COLLEGE */}

            <div className="col-xl-3 col-md-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    College
                  </small>

                  <h6 className="mt-1 mb-0">

                    {
                      selectedCollegeName
                    }

                  </h6>

                </div>

              </div>

            </div>


            {/* BRANCH */}

            <div className="col-xl-3 col-md-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Branch
                  </small>

                  <h6 className="mt-1 mb-0">

                    {
                      selectedBranchName
                    }

                  </h6>

                </div>

              </div>

            </div>


            {/* SESSION */}

            <div className="col-xl-3 col-md-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Session
                  </small>

                  <h5 className="mb-0">

                    {
                      selectedSession ||
                      "All"
                    }

                  </h5>

                </div>

              </div>

            </div>


            {/* RULE COUNT */}

            <div className="col-xl-3 col-md-6">

              <div className="card">

                <div className="card-body">

                  <small>
                    Saved Rules
                  </small>

                  <h4 className="mb-0">

                    {
                      rulesList.length
                    }

                  </h4>

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            RULE CONFIGURATION
        ====================================================== */}

        {selectedSession && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    {existingRuleId
                      ? "Update Backdate Rule"
                      : "Create Backdate Rule"}

                  </div>

                </div>


                <div className="card-body">

                  <div className="row">

                    {/* ALLOWED DAYS */}

                    <div className="col-xl-4 col-lg-4 col-md-6">

                      <div className="form-group">

                        <label>
                          Backdate Allowed Days
                        </label>

                        <div className="input-group">

                          <input
                            type="number"
                            min="0"
                            step="1"
                            className="form-control"
                            placeholder="Example: 3"
                            value={
                              allowedDays
                            }
                            onChange={(
                              event
                            ) =>
                              setAllowedDays(
                                event.target.value
                              )
                            }
                          />

                          <div className="input-group-append">

                            <span className="input-group-text">
                              Days
                            </span>

                          </div>

                        </div>

                        <small className="text-muted">

                          Number of previous days for which attendance entry/editing will remain allowed.

                        </small>

                      </div>

                    </div>


                    {/* RULE INFORMATION */}

                    <div className="col-xl-5 col-lg-5 col-md-6">

                      <div className="alert alert-info">

                        <strong>
                          Example:
                        </strong>

                        {" "}

                        If Allowed Days is

                        {" "}

                        <strong>
                          3
                        </strong>

                        , authorized users can mark or modify attendance for up to the previous 3 days.

                      </div>

                    </div>


                    {/* BUTTON */}

                    <div className="col-xl-3 col-lg-3 col-md-12 d-flex align-items-end">

                      <div className="form-group w-100">

                        <button
                          type="button"
                          className={
                            existingRuleId
                              ? "btn btn-success w-100"
                              : "btn btn-primary w-100"
                          }
                          disabled={
                            loading
                          }
                          onClick={
                            handleSave
                          }
                        >

                          {loading
                            ? "Saving..."
                            : existingRuleId
                              ? "Update Rule"
                              : "Save Rule"}

                        </button>

                      </div>

                    </div>

                  </div>


                  {message && (

                    <div className="alert alert-success">

                      {
                        message
                      }

                    </div>

                  )}


                  {existingRuleId && (

                    <div className="row">

                      <div className="col-md-12">

                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={
                            handleReset
                          }
                        >
                          Reset Changes
                        </button>

                      </div>

                    </div>

                  )}

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            EXISTING RULES
        ====================================================== */}

        {selectedBranch && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">
                    Existing Backdate Rules
                  </div>

                </div>


                <div className="card-body">

                  {/* SEARCH / ACTION */}

                  <div className="row mb-3">

                    <div className="col-xl-6 col-lg-6 col-md-8">

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Search session, college, department, branch or days..."
                        value={
                          searchText
                        }
                        onChange={(
                          event
                        ) =>
                          setSearchText(
                            event.target.value
                          )
                        }
                      />

                    </div>


                    <div className="col-xl-3 col-lg-3 col-md-4">

                      <button
                        type="button"
                        className="btn btn-secondary w-100"
                        onClick={() =>
                          fetchRules(
                            selectedCollege,
                            selectedDepartment,
                            selectedBranch,
                            selectedSession
                          )
                        }
                      >
                        Refresh
                      </button>

                    </div>


                    <div className="col-xl-3 col-lg-3 col-md-12 mt-md-2 mt-lg-0">

                      <button
                        type="button"
                        className="btn btn-light w-100"
                        onClick={() => {

                          setSearchText("");

                          fetchRules(
                            selectedCollege,
                            selectedDepartment,
                            selectedBranch,
                            ""
                          );

                        }}
                      >
                        Show All Sessions
                      </button>

                    </div>

                  </div>


                  {/* TABLE */}

                  <div className="table-responsive">

                    <table className="table table-bordered table-striped table-hover">

                      <thead>

                        <tr>

                          <th style={{
                            width: "60px",
                          }}>
                            #
                          </th>

                          <th>
                            College
                          </th>

                          <th>
                            Department
                          </th>

                          <th>
                            Branch
                          </th>

                          <th>
                            Session
                          </th>

                          <th>
                            Allowed Days
                          </th>

                          <th>
                            Status
                          </th>

                          <th style={{
                            minWidth: "160px",
                          }}>
                            Action
                          </th>

                        </tr>

                      </thead>


                      <tbody>

                        {loadingRules ? (

                          <tr>

                            <td
                              colSpan="8"
                              className="text-center"
                            >
                              Loading Rules...
                            </td>

                          </tr>

                        ) : filteredRules.length ===
                          0 ? (

                          <tr>

                            <td
                              colSpan="8"
                              className="text-center text-muted"
                            >
                              No Backdate Attendance Rules Found
                            </td>

                          </tr>

                        ) : (

                          filteredRules.map(
                            (
                              rule,
                              index
                            ) => (

                              <tr
                                key={
                                  rule.id
                                }
                              >

                                {/* # */}

                                <td>
                                  {
                                    index + 1
                                  }
                                </td>


                                {/* COLLEGE */}

                                <td>
                                  {
                                    rule.collegeName ||
                                    "-"
                                  }
                                </td>


                                {/* DEPARTMENT */}

                                <td>
                                  {
                                    rule.departmentName ||
                                    "-"
                                  }
                                </td>


                                {/* BRANCH */}

                                <td>

                                  <strong>
                                    {
                                      rule.branchName ||
                                      "-"
                                    }
                                  </strong>

                                </td>


                                {/* SESSION */}

                                <td>
                                  {
                                    rule.session ||
                                    "-"
                                  }
                                </td>


                                {/* DAYS */}

                                <td>

                                  <span className="badge badge-primary">

                                    {
                                      rule.allowedDays
                                    }{" "}

                                    {Number(
                                      rule.allowedDays
                                    ) === 1
                                      ? "Day"
                                      : "Days"}

                                  </span>

                                </td>


                                {/* STATUS */}

                                <td>

                                  {rule.id ===
                                  existingRuleId ? (

                                    <span className="badge badge-success">
                                      Editing
                                    </span>

                                  ) : (

                                    <span className="badge badge-secondary">
                                      Saved
                                    </span>

                                  )}

                                </td>


                                {/* ACTION */}

                                <td>

                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() =>
                                      handleEditRule(
                                        rule
                                      )
                                    }
                                  >
                                    Edit
                                  </button>

                                  &nbsp;

                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={
                                      loading
                                    }
                                    onClick={() =>
                                      handleDeleteRule(
                                        rule
                                      )
                                    }
                                  >
                                    Delete
                                  </button>

                                </td>

                              </tr>

                            )
                          )

                        )}

                      </tbody>

                    </table>

                  </div>


                  {!loadingRules && (

                    <div className="mt-2">

                      <small className="text-muted">

                        Showing{" "}

                        <strong>
                          {
                            filteredRules.length
                          }
                        </strong>

                        {" "}of{" "}

                        <strong>
                          {
                            rulesList.length
                          }
                        </strong>

                        {" "}rule(s).

                      </small>

                    </div>

                  )}

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            EMPTY STATE
        ====================================================== */}

        {!selectedCollege && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-body text-center">

                  <h5>
                    Backdate Attendance Configuration
                  </h5>

                  <p className="text-muted mb-0">

                    Select College → Department → Branch → Session to configure how many previous days attendance can be entered or modified.

                  </p>

                </div>

              </div>

            </div>

          </div>

        )}

      </div>

    </div>

  );

};


export default AdminBackDateRules;
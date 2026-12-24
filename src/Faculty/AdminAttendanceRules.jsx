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


export const AdminAttendanceRules = () => {

  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] = useState([]);

  const [departments, setDepartments] = useState([]);


  /* ============================================================
     FILTERS
  ============================================================ */

  const [collegeId, setCollegeId] = useState("");

  const [departmentId, setDepartmentId] = useState("");


  /* ============================================================
     ATTENDANCE RULES
  ============================================================ */

  const [startPercentage, setStartPercentage] = useState("");

  const [rules, setRules] = useState([
    {
      below: "",
      above: "",
      amount: "",
    },
  ]);

  const [existingRules, setExistingRules] = useState([]);


  /* ============================================================
     UI
  ============================================================ */

  const [loading, setLoading] = useState(false);

  const [loadingRules, setLoadingRules] = useState(false);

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
        String(a.name || "")
          .localeCompare(
            String(b.name || "")
          )
      );

      setColleges(data);

    } catch (error) {

      console.error(
        "College fetch error:",
        error
      );

      setMessage(
        "Unable to load colleges."
      );

    }

  };


  /* ============================================================
     FETCH DEPARTMENTS
  ============================================================ */

  const fetchDepartments = async (
    selectedCollegeId
  ) => {

    if (!selectedCollegeId) {

      setDepartments([]);

      return;

    }


    try {

      const departmentQuery = query(
        collection(db, "departments"),
        where(
          "collegeId",
          "==",
          selectedCollegeId
        )
      );


      const snapshot =
        await getDocs(
          departmentQuery
        );


      const data =
        snapshot.docs.map(
          (item) => ({
            id: item.id,
            ...item.data(),
          })
        );


      data.sort((a, b) =>
        String(a.name || "")
          .localeCompare(
            String(b.name || "")
          )
      );


      setDepartments(
        data
      );

    } catch (error) {

      console.error(
        "Department fetch error:",
        error
      );

      setMessage(
        "Unable to load departments."
      );

    }

  };


  /* ============================================================
     FETCH START PERCENTAGE

     startPercentage is treated as a college-level setting.
  ============================================================ */

  const fetchStartPercentage = async (
    selectedCollegeId
  ) => {

    if (!selectedCollegeId) {

      setStartPercentage("");

      return;

    }


    try {

      const attendanceRuleQuery = query(
        collection(db, "attendance_rules"),
        where(
          "collegeId",
          "==",
          selectedCollegeId
        )
      );


      const snapshot =
        await getDocs(
          attendanceRuleQuery
        );


      if (!snapshot.empty) {

        const data =
          snapshot.docs[0].data();


        setStartPercentage(
          data.startPercentage ??
          ""
        );

      } else {

        setStartPercentage("");

      }

    } catch (error) {

      console.error(
        "Start percentage fetch error:",
        error
      );

    }

  };


  /* ============================================================
     COLLEGE CHANGE
  ============================================================ */

  const handleCollegeChange = async (
    value
  ) => {

    setCollegeId(
      value
    );

    setDepartmentId(
      ""
    );

    setDepartments(
      []
    );

    setExistingRules(
      []
    );

    setRules([
      {
        below: "",
        above: "",
        amount: "",
      },
    ]);

    setMessage(
      ""
    );


    if (!value) {

      setStartPercentage("");

      return;

    }


    await Promise.all([
      fetchDepartments(value),
      fetchStartPercentage(value),
    ]);

  };


  /* ============================================================
     DEPARTMENT CHANGE
  ============================================================ */

  const handleDepartmentChange = async (
    value
  ) => {

    setDepartmentId(
      value
    );

    setExistingRules(
      []
    );

    setRules([
      {
        below: "",
        above: "",
        amount: "",
      },
    ]);

    setMessage(
      ""
    );


    if (
      collegeId &&
      value
    ) {

      await fetchExistingRules(
        collegeId,
        value
      );

    }

  };


  /* ============================================================
     FETCH EXISTING RULES
  ============================================================ */

  const fetchExistingRules = async (
    selectedCollegeId,
    selectedDepartmentId
  ) => {

    if (
      !selectedCollegeId ||
      !selectedDepartmentId
    ) {

      return;

    }


    try {

      setLoadingRules(
        true
      );


      const attendanceRuleQuery = query(
        collection(db, "attendance_rules"),

        where(
          "collegeId",
          "==",
          selectedCollegeId
        ),

        where(
          "departmentId",
          "==",
          selectedDepartmentId
        )
      );


      const snapshot =
        await getDocs(
          attendanceRuleQuery
        );


      if (!snapshot.empty) {

        const documentSnapshot =
          snapshot.docs[0];

        const data =
          documentSnapshot.data();


        const ruleData =
          Array.isArray(
            data.rules
          )
            ? data.rules
            : [];


        const preparedRules =
          ruleData.map(
            (rule) => ({
              ...rule,

              docId:
                documentSnapshot.id,
            })
          );


        setExistingRules(
          preparedRules
        );


        if (
          data.startPercentage !==
          undefined
        ) {

          setStartPercentage(
            data.startPercentage
          );

        }


        /*
         * Also put existing rules into
         * editable fields.
         */

        if (
          ruleData.length > 0
        ) {

          setRules(
            ruleData.map(
              (rule) => ({
                below:
                  rule.below ??
                  "",

                above:
                  rule.above ??
                  "",

                amount:
                  rule.amount ??
                  "",
              })
            )
          );

        } else {

          setRules([
            {
              below: "",
              above: "",
              amount: "",
            },
          ]);

        }

      } else {

        setExistingRules(
          []
        );

        setRules([
          {
            below: "",
            above: "",
            amount: "",
          },
        ]);

      }

    } catch (error) {

      console.error(
        "Rules fetch error:",
        error
      );

      setMessage(
        "Unable to load attendance rules."
      );

    } finally {

      setLoadingRules(
        false
      );

    }

  };


  /* ============================================================
     RULE CHANGE
  ============================================================ */

  const handleRuleChange = (
    index,
    field,
    value
  ) => {

    setRules(
      (previous) => {

        const updated =
          [...previous];

        updated[index] = {

          ...updated[index],

          [field]:
            value,

        };

        return updated;

      }
    );

  };


  /* ============================================================
     ADD RULE
  ============================================================ */

  const addRule = () => {

    setRules(
      (previous) => [

        ...previous,

        {
          below: "",
          above: "",
          amount: "",
        },

      ]
    );

  };


  /* ============================================================
     REMOVE UNSAVED RULE
  ============================================================ */

  const removeRule = (
    index
  ) => {

    setRules(
      (previous) => {

        if (
          previous.length <= 1
        ) {

          return previous;

        }


        return previous.filter(
          (_, currentIndex) =>
            currentIndex !==
            index
        );

      }
    );

  };


  /* ============================================================
     RESET FORM
  ============================================================ */

  const resetRuleBuilder = () => {

    if (
      existingRules.length > 0
    ) {

      setRules(
        existingRules.map(
          (rule) => ({
            below:
              rule.below ??
              "",

            above:
              rule.above ??
              "",

            amount:
              rule.amount ??
              "",
          })
        )
      );

    } else {

      setRules([
        {
          below: "",
          above: "",
          amount: "",
        },
      ]);

    }

    setMessage("");

  };


  /* ============================================================
     VALIDATE
  ============================================================ */

  const validateRules = () => {

    if (!collegeId) {

      alert(
        "Please select College."
      );

      return false;

    }


    if (!departmentId) {

      alert(
        "Please select Department."
      );

      return false;

    }


    if (
      startPercentage === ""
    ) {

      alert(
        "Please enter Attendance Start Percentage."
      );

      return false;

    }


    const start =
      Number(
        startPercentage
      );


    if (
      Number.isNaN(start) ||
      start < 0 ||
      start > 100
    ) {

      alert(
        "Attendance Start Percentage must be between 0 and 100."
      );

      return false;

    }


    if (
      rules.length === 0
    ) {

      alert(
        "Please add at least one attendance rule."
      );

      return false;

    }


    for (
      let index = 0;
      index < rules.length;
      index++
    ) {

      const rule =
        rules[index];


      if (
        rule.below === "" ||
        rule.above === "" ||
        rule.amount === ""
      ) {

        alert(
          `Please complete Rule ${index + 1}.`
        );

        return false;

      }


      const below =
        Number(
          rule.below
        );

      const above =
        Number(
          rule.above
        );

      const amount =
        Number(
          rule.amount
        );


      if (
        Number.isNaN(below) ||
        Number.isNaN(above) ||
        Number.isNaN(amount)
      ) {

        alert(
          `Invalid value in Rule ${index + 1}.`
        );

        return false;

      }


      if (
        below < 0 ||
        below > 100 ||
        above < 0 ||
        above > 100
      ) {

        alert(
          `Percentage in Rule ${index + 1} must be between 0 and 100.`
        );

        return false;

      }


      /*
       * Example:
       * Below 75
       * Above 60
       *
       * means:
       * 60% < Attendance < 75%
       */

      if (
        above >= below
      ) {

        alert(
          `In Rule ${index + 1}, "Above %" must be less than "Below %".`
        );

        return false;

      }


      if (
        amount < 0
      ) {

        alert(
          `Fine amount in Rule ${index + 1} cannot be negative.`
        );

        return false;

      }

    }


    return true;

  };


  /* ============================================================
     SAVE / UPDATE RULES
  ============================================================ */

  const handleSave = async () => {

    if (
      !validateRules()
    ) {

      return;

    }


    try {

      setLoading(
        true
      );

      setMessage(
        ""
      );


      const formattedRules =
        rules.map(
          (rule) => ({

            below:
              Number(
                rule.below
              ),

            above:
              Number(
                rule.above
              ),

            amount:
              Number(
                rule.amount
              ),

          })
        );


      /*
       * First update start percentage
       * for every department rule
       * belonging to this college.
       */

      const collegeRulesQuery =
        query(
          collection(
            db,
            "attendance_rules"
          ),

          where(
            "collegeId",
            "==",
            collegeId
          )
        );


      const collegeSnapshot =
        await getDocs(
          collegeRulesQuery
        );


      for (
        const ruleDocument
        of collegeSnapshot.docs
      ) {

        await updateDoc(
          doc(
            db,
            "attendance_rules",
            ruleDocument.id
          ),
          {

            startPercentage:
              Number(
                startPercentage
              ),

            updatedAt:
              serverTimestamp(),

          }
        );

      }


      /*
       * Search current college + department.
       */

      const departmentRuleQuery =
        query(
          collection(
            db,
            "attendance_rules"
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
          )
        );


      const snapshot =
        await getDocs(
          departmentRuleQuery
        );


      /*
       * UPDATE
       */

      if (
        !snapshot.empty
      ) {

        const reference =
          doc(
            db,
            "attendance_rules",
            snapshot.docs[0].id
          );


        await updateDoc(
          reference,
          {

            rules:
              formattedRules,

            startPercentage:
              Number(
                startPercentage
              ),

            updatedAt:
              serverTimestamp(),

          }
        );


        setMessage(
          "Attendance rules updated successfully."
        );

      }


      /*
       * CREATE
       */

      else {

        await addDoc(
          collection(
            db,
            "attendance_rules"
          ),
          {

            collegeId,

            departmentId,

            rules:
              formattedRules,

            startPercentage:
              Number(
                startPercentage
              ),

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp(),

          }
        );


        setMessage(
          "Attendance rules saved successfully."
        );

      }


      /*
       * Refresh view.
       */

      await fetchExistingRules(
        collegeId,
        departmentId
      );

    } catch (error) {

      console.error(
        "Rule save error:",
        error
      );

      alert(
        `Unable to save attendance rules.\n\n${error.message}`
      );

    } finally {

      setLoading(
        false
      );

    }

  };


  /* ============================================================
     DELETE EXISTING RULE
  ============================================================ */

  const handleDeleteRule = async (
    docId,
    index
  ) => {

    const confirmed =
      window.confirm(
        "Delete this attendance rule?"
      );


    if (!confirmed) {

      return;

    }


    try {

      setLoading(
        true
      );


      const updatedRules =
        existingRules.filter(
          (_, currentIndex) =>
            currentIndex !==
            index
        );


      /*
       * No rules remaining:
       * delete complete department document.
       */

      if (
        updatedRules.length === 0
      ) {

        await deleteDoc(
          doc(
            db,
            "attendance_rules",
            docId
          )
        );


        setExistingRules(
          []
        );


        setRules([
          {
            below: "",
            above: "",
            amount: "",
          },
        ]);

      }


      /*
       * Otherwise update remaining rules.
       */

      else {

        await updateDoc(
          doc(
            db,
            "attendance_rules",
            docId
          ),
          {

            rules:
              updatedRules.map(
                ({
                  below,
                  above,
                  amount,
                }) => ({

                  below:
                    Number(
                      below
                    ),

                  above:
                    Number(
                      above
                    ),

                  amount:
                    Number(
                      amount
                    ),

                })
              ),

            updatedAt:
              serverTimestamp(),

          }
        );


        setExistingRules(
          updatedRules
        );


        setRules(
          updatedRules.map(
            (rule) => ({

              below:
                rule.below,

              above:
                rule.above,

              amount:
                rule.amount,

            })
          )
        );

      }


      setMessage(
        "Attendance rule deleted successfully."
      );

    } catch (error) {

      console.error(
        "Rule delete error:",
        error
      );


      alert(
        `Unable to delete rule.\n\n${error.message}`
      );

    } finally {

      setLoading(
        false
      );

    }

  };


  /* ============================================================
     SELECTED NAMES
  ============================================================ */

  const selectedCollegeName =
    useMemo(
      () =>
        colleges.find(
          (college) =>
            college.id ===
            collegeId
        )?.name ||
        "-",
      [
        colleges,
        collegeId,
      ]
    );


  const selectedDepartmentName =
    useMemo(
      () =>
        departments.find(
          (department) =>
            department.id ===
            departmentId
        )?.name ||
        "-",
      [
        departments,
        departmentId,
      ]
    );


  /* ============================================================
     TOTAL RULES
  ============================================================ */

  const totalFineSlabs =
    existingRules.length > 0
      ? existingRules.length
      : rules.filter(
          (rule) =>
            rule.below !== "" ||
            rule.above !== "" ||
            rule.amount !== ""
        ).length;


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
            Attendance Rules
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {/* ======================================================
            HEADER / FILTER CARD
        ====================================================== */}

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    Attendance Fine Rules
                  </u>

                </div>

              </div>


              <div className="card-body">

                <div className="row">

                  {/* COLLEGE */}

                  <div className="col-xl-6 col-lg-6 col-md-6">

                    <div className="form-group">

                      <label>
                        College
                      </label>

                      <select
                        className="form-control"
                        value={
                          collegeId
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
                                college.name
                              }
                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>


                  {/* DEPARTMENT */}

                  <div className="col-xl-6 col-lg-6 col-md-6">

                    <div className="form-group">

                      <label>
                        Department
                      </label>

                      <select
                        className="form-control"
                        value={
                          departmentId
                        }
                        disabled={
                          !collegeId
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
                                department.name
                              }
                            </option>

                          )
                        )}

                      </select>

                    </div>

                  </div>

                </div>


                {collegeId &&
                  departmentId && (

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

                    </div>

                  )}

              </div>

            </div>

          </div>

        </div>


        {/* ======================================================
            SUMMARY CARDS
        ====================================================== */}

        {collegeId && (

          <div className="row gutters">

            {/* COLLEGE */}

            <div className="col-xl-4 col-md-4">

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


            {/* START PERCENTAGE */}

            <div className="col-xl-4 col-md-4">

              <div className="card">

                <div className="card-body">

                  <small>
                    No Fine Above
                  </small>

                  <h4 className="text-success mb-0">

                    {
                      startPercentage !== ""
                        ? `${startPercentage}%`
                        : "-"
                    }

                  </h4>

                </div>

              </div>

            </div>


            {/* RULE COUNT */}

            <div className="col-xl-4 col-md-4">

              <div className="card">

                <div className="card-body">

                  <small>
                    Fine Slabs
                  </small>

                  <h4 className="mb-0">

                    {
                      totalFineSlabs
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

        {collegeId &&
          departmentId && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">
                    Configure Attendance Rules
                  </div>

                </div>


                <div className="card-body">

                  {/* ============================================
                      START PERCENTAGE
                  ============================================ */}

                  <div className="row mb-3">

                    <div className="col-xl-4 col-lg-4 col-md-6">

                      <div className="form-group">

                        <label>
                          Attendance Start Percentage
                        </label>

                        <div className="input-group">

                          <input
                            type="number"
                            min="0"
                            max="100"
                            className="form-control"
                            placeholder="Example: 75"
                            value={
                              startPercentage
                            }
                            onChange={(
                              event
                            ) =>
                              setStartPercentage(
                                event.target.value
                              )
                            }
                          />

                          <div className="input-group-append">

                            <span className="input-group-text">
                              %
                            </span>

                          </div>

                        </div>

                        <small className="text-muted">

                          Attendance at or above this percentage will not attract an attendance fine.

                        </small>

                      </div>

                    </div>


                    <div className="col-xl-8 col-lg-8 col-md-6">

                      <div className="alert alert-info">

                        <strong>
                          Example:
                        </strong>

                        {" "}

                        If Start Percentage is

                        {" "}

                        <strong>
                          75%
                        </strong>

                        , no fine will be applied at 75% or above.

                        You can then create slabs such as

                        {" "}

                        <strong>
                          above 60% and below 75%
                        </strong>

                        {" "}

                        → ₹500.

                      </div>

                    </div>

                  </div>


                  {/* ============================================
                      MESSAGE
                  ============================================ */}

                  {message && (

                    <div className="alert alert-success">

                      {
                        message
                      }

                    </div>

                  )}


                  {/* ============================================
                      RULE TABLE
                  ============================================ */}

                  <div className="table-responsive">

                    <table className="table table-bordered table-striped">

                      <thead>

                        <tr>

                          <th style={{
                            width:
                              "70px",
                          }}>
                            #
                          </th>

                          <th>
                            Below %
                          </th>

                          <th>
                            Above %
                          </th>

                          <th>
                            Fine Amount (₹)
                          </th>

                          <th style={{
                            width:
                              "130px",
                          }}>
                            Action
                          </th>

                        </tr>

                      </thead>


                      <tbody>

                        {loadingRules ? (

                          <tr>

                            <td
                              colSpan="5"
                              className="text-center"
                            >
                              Loading Attendance Rules...
                            </td>

                          </tr>

                        ) : (

                          rules.map(
                            (
                              rule,
                              index
                            ) => (

                              <tr key={
                                index
                              }>

                                {/* # */}

                                <td className="text-center">

                                  {
                                    index + 1
                                  }

                                </td>


                                {/* BELOW */}

                                <td>

                                  <div className="input-group">

                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      className="form-control"
                                      placeholder="Example: 75"
                                      value={
                                        rule.below
                                      }
                                      onChange={(
                                        event
                                      ) =>
                                        handleRuleChange(
                                          index,
                                          "below",
                                          event.target.value
                                        )
                                      }
                                    />

                                    <div className="input-group-append">

                                      <span className="input-group-text">
                                        %
                                      </span>

                                    </div>

                                  </div>

                                </td>


                                {/* ABOVE */}

                                <td>

                                  <div className="input-group">

                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      className="form-control"
                                      placeholder="Example: 60"
                                      value={
                                        rule.above
                                      }
                                      onChange={(
                                        event
                                      ) =>
                                        handleRuleChange(
                                          index,
                                          "above",
                                          event.target.value
                                        )
                                      }
                                    />

                                    <div className="input-group-append">

                                      <span className="input-group-text">
                                        %
                                      </span>

                                    </div>

                                  </div>

                                </td>


                                {/* FINE */}

                                <td>

                                  <div className="input-group">

                                    <div className="input-group-prepend">

                                      <span className="input-group-text">
                                        ₹
                                      </span>

                                    </div>

                                    <input
                                      type="number"
                                      min="0"
                                      className="form-control"
                                      placeholder="Fine amount"
                                      value={
                                        rule.amount
                                      }
                                      onChange={(
                                        event
                                      ) =>
                                        handleRuleChange(
                                          index,
                                          "amount",
                                          event.target.value
                                        )
                                      }
                                    />

                                  </div>

                                </td>


                                {/* REMOVE */}

                                <td className="text-center">

                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    disabled={
                                      rules.length ===
                                      1
                                    }
                                    onClick={() =>
                                      removeRule(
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


                  {/* ============================================
                      ACTIONS
                  ============================================ */}

                  <div className="row mt-3">

                    <div className="col-md-6">

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={
                          addRule
                        }
                      >
                        + Add Rule
                      </button>

                      &nbsp;

                      <button
                        type="button"
                        className="btn btn-light"
                        onClick={
                          resetRuleBuilder
                        }
                      >
                        Reset
                      </button>

                    </div>


                    <div className="col-md-6 text-right">

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={
                          loading
                        }
                        onClick={
                          handleSave
                        }
                      >

                        {loading
                          ? "Saving..."
                          : existingRules.length > 0
                            ? "Update Rules"
                            : "Save Rules"}

                      </button>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            EXISTING RULES
        ====================================================== */}

        {collegeId &&
          departmentId &&
          existingRules.length >
            0 && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">
                    Existing Attendance Rules
                  </div>

                </div>


                <div className="card-body">

                  <div className="table-responsive">

                    <table className="table table-bordered table-striped table-hover">

                      <thead>

                        <tr>

                          <th>
                            #
                          </th>

                          <th>
                            Attendance Range
                          </th>

                          <th>
                            Below %
                          </th>

                          <th>
                            Above %
                          </th>

                          <th>
                            Fine
                          </th>

                          <th>
                            Action
                          </th>

                        </tr>

                      </thead>


                      <tbody>

                        {existingRules.map(
                          (
                            rule,
                            index
                          ) => (

                            <tr key={
                              `${rule.docId}_${index}`
                            }>

                              <td>
                                {
                                  index + 1
                                }
                              </td>


                              <td>

                                <strong>

                                  {
                                    rule.above
                                  }%

                                </strong>

                                {" < Attendance < "}

                                <strong>

                                  {
                                    rule.below
                                  }%

                                </strong>

                              </td>


                              <td>
                                {
                                  rule.below
                                }%
                              </td>


                              <td>
                                {
                                  rule.above
                                }%
                              </td>


                              <td className="text-danger">

                                <strong>

                                  ₹
                                  {
                                    Number(
                                      rule.amount ||
                                      0
                                    ).toFixed(
                                      2
                                    )
                                  }

                                </strong>

                              </td>


                              <td>

                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={
                                    loading
                                  }
                                  onClick={() =>
                                    handleDeleteRule(
                                      rule.docId,
                                      index
                                    )
                                  }
                                >
                                  Delete
                                </button>

                              </td>

                            </tr>

                          )
                        )}

                      </tbody>

                    </table>

                  </div>

                </div>

              </div>

            </div>

          </div>

        )}


        {/* ======================================================
            EMPTY STATE
        ====================================================== */}

        {!collegeId && (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-body text-center">

                  <h5>
                    Attendance Fine Configuration
                  </h5>

                  <p className="mb-0 text-muted">

                    Select a college and department to configure attendance percentage and fine slabs.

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


export default AdminAttendanceRules;
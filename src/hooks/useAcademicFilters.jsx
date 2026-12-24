import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase/firebase";

export const useAcademicFilters = () => {
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);

  const [schemeType, setSchemeType] = useState("");
  const [schemeValues, setSchemeValues] = useState([]);

  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: ""
  });

  useEffect(() => {
    fetchColleges();
  }, []);

  const fetchColleges = async () => {
    const snap = await getDocs(collection(db, "colleges"));
    setColleges(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchDepartments = async (collegeId) => {
    const q = query(collection(db, "departments"), where("collegeId", "==", collegeId));
    const snap = await getDocs(q);
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setDepartments(data);
    return data;
  };

  const fetchBranches = async (departmentId) => {
    const q = query(collection(db, "branches"), where("departmentId", "==", departmentId));
    const snap = await getDocs(q);
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setBranches(data);
    return data;
  };

  const fetchSessions = async (branchId) => {
    const q = query(collection(db, "sessions"), where("branchId", "==", branchId));
    const snap = await getDocs(q);
    setSessions([...new Set(snap.docs.map(d => d.data().session))]);
  };

  const handleCollegeChange = async (collegeId) => {
    const deps = await fetchDepartments(collegeId);

    setFilters({
      collegeId,
      departmentId: "",
      branchId: "",
      session: "",
      schemeValue: ""
    });

    setBranches([]);
    setSessions([]);
    setSchemeValues([]);
    setSchemeType("");
  };

  const handleDepartmentChange = async (departmentId) => {
    const dept = departments.find(d => d.id === departmentId);

    setSchemeType(dept?.schemeType || "");
    setSchemeValues(dept?.schemeValues || []);

    await fetchBranches(departmentId);

    setFilters(prev => ({
      ...prev,
      departmentId,
      branchId: "",
      session: "",
      schemeValue: ""
    }));

    setSessions([]);
  };

  const handleBranchChange = async (branchId) => {
    await fetchSessions(branchId);

    setFilters(prev => ({
      ...prev,
      branchId,
      session: ""
    }));
  };

  const handleChange = (e) => {
    setFilters(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  // 🔥 IMPORTANT: used for EDIT mode
  const setFullFilters = async (data) => {
    setFilters(data);

    const deps = await fetchDepartments(data.collegeId);

    const dept = deps.find(d => d.id === data.departmentId);
    setSchemeType(dept?.schemeType || "");
    setSchemeValues(dept?.schemeValues || []);

    await fetchBranches(data.departmentId);
    await fetchSessions(data.branchId);
  };

  return {
    filters,
    setFullFilters,

    colleges,
    departments,
    branches,
    sessions,

    schemeType,
    schemeValues,

    handleCollegeChange,
    handleDepartmentChange,
    handleBranchChange,
    handleChange
  };
};
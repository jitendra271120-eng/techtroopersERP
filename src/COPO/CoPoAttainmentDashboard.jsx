import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line
} from "recharts";
const ATTAINMENT_STATUS = ["All", "Achieved", "Not Achieved", "Not Calculated"];
const clean = (value) => String(value ?? "").trim();
const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");
export const CoPoAttainmentDashboard = () => {
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canExport,
  } = usePagePermissions();
  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");
  const [facultySubjectScope, setFacultySubjectScope] = useState({
    ids: [],
    codes: [],
  });
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [courseOutcomes, setCourseOutcomes] = useState([]);
  const [programOutcomes, setProgramOutcomes] = useState([]);
  const [coPoMappings, setCoPoMappings] = useState([]);
  const [coAttainments, setCoAttainments] = useState([]);
  const [filters, setFilters] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    subjectId: "",
    status: "All",
    searchText: ""
  });
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const auth = getAuth();
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setAuthReady(false);
        setScopeError("");
        if (!firebaseUser) {
          setLoggedInUser(null);
          setScopedCollegeId("");
          clearDashboardData();
          setScopeError("Please login to ERP to access the CO-PO Attainment Dashboard.");
          setAuthReady(true);
          return;
        }
        try {
          let profile = null;
          const directSnap = await getDoc(doc(db, "users", firebaseUser.uid));
          if (directSnap.exists()) {
            profile = { id: directSnap.id, ...directSnap.data() };
          } else if (firebaseUser.email) {
            const emailSnap = await getDocs(
              query(
                collection(db, "users"),
                where("email", "==", firebaseUser.email)
              )
            );
            if (!emailSnap.empty) {
              profile = {
                id: emailSnap.docs[0].id,
                ...emailSnap.docs[0].data(),
              };
            }
          }
          if (!profile) {
            setLoggedInUser(null);
            setScopeError("ERP user profile not found for the logged-in account.");
          } else {
            setLoggedInUser(profile);
          }
        } catch (error) {
          console.error("CO-PO dashboard profile load error:", error);
          setLoggedInUser(null);
          setScopeError("Unable to load the logged-in ERP user profile.");
        } finally {
          setAuthReady(true);
        }
      }
    );
    return () => unsubscribe();
  }, []);
  useEffect(() => {
    if (permissionLoading || !authReady) return;
    clearDashboardData();
    if (!canView || !loggedInUser) return;
    fetchDashboardData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    loggedInUser?.id,
  ]);
  const getCollegeName = (college) =>
    college?.name || college?.collegeName || college?.college_name || "";
  const getDepartmentName = (department) =>
    department?.name || department?.departmentName || "";
  const getBranchName = (branch) => branch?.name || branch?.branchName || "";
  const getSubjectName = (subject) => subject?.subjectName || subject?.name || "";
  const getSubjectCode = (subject) => subject?.subjectCode || subject?.code || "";
  const clearDashboardData = () => {
    setColleges([]);
    setDepartments([]);
    setBranches([]);
    setSubjects([]);
    setCourseOutcomes([]);
    setProgramOutcomes([]);
    setCoPoMappings([]);
    setCoAttainments([]);
    setScopedCollegeId("");
    setFacultySubjectScope({ ids: [], codes: [] });
    setFilters({
      collegeId: "",
      departmentId: "",
      branchId: "",
      subjectId: "",
      status: "All",
      searchText: "",
    });
  };
  const resolveOwnCollege = async (profile = loggedInUser) => {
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
      const directSnap = await getDoc(doc(db, "colleges", String(collegeKey)));
      if (directSnap.exists()) {
        return { id: directSnap.id, ...directSnap.data() };
      }
    } catch (error) {
      console.warn("Direct college lookup failed:", error);
    }
    for (const field of ["collegeId", "collegeCode", "code", "name", "collegeName"]) {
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
  const canAccessCollege = (targetCollegeId, explicitCollegeId = "") => {
    if (isSuperAdmin) return true;
    const allowedCollegeId = clean(explicitCollegeId) || clean(scopedCollegeId);
    return Boolean(
      allowedCollegeId && clean(targetCollegeId) === allowedCollegeId
    );
  };
  const currentFacultyIdentifiers = () => {
    const authUid = getAuth().currentUser?.uid || "";
    return {
      ids: [loggedInUser?.id, loggedInUser?.uid, authUid]
        .filter(Boolean)
        .map(String),
      code: clean(
        loggedInUser?.facultyCode ||
          loggedInUser?.employeeCode ||
          loggedInUser?.employeeId ||
          loggedInUser?.code
      ).toLowerCase(),
      email: clean(loggedInUser?.email).toLowerCase(),
    };
  };
  const mappingBelongsToCurrentFaculty = (mapping) => {
    if (!mapping || !isFacultyRole) return true;
    const identifiers = currentFacultyIdentifiers();
    const mappingIds = [mapping.facultyId, mapping.userId, mapping.uid]
      .filter(Boolean)
      .map(String);
    if (mappingIds.some((id) => identifiers.ids.includes(id))) return true;
    const mappingCode = clean(
      mapping.facultyCode || mapping.employeeCode || mapping.code
    ).toLowerCase();
    if (identifiers.code && mappingCode && identifiers.code === mappingCode) {
      return true;
    }
    const mappingEmail = clean(mapping.facultyEmail || mapping.email).toLowerCase();
    return Boolean(
      identifiers.email && mappingEmail && identifiers.email === mappingEmail
    );
  };
  const extractMappedSubjectScope = (mappings) => {
    const ids = new Set();
    const codes = new Set();
    (mappings || []).forEach((mapping) => {
      const subjectItems = Array.isArray(mapping.subjects) ? mapping.subjects : [];
      subjectItems.forEach((subject) => {
        const id = clean(subject?.id || subject?.subjectId || subject?.value);
        const code = clean(subject?.subjectCode || subject?.code).toLowerCase();
        if (id) ids.add(id);
        if (code) codes.add(code);
      });
      const singleSubjectId = clean(mapping.subjectId);
      const singleSubjectCode = clean(mapping.subjectCode).toLowerCase();
      if (singleSubjectId) ids.add(singleSubjectId);
      if (singleSubjectCode) codes.add(singleSubjectCode);
    });
    return { ids: Array.from(ids), codes: Array.from(codes) };
  };
  const subjectInFacultyScope = (subject, scope = facultySubjectScope) => {
    if (!isFacultyRole) return true;
    if (!subject) return false;
    const subjectId = clean(subject.id || subject.subjectId);
    const subjectCode = clean(subject.subjectCode || subject.code).toLowerCase();
    return Boolean(
      (subjectId && scope.ids.includes(subjectId)) ||
        (subjectCode && scope.codes.includes(subjectCode))
    );
  };
  const fetchCollectionData = async (collectionName) => {
    const snap = await getDocs(collection(db, collectionName));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  const fetchByCollege = async (collectionName, targetCollegeId) => {
    if (!targetCollegeId) return [];
    const snap = await getDocs(
      query(
        collection(db, collectionName),
        where("collegeId", "==", targetCollegeId)
      )
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  const fetchBranchesForDepartments = async (departmentList) => {
    if (!departmentList.length) return [];
    const groups = await Promise.all(
      departmentList.map(async (department) => {
        const snap = await getDocs(
          query(
            collection(db, "branches"),
            where("departmentId", "==", department.id)
          )
        );
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      })
    );
    return groups.flat();
  };
  const fetchFacultySubjectMappings = async (targetCollegeId) => {
    if (!isFacultyRole || !targetCollegeId) return [];
    const snap = await getDocs(
      query(
        collection(db, "faculty_subject_mapping"),
        where("collegeId", "==", targetCollegeId)
      )
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((mapping) => mapping.isActive !== false)
      .filter(mappingBelongsToCurrentFaculty);
  };
  const fetchDashboardData = async () => {
    if (!canView || !loggedInUser) return;
    try {
      setLoading(true);
      setRoleScopeLoading(true);
      setScopeError("");
      if (isSuperAdmin) {
        const [
          collegeSnap,
          departmentSnap,
          branchSnap,
          subjectSnap,
          coSnap,
          poSnap,
          mappingSnap,
          attainmentSnap,
        ] = await Promise.all([
          fetchCollectionData("colleges"),
          fetchCollectionData("departments"),
          fetchCollectionData("branches"),
          fetchCollectionData("subjects"),
          fetchCollectionData("course_outcomes"),
          fetchCollectionData("program_outcomes"),
          fetchCollectionData("co_po_mapping"),
          fetchCollectionData("co_attainment"),
        ]);
        setColleges(collegeSnap);
        setDepartments(departmentSnap);
        setBranches(branchSnap);
        setSubjects(subjectSnap);
        setCourseOutcomes(coSnap);
        setProgramOutcomes(poSnap);
        setCoPoMappings(mappingSnap);
        setCoAttainments(attainmentSnap);
        setScopedCollegeId("");
        setFacultySubjectScope({ ids: [], codes: [] });
        return;
      }
      const ownCollege = await resolveOwnCollege(loggedInUser);
      if (!ownCollege) {
        clearDashboardData();
        setScopeError("No valid college is assigned to your ERP user account.");
        return;
      }
      const [departmentSnap, subjectSnap, facultyMappings] = await Promise.all([
        fetchByCollege("departments", ownCollege.id),
        fetchByCollege("subjects", ownCollege.id),
        fetchFacultySubjectMappings(ownCollege.id),
      ]);
      const branchSnap = await fetchBranchesForDepartments(departmentSnap);
      let scopedSubjects = subjectSnap;
      let subjectScope = { ids: [], codes: [] };
      if (isFacultyRole) {
        subjectScope = extractMappedSubjectScope(facultyMappings);
        scopedSubjects = subjectSnap.filter((subject) =>
          subjectInFacultyScope(subject, subjectScope)
        );
        if (!scopedSubjects.length) {
          setScopeError("No active subject mapping was found for the logged-in faculty.");
        }
      }
      const allCO = await fetchCollectionData("course_outcomes");
      const scopedSubjectIds = new Set(scopedSubjects.map((subject) => subject.id));
      const scopedSubjectCodes = new Set(
        scopedSubjects
          .map((subject) => clean(getSubjectCode(subject)).toLowerCase())
          .filter(Boolean)
      );
      const scopedCO = allCO.filter((co) => {
        const subjectIdMatch = co.subjectId && scopedSubjectIds.has(co.subjectId);
        const coSubjectCode = clean(co.subjectCode).toLowerCase();
        const subjectCodeMatch = coSubjectCode && scopedSubjectCodes.has(coSubjectCode);
        if (isFacultyRole) return subjectIdMatch || subjectCodeMatch;
        if (co.collegeId) return co.collegeId === ownCollege.id;
        return subjectIdMatch || subjectCodeMatch;
      });
      const scopedCOIds = new Set(scopedCO.map((co) => co.id));
      const [allMappings, allAttainments, allOutcomes] = await Promise.all([
        fetchCollectionData("co_po_mapping"),
        fetchCollectionData("co_attainment"),
        fetchCollectionData("program_outcomes"),
      ]);
      const scopedMappings = allMappings.filter((mapping) => {
        const coId =
          mapping.coId || mapping.courseOutcomeId || mapping.co_id || "";
        return scopedCOIds.has(coId);
      });
      const scopedAttainments = allAttainments.filter((attainment) => {
        const coId =
          attainment.coId || attainment.courseOutcomeId || attainment.co_id || "";
        return scopedCOIds.has(coId);
      });
      const mappedOutcomeIds = new Set(
        scopedMappings
          .map(
            (mapping) =>
              mapping.outcomeId ||
              mapping.programOutcomeId ||
              mapping.poId ||
              mapping.psoId ||
              mapping.peoId ||
              ""
          )
          .filter(Boolean)
      );
      const scopedOutcomes = allOutcomes
        .filter((outcome) => {
          if (isFacultyRole) return mappedOutcomeIds.has(outcome.id);
          if (outcome.collegeId) return outcome.collegeId === ownCollege.id;
          return mappedOutcomeIds.has(outcome.id);
        })
        .map((outcome) => ({
          ...outcome,
          collegeId: outcome.collegeId || ownCollege.id,
        }));
      const scopedDepartmentIds = new Set(
        scopedSubjects.map((subject) => subject.departmentId).filter(Boolean)
      );
      const scopedBranchIds = new Set(
        scopedSubjects.map((subject) => subject.branchId).filter(Boolean)
      );
      const visibleDepartments = isFacultyRole
        ? departmentSnap.filter((department) => scopedDepartmentIds.has(department.id))
        : departmentSnap;
      const visibleBranches = isFacultyRole
        ? branchSnap.filter((branch) => scopedBranchIds.has(branch.id))
        : branchSnap;
      setColleges([ownCollege]);
      setDepartments(visibleDepartments);
      setBranches(visibleBranches);
      setSubjects(scopedSubjects);
      setCourseOutcomes(scopedCO);
      setProgramOutcomes(scopedOutcomes);
      setCoPoMappings(scopedMappings);
      setCoAttainments(scopedAttainments);
      setScopedCollegeId(ownCollege.id);
      setFacultySubjectScope(subjectScope);
      setFilters((previous) => ({
        ...previous,
        collegeId: ownCollege.id,
        departmentId: "",
        branchId: "",
        subjectId: "",
      }));
    } catch (error) {
      console.error("CO-PO dashboard fetch error:", error);
      setScopeError(error.message || "Failed to load CO-PO dashboard data");
    } finally {
      setLoading(false);
      setRoleScopeLoading(false);
    }
  };
  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    if (name === "collegeId" && !isSuperAdmin) return;
    const updated = {
      ...filters,
      [name]: value
    };
    if (name === "collegeId") {
      updated.departmentId = "";
      updated.branchId = "";
      updated.subjectId = "";
    }
    if (name === "departmentId") {
      updated.branchId = "";
      updated.subjectId = "";
    }
    if (name === "branchId") {
      updated.subjectId = "";
    }
    setFilters(updated);
  };
  const clearFilters = () => {
    setFilters({
      collegeId: isSuperAdmin ? "" : scopedCollegeId,
      departmentId: "",
      branchId: "",
      subjectId: "",
      status: "All",
      searchText: "",
    });
  };
  const filteredDepartments = useMemo(() => {
    return departments.filter((department) =>
      filters.collegeId ? department.collegeId === filters.collegeId : true
    );
  }, [departments, filters.collegeId]);
  const filteredBranches = useMemo(() => {
    return branches.filter((branch) =>
      filters.departmentId ? branch.departmentId === filters.departmentId : true
    );
  }, [branches, filters.departmentId]);
  const filteredSubjects = useMemo(() => {
    return subjects.filter((subject) => {
      const collegeMatch = filters.collegeId
        ? subject.collegeId === filters.collegeId
        : true;
      const departmentMatch = filters.departmentId
        ? subject.departmentId === filters.departmentId
        : true;
      const branchMatch = filters.branchId
        ? subject.branchId === filters.branchId
        : true;
      return collegeMatch && departmentMatch && branchMatch;
    });
  }, [subjects, filters]);
  const getSubjectById = (subjectId) =>
    subjects.find((subject) => subject.id === subjectId);
  const getCollegeById = (collegeId) =>
    colleges.find((college) => college.id === collegeId);
  const getDepartmentById = (departmentId) =>
    departments.find((department) => department.id === departmentId);
  const getBranchById = (branchId) =>
    branches.find((branch) => branch.id === branchId);
  const getOutcomeCode = (outcome) =>
    outcome?.outcomeCode ||
    outcome?.poCode ||
    outcome?.psoCode ||
    outcome?.peoCode ||
    outcome?.code ||
    "";
  const getOutcomeTitle = (outcome) =>
    outcome?.outcomeTitle ||
    outcome?.poTitle ||
    outcome?.psoTitle ||
    outcome?.peoTitle ||
    outcome?.title ||
    "";
  const getAttainmentByCoId = (coId) => {
    return coAttainments.find(
      (item) =>
        item.coId === coId ||
        item.courseOutcomeId === coId ||
        item.co_id === coId
    );
  };
  const getCOMappings = (coId) => {
    return coPoMappings.filter(
      (item) =>
        item.coId === coId ||
        item.courseOutcomeId === coId ||
        item.co_id === coId
    );
  };
  const getFinalAttainment = (attainment) => {
    if (!attainment) return 0;
    return Number(
      attainment.finalAttainment ||
        attainment.overallAttainment ||
        attainment.attainment ||
        attainment.totalAttainment ||
        0
    );
  };
  const getInternalAttainment = (attainment) => {
    if (!attainment) return 0;
    return Number(
      attainment.internalAttainment ||
        attainment.internal ||
        attainment.iaAttainment ||
        0
    );
  };
  const getExternalAttainment = (attainment) => {
    if (!attainment) return 0;
    return Number(
      attainment.externalAttainment ||
        attainment.external ||
        attainment.universityAttainment ||
        0
    );
  };
  const getTargetValue = (co, attainment) => {
    return Number(
      attainment?.target ||
        attainment?.targetPercentage ||
        co?.target ||
        co?.targetAttainment ||
        0
    );
  };
  const getCOStatus = (co) => {
    const attainment = getAttainmentByCoId(co.id);
    const finalValue = getFinalAttainment(attainment);
    const targetValue = getTargetValue(co, attainment);
    if (!attainment || finalValue === 0) return "Not Calculated";
    if (finalValue >= targetValue) return "Achieved";
    return "Not Achieved";
  };
  const enrichedCOData = useMemo(() => {
    return courseOutcomes.map((co) => {
      const subject = getSubjectById(co.subjectId);
      const college = getCollegeById(co.collegeId || subject?.collegeId);
      const department = getDepartmentById(co.departmentId || subject?.departmentId);
      const branch = getBranchById(co.branchId || subject?.branchId);
      const attainment = getAttainmentByCoId(co.id);
      const mappings = getCOMappings(co.id);
      const finalAttainment = getFinalAttainment(attainment);
      const internalAttainment = getInternalAttainment(attainment);
      const externalAttainment = getExternalAttainment(attainment);
      const target = getTargetValue(co, attainment);
      const status = getCOStatus(co);
      const mappedOutcomes = mappings.map((mapping) => {
        const outcomeId =
          mapping.outcomeId ||
          mapping.programOutcomeId ||
          mapping.poId ||
          mapping.psoId ||
          mapping.peoId ||
          "";
        const outcome = programOutcomes.find((po) => po.id === outcomeId);
        return {
          outcomeId,
          outcomeType: mapping.outcomeType || outcome?.outcomeType || "",
          outcomeCode: mapping.outcomeCode || getOutcomeCode(outcome),
          outcomeTitle: mapping.outcomeTitle || getOutcomeTitle(outcome),
          mappingLevel: Number(mapping.mappingLevel || mapping.weight || 0)
        };
      });
      return {
        ...co,
        collegeId: co.collegeId || subject?.collegeId || "",
        departmentId: co.departmentId || subject?.departmentId || "",
        branchId: co.branchId || subject?.branchId || "",
        subjectId: co.subjectId || "",
        collegeName: co.collegeName || getCollegeName(college),
        departmentName: co.departmentName || getDepartmentName(department),
        branchName: co.branchName || getBranchName(branch),
        subjectName: co.subjectName || getSubjectName(subject),
        subjectCode: co.subjectCode || getSubjectCode(subject),
        coCode: co.coCode || co.code || "",
        coTitle: co.coTitle || co.title || "",
        coDescription: co.coDescription || co.description || "",
        internalAttainment,
        externalAttainment,
        finalAttainment,
        target,
        status,
        mappedOutcomes
      };
    });
  }, [
    courseOutcomes,
    subjects,
    colleges,
    departments,
    branches,
    coAttainments,
    coPoMappings,
    programOutcomes
  ]);
  const filteredCOData = useMemo(() => {
    return enrichedCOData.filter((co) => {
      const collegeMatch = filters.collegeId
        ? co.collegeId === filters.collegeId
        : true;
      const departmentMatch = filters.departmentId
        ? co.departmentId === filters.departmentId
        : true;
      const branchMatch = filters.branchId ? co.branchId === filters.branchId : true;
      const subjectMatch = filters.subjectId
        ? co.subjectId === filters.subjectId
        : true;
      const statusMatch =
        filters.status === "All" ? true : co.status === filters.status;
      const text = `
        ${co.collegeName || ""}
        ${co.departmentName || ""}
        ${co.branchName || ""}
        ${co.subjectName || ""}
        ${co.subjectCode || ""}
        ${co.coCode || ""}
        ${co.coTitle || ""}
        ${co.coDescription || ""}
        ${co.status || ""}
        ${(co.mappedOutcomes || []).map((item) => item.outcomeCode).join(" ")}
      `.toLowerCase();
      return (
        collegeMatch &&
        departmentMatch &&
        branchMatch &&
        subjectMatch &&
        statusMatch &&
        text.includes(filters.searchText.toLowerCase())
      );
    });
  }, [enrichedCOData, filters]);
  const filteredOutcomeData = useMemo(() => {
    return programOutcomes.filter((outcome) => {
      const collegeMatch = filters.collegeId
        ? outcome.collegeId === filters.collegeId
        : true;
      const departmentMatch = filters.departmentId
        ? outcome.departmentId === filters.departmentId
        : true;
      const branchMatch = filters.branchId
        ? outcome.branchId === filters.branchId
        : true;
      const text = `
        ${outcome.outcomeType || ""}
        ${outcome.outcomeCode || ""}
        ${outcome.poCode || ""}
        ${outcome.psoCode || ""}
        ${outcome.peoCode || ""}
        ${outcome.outcomeTitle || ""}
        ${outcome.poTitle || ""}
        ${outcome.psoTitle || ""}
        ${outcome.peoTitle || ""}
      `.toLowerCase();
      return (
        collegeMatch &&
        departmentMatch &&
        branchMatch &&
        text.includes(filters.searchText.toLowerCase())
      );
    });
  }, [programOutcomes, filters]);
  const poAttainmentData = useMemo(() => {
    return filteredOutcomeData.map((outcome) => {
      const outcomeId = outcome.id;
      const mappings = coPoMappings.filter((mapping) => {
        const mappedOutcomeId =
          mapping.outcomeId ||
          mapping.programOutcomeId ||
          mapping.poId ||
          mapping.psoId ||
          mapping.peoId ||
          "";
        return mappedOutcomeId === outcomeId;
      });
      let totalWeightedAttainment = 0;
      let totalWeight = 0;
      let mappedCOCount = 0;
      let achievedCOCount = 0;
      mappings.forEach((mapping) => {
        const coId = mapping.coId || mapping.courseOutcomeId || mapping.co_id || "";
        const co = enrichedCOData.find((item) => item.id === coId);
        if (!co) return;
        const collegeMatch = filters.collegeId
          ? co.collegeId === filters.collegeId
          : true;
        const departmentMatch = filters.departmentId
          ? co.departmentId === filters.departmentId
          : true;
        const branchMatch = filters.branchId
          ? co.branchId === filters.branchId
          : true;
        const subjectMatch = filters.subjectId
          ? co.subjectId === filters.subjectId
          : true;
        if (!collegeMatch || !departmentMatch || !branchMatch || !subjectMatch) {
          return;
        }
        const weight = Number(mapping.mappingLevel || mapping.weight || 1);
        const attainment = Number(co.finalAttainment || 0);
        totalWeightedAttainment += attainment * weight;
        totalWeight += weight;
        mappedCOCount += 1;
        if (co.status === "Achieved") {
          achievedCOCount += 1;
        }
      });
      const poAttainment =
        totalWeight > 0
          ? Number((totalWeightedAttainment / totalWeight).toFixed(2))
          : 0;
      return {
        id: outcome.id,
        outcomeType: outcome.outcomeType || "",
        outcomeCode: getOutcomeCode(outcome),
        outcomeTitle: getOutcomeTitle(outcome),
        mappedCOCount,
        achievedCOCount,
        poAttainment,
        status:
          mappedCOCount === 0
            ? "Not Calculated"
            : achievedCOCount === mappedCOCount
            ? "Achieved"
            : "In Progress"
      };
    });
  }, [filteredOutcomeData, coPoMappings, enrichedCOData, filters]);
  const stats = useMemo(() => {
    const totalCO = filteredCOData.length;
    const achievedCO = filteredCOData.filter(
      (co) => co.status === "Achieved"
    ).length;
    const notAchievedCO = filteredCOData.filter(
      (co) => co.status === "Not Achieved"
    ).length;
    const notCalculatedCO = filteredCOData.filter(
      (co) => co.status === "Not Calculated"
    ).length;
    const mappedCO = filteredCOData.filter(
      (co) => co.mappedOutcomes.length > 0
    ).length;
    const totalPO = poAttainmentData.length;
    const achievedPO = poAttainmentData.filter(
      (po) => po.status === "Achieved"
    ).length;
    const avgCOAttainment =
      totalCO > 0
        ? (
            filteredCOData.reduce(
              (sum, item) => sum + Number(item.finalAttainment || 0),
              0
            ) / totalCO
          ).toFixed(2)
        : 0;
    const avgPOAttainment =
      totalPO > 0
        ? (
            poAttainmentData.reduce(
              (sum, item) => sum + Number(item.poAttainment || 0),
              0
            ) / totalPO
          ).toFixed(2)
        : 0;
    return {
      totalCO,
      achievedCO,
      notAchievedCO,
      notCalculatedCO,
      mappedCO,
      totalPO,
      achievedPO,
      avgCOAttainment,
      avgPOAttainment
    };
  }, [filteredCOData, poAttainmentData]);
  const coRadarData = useMemo(() => {
    return filteredCOData.slice(0, 8).map((co) => ({
      coCode: co.coCode || "CO",
      attainment: Number(co.finalAttainment || 0),
      target: Number(co.target || 0)
    }));
  }, [filteredCOData]);
  const subjectWiseAnalytics = useMemo(() => {
    const map = {};
    filteredCOData.forEach((co) => {
      const key = co.subjectId || "unknown";
      if (!map[key]) {
        map[key] = {
          subjectId: key,
          subjectName: co.subjectName || "-",
          subjectCode: co.subjectCode || "-",
          totalCO: 0,
          achievedCO: 0,
          notAchievedCO: 0,
          totalInternal: 0,
          totalExternal: 0,
          totalFinal: 0
        };
      }
      map[key].totalCO += 1;
      map[key].totalInternal += Number(co.internalAttainment || 0);
      map[key].totalExternal += Number(co.externalAttainment || 0);
      map[key].totalFinal += Number(co.finalAttainment || 0);
      if (co.status === "Achieved") map[key].achievedCO += 1;
      if (co.status === "Not Achieved") map[key].notAchievedCO += 1;
    });
    return Object.values(map).map((item) => ({
      ...item,
      avgInternal:
        item.totalCO > 0 ? Number((item.totalInternal / item.totalCO).toFixed(2)) : 0,
      avgExternal:
        item.totalCO > 0 ? Number((item.totalExternal / item.totalCO).toFixed(2)) : 0,
      avgFinal:
        item.totalCO > 0 ? Number((item.totalFinal / item.totalCO).toFixed(2)) : 0
    }));
  }, [filteredCOData]);
  const departmentTrendData = useMemo(() => {
    const map = {};
    filteredCOData.forEach((co) => {
      const key = co.departmentId || "unknown";
      if (!map[key]) {
        map[key] = {
          departmentId: key,
          departmentName: co.departmentName || "-",
          totalCO: 0,
          achievedCO: 0,
          totalFinal: 0
        };
      }
      map[key].totalCO += 1;
      map[key].totalFinal += Number(co.finalAttainment || 0);
      if (co.status === "Achieved") {
        map[key].achievedCO += 1;
      }
    });
    return Object.values(map).map((item) => ({
      ...item,
      avgAttainment:
        item.totalCO > 0 ? Number((item.totalFinal / item.totalCO).toFixed(2)) : 0,
      achievementRate:
        item.totalCO > 0 ? Number(((item.achievedCO / item.totalCO) * 100).toFixed(2)) : 0
    }));
  }, [filteredCOData]);
  const poHeatmapRows = useMemo(() => {
    const outcomeList = poAttainmentData.filter(
      (item) => item.outcomeType === "PO" || item.outcomeType === "PSO"
    );
    return outcomeList;
  }, [poAttainmentData]);
  const getHeatmapClass = (value) => {
    const num = Number(value || 0);
    if (num >= 80) return "bg-success text-white";
    if (num >= 60) return "bg-primary text-white";
    if (num >= 40) return "bg-warning";
    if (num > 0) return "bg-danger text-white";
    return "bg-light";
  };
  const exportToCSV = () => {
    if (!canExport) {
      alert("You do not have Export permission.");
      return;
    }
    if (!isSuperAdmin && !canAccessCollege(filters.collegeId)) {
      alert("You cannot export CO-PO data for another college.");
      return;
    }
    if (filteredCOData.length === 0) {
      alert("No data available to export");
      return;
    }
    const headers = [
      "collegeName",
      "departmentName",
      "branchName",
      "subjectName",
      "subjectCode",
      "coCode",
      "coTitle",
      "internalAttainment",
      "externalAttainment",
      "finalAttainment",
      "target",
      "status",
      "mappedOutcomes"
    ];
    const rows = [headers.join(",")];
    filteredCOData.forEach((row) => {
      const values = headers.map((header) => {
        let value = row[header] ?? "";
        if (header === "mappedOutcomes") {
          value = row.mappedOutcomes
            .map(
              (item) =>
                `${item.outcomeType}-${item.outcomeCode}(${item.mappingLevel})`
            )
            .join(" | ");
        }
        return `"${String(value).replace(/"/g, '""')}"`;
      });
      rows.push(values.join(","));
    });
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "CO_PO_Attainment_Dashboard.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  if (permissionLoading || !authReady || roleScopeLoading) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading CO-PO Attainment Dashboard...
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
            <li className="breadcrumb-item">OBE Hub</li>
            <li className="breadcrumb-item active">CO-PO Attainment Dashboard</li>
          </ol>
        </div>
        <div className="content-wrapper">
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
    );
  }
  return (
    <div className="container-fluid co-po-attainment-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">OBE Hub</li>
          <li className="breadcrumb-item active">CO-PO Attainment Dashboard</li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-warning">
            {scopeError}
          </div>
        )}
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>CO-PO Attainment Dashboard Manager</u>
                </div>
              </div>
              <div className="card-body">
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control defineDrop"
                        name="collegeId"
                        value={filters.collegeId}
                        onChange={handleFilterChange}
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
                        value={
                          colleges.find((college) => college.id === filters.collegeId)
                            ? getCollegeName(
                                colleges.find(
                                  (college) => college.id === filters.collegeId
                                )
                              )
                            : loggedInUser?.collegeName || "-"
                        }
                        readOnly
                      />
                    )}
                    <small className="text-muted d-block mt-1">
                      Active Role: <strong>{activeRole || "-"}</strong>
                      {isFacultyRole && " — mapped subjects only"}
                    </small>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="departmentId"
                      value={filters.departmentId}
                      onChange={handleFilterChange}
                    >
                      <option value="">All Departments</option>
                      {filteredDepartments.map((department) => (
                        <option key={department.id} value={department.id}>
                          {getDepartmentName(department)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="branchId"
                      value={filters.branchId}
                      onChange={handleFilterChange}
                    >
                      <option value="">All Branches</option>
                      {filteredBranches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {getBranchName(branch)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="subjectId"
                      value={filters.subjectId}
                      onChange={handleFilterChange}
                    >
                      <option value="">All Subjects</option>
                      {filteredSubjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>
                          {getSubjectName(subject)}
                          {getSubjectCode(subject)
                            ? ` - ${getSubjectCode(subject)}`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    <select
                      className="form-control defineDrop"
                      name="status"
                      value={filters.status}
                      onChange={handleFilterChange}
                    >
                      {ATTAINMENT_STATUS.map((status, index) => (
                        <option key={index} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-5 mb-2">
                    <input
                      className="form-control"
                      name="searchText"
                      placeholder="Search subject, CO, PO, status"
                      value={filters.searchText}
                      onChange={handleFilterChange}
                    />
                  </div>
                  <div className="col-12 col-md-2 mb-2">
                    <button className="btn btn-secondary w-100" onClick={clearFilters}>
                      Clear
                    </button>
                  </div>
                  <div className="col-6 col-md-1 mb-2">
                    <button
                      className="btn btn-primary w-100 defineButton"
                      onClick={() => { if (canView) fetchDashboardData(); }}
                    >
                      ↻
                    </button>
                  </div>
                  {canExport && (
                    <div className="col-6 col-md-1 mb-2">
                      <button className="btn btn-success w-100" onClick={exportToCSV}>
                        CSV
                      </button>
                    </div>
                  )}
                </div>
                {loading ? (
                  <div className="alert alert-info">
                    Loading CO-PO attainment dashboard...
                  </div>
                ) : (
                  <>
                    <div className="row mb-3">
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>Total CO:</b> {stats.totalCO}
                          <br />
                          <small>Mapped CO: {stats.mappedCO}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Achieved CO:</b> {stats.achievedCO}
                          <br />
                          <small>Avg CO: {stats.avgCOAttainment}%</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>Not Achieved:</b> {stats.notAchievedCO}
                          <br />
                          <small>Not Calculated: {stats.notCalculatedCO}</small>
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>Total PO/PSO/PEO:</b> {stats.totalPO}
                          <br />
                          <small>Avg Outcome: {stats.avgPOAttainment}%</small>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-success mb-0">
                          <b>Achieved Outcomes:</b> {stats.achievedPO}
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-info mb-0">
                          <b>Subjects:</b> {subjectWiseAnalytics.length}
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-warning mb-0">
                          <b>Departments:</b> {departmentTrendData.length}
                        </div>
                      </div>
                      <div className="col-12 col-md-3 mb-2">
                        <div className="alert alert-primary mb-0">
                          <b>Mapping Coverage:</b>{" "}
                          {stats.totalCO > 0
                            ? `${((stats.mappedCO / stats.totalCO) * 100).toFixed(2)}%`
                            : "0%"}
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>CO Attainment Radar Chart</u>
                            </div>
                          </div>
                          <div className="card-body">
                            {coRadarData.length === 0 ? (
                              <div className="alert alert-warning mb-0">
                                No CO attainment data found for radar chart
                              </div>
                            ) : (
                              <div style={{ width: "100%", height: 350 }}>
                                <ResponsiveContainer>
                                  <RadarChart data={coRadarData}>
                                    <PolarGrid />
                                    <PolarAngleAxis dataKey="coCode" />
                                    <PolarRadiusAxis angle={30} domain={[0, 100]} />
                                    <Radar
                                      name="Attainment"
                                      dataKey="attainment"
                                      stroke="#0d6efd"
                                      fill="#0d6efd"
                                      fillOpacity={0.3}
                                    />
                                    <Radar
                                      name="Target"
                                      dataKey="target"
                                      stroke="#198754"
                                      fill="#198754"
                                      fillOpacity={0.15}
                                    />
                                    <Tooltip />
                                  </RadarChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Subject-wise Analytics</u>
                            </div>
                          </div>
                          <div className="card-body">
                            {subjectWiseAnalytics.length === 0 ? (
                              <div className="alert alert-warning mb-0">
                                No subject analytics found
                              </div>
                            ) : (
                              <div style={{ width: "100%", height: 350 }}>
                                <ResponsiveContainer>
                                  <BarChart data={subjectWiseAnalytics}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="subjectCode" />
                                    <YAxis domain={[0, 100]} />
                                    <Tooltip />
                                    <Bar dataKey="avgInternal" name="Internal" fill="#0d6efd" />
                                    <Bar dataKey="avgExternal" name="External" fill="#ffc107" />
                                    <Bar dataKey="avgFinal" name="Final" fill="#198754" />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Department Attainment Trends</u>
                            </div>
                          </div>
                          <div className="card-body">
                            {departmentTrendData.length === 0 ? (
                              <div className="alert alert-warning mb-0">
                                No department trend data found
                              </div>
                            ) : (
                              <div style={{ width: "100%", height: 350 }}>
                                <ResponsiveContainer>
                                  <LineChart data={departmentTrendData}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="departmentName" />
                                    <YAxis domain={[0, 100]} />
                                    <Tooltip />
                                    <Line
                                      type="monotone"
                                      dataKey="avgAttainment"
                                      name="Avg Attainment"
                                      stroke="#0d6efd"
                                    />
                                    <Line
                                      type="monotone"
                                      dataKey="achievementRate"
                                      name="Achievement Rate"
                                      stroke="#198754"
                                    />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>PO Heatmap</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Type</th>
                                    <th>Outcome</th>
                                    <th>Mapped CO</th>
                                    <th>Achieved CO</th>
                                    <th>Attainment</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {poHeatmapRows.length === 0 ? (
                                    <tr>
                                      <td colSpan="6" className="text-center">
                                        No PO heatmap data found
                                      </td>
                                    </tr>
                                  ) : (
                                    poHeatmapRows.map((item) => (
                                      <tr key={item.id}>
                                        <td>{item.outcomeType}</td>
                                        <td>
                                          <b>{item.outcomeCode}</b>
                                          <br />
                                          <small>{item.outcomeTitle}</small>
                                        </td>
                                        <td>{item.mappedCOCount}</td>
                                        <td>{item.achievedCOCount}</td>
                                        <td className={getHeatmapClass(item.poAttainment)}>
                                          {item.poAttainment}%
                                        </td>
                                        <td>{item.status}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                            <small>
                              Heatmap: Green ≥ 80%, Blue ≥ 60%, Yellow ≥ 40%, Red below 40%.
                            </small>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="row mb-4">
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Subject-wise CO Summary</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Subject</th>
                                    <th>Code</th>
                                    <th>Total CO</th>
                                    <th>Achieved</th>
                                    <th>Not Achieved</th>
                                    <th>Avg Final</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {subjectWiseAnalytics.length === 0 ? (
                                    <tr>
                                      <td colSpan="6" className="text-center">
                                        No subject-wise record found
                                      </td>
                                    </tr>
                                  ) : (
                                    subjectWiseAnalytics.map((item) => (
                                      <tr key={item.subjectId}>
                                        <td>{item.subjectName}</td>
                                        <td>{item.subjectCode}</td>
                                        <td>{item.totalCO}</td>
                                        <td>{item.achievedCO}</td>
                                        <td>{item.notAchievedCO}</td>
                                        <td>{item.avgFinal}%</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-12 col-md-6 mb-3">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>Department-wise Trend Summary</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>Department</th>
                                    <th>Total CO</th>
                                    <th>Achieved CO</th>
                                    <th>Avg Attainment</th>
                                    <th>Achievement Rate</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {departmentTrendData.length === 0 ? (
                                    <tr>
                                      <td colSpan="5" className="text-center">
                                        No department trend found
                                      </td>
                                    </tr>
                                  ) : (
                                    departmentTrendData.map((item) => (
                                      <tr key={item.departmentId}>
                                        <td>{item.departmentName}</td>
                                        <td>{item.totalCO}</td>
                                        <td>{item.achievedCO}</td>
                                        <td>{item.avgAttainment}%</td>
                                        <td>{item.achievementRate}%</td>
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
                      <div className="col-12 col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title">
                              <u>CO Attainment Detailed Report</u>
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="table-responsive">
                              <table className="table table-bordered table-hover">
                                <thead>
                                  <tr>
                                    <th>College</th>
                                    <th>Department</th>
                                    <th>Branch</th>
                                    <th>Subject</th>
                                    <th>CO</th>
                                    <th>Internal</th>
                                    <th>External</th>
                                    <th>Final</th>
                                    <th>Target</th>
                                    <th>Mapped Outcomes</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredCOData.length === 0 ? (
                                    <tr>
                                      <td colSpan="11" className="text-center">
                                        No CO attainment record found
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredCOData.map((co) => (
                                      <tr key={co.id}>
                                        <td>{co.collegeName}</td>
                                        <td>{co.departmentName}</td>
                                        <td>{co.branchName}</td>
                                        <td>
                                          {co.subjectName}
                                          <br />
                                          <small>{co.subjectCode}</small>
                                        </td>
                                        <td>
                                          <b>{co.coCode}</b>
                                          <br />
                                          <small>{co.coTitle}</small>
                                        </td>
                                        <td>{co.internalAttainment}%</td>
                                        <td>{co.externalAttainment}%</td>
                                        <td>{co.finalAttainment}%</td>
                                        <td>{co.target}%</td>
                                        <td>
                                          {co.mappedOutcomes.length === 0
                                            ? "-"
                                            : co.mappedOutcomes
                                                .map(
                                                  (item) =>
                                                    `${item.outcomeType}-${item.outcomeCode} (${item.mappingLevel})`
                                                )
                                                .join(", ")}
                                        </td>
                                        <td>{co.status}</td>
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
        .co-po-attainment-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .co-po-attainment-page .table-responsive .table {
          min-width: 760px;
        }
        .co-po-attainment-page .recharts-responsive-container {
          min-width: 0;
        }
        @media (max-width: 767px) {
          .co-po-attainment-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .co-po-attainment-page .form-control,
          .co-po-attainment-page .btn {
            min-width: 0;
          }
          .co-po-attainment-page .card-body {
            overflow-wrap: anywhere;
          }
          .co-po-attainment-page .btn {
            white-space: normal;
          }
          .co-po-attainment-page .recharts-wrapper,
          .co-po-attainment-page .recharts-surface {
            max-width: 100%;
          }
        }
      `}</style>
    </div>
  );
};
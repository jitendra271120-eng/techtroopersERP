import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db } from "../firebase/firebase";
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

export const AdminFacultyLeaveCredit = () => {
  const today = new Date().toISOString().split("T")[0];

  /* ============================================================
     PAGE PERMISSIONS / ACTIVE ROLE
  ============================================================ */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";

  /* ============================================================
     AUTH / LOGIN SCOPE
  ============================================================ */

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  /* ============================================================
     MASTER / FILTER STATE
  ============================================================ */

  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState("");

  const [leavePolicies, setLeavePolicies] = useState([]);
  const [facultyList, setFacultyList] = useState([]);

  const [loadingMasters, setLoadingMasters] = useState(false);

  /* ============================================================
     CREDIT STATE
  ============================================================ */

  const [selectedPolicyId, setSelectedPolicyId] = useState("");
  const [creditValue, setCreditValue] = useState(0);
  const [selectedFaculty, setSelectedFaculty] = useState("");
  const [creditRemarks, setCreditRemarks] = useState("");

  const [creditingSingle, setCreditingSingle] = useState(false);
  const [creditingAll, setCreditingAll] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({
    done: 0,
    total: 0,
  });

  /* ============================================================
     SEARCH / BALANCE STATE
  ============================================================ */

  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [selectedSearchFaculty, setSelectedSearchFaculty] =
    useState(null);
  const [searchResult, setSearchResult] = useState(null);
  const [loadingBalance, setLoadingBalance] = useState(false);

  /* ============================================================
     DEDUCTION STATE
  ============================================================ */

  const [decreaseType, setDecreaseType] = useState("");
  const [decreaseValue, setDecreaseValue] = useState("");
  const [deductionRemarks, setDeductionRemarks] = useState("");
  const [deducting, setDeducting] = useState(false);

  /* ============================================================
     LOGIN PROFILE
  ============================================================ */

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
          clearRoleScopedData();
          setScopeError(
            "Please login to ERP to access Faculty Leave Credit."
          );
          setAuthReady(true);
          return;
        }

        try {
          let profile = null;

          const directSnap = await getDoc(
            doc(db, "users", firebaseUser.uid)
          );

          if (directSnap.exists()) {
            profile = {
              id: directSnap.id,
              ...directSnap.data(),
            };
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
            setScopeError(
              "ERP user profile not found for the logged-in account."
            );
          } else {
            setLoggedInUser(profile);
          }
        } catch (error) {
          console.error(
            "Faculty leave credit profile load error:",
            error
          );

          setLoggedInUser(null);
          setScopeError(
            "Unable to load the logged-in ERP user profile."
          );
        } finally {
          setAuthReady(true);
        }
      }
    );

    return () => unsubscribe();
  }, []);

  /* ============================================================
     ACTIVE ROLE INITIALIZATION
  ============================================================ */

  useEffect(() => {
    if (permissionLoading || !authReady) {
      return;
    }

    clearRoleScopedData();

    if (!canView || !loggedInUser) {
      return;
    }

    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    loggedInUser?.id,
  ]);

  /* ============================================================
     RESET WHEN COLLEGE CHANGES
  ============================================================ */

  useEffect(() => {
    resetCollegeData();

    if (canView && collegeId) {
      loadCollegeData(collegeId);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collegeId, activeRole, canView, scopedCollegeId]);

  /* ============================================================
     ROLE / COLLEGE / USER SCOPE
  ============================================================ */

  const clearRoleScopedData = () => {
    setColleges([]);
    setCollegeId("");
    setScopedCollegeId("");
    resetCollegeData();
  };

  const resetCollegeData = () => {
    setLeavePolicies([]);
    setFacultyList([]);

    setSelectedPolicyId("");
    setCreditValue(0);
    setSelectedFaculty("");
    setCreditRemarks("");

    setSearch("");
    setSuggestions([]);
    setSelectedSearchFaculty(null);
    setSearchResult(null);

    setDecreaseType("");
    setDecreaseValue("");
    setDeductionRemarks("");

    setBulkProgress({
      done: 0,
      total: 0,
    });
  };

  const resolveOwnCollege = async (profile = loggedInUser) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string"
        ? profile.college
        : "") ||
      profile?.collegeName ||
      "";

    if (!collegeKey) {
      return null;
    }

    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(collegeKey))
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data(),
        };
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
          query(
            collection(db, "colleges"),
            where(field, "==", collegeKey)
          )
        );

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data(),
          };
        }
      } catch (error) {
        console.warn(
          `College lookup failed for ${field}:`,
          error
        );
      }
    }

    return null;
  };

  const canAccessCollege = (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (isSuperAdmin) {
      return true;
    }

    const allowedCollegeId =
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);

    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };

  const isOwnFaculty = (faculty) => {
    if (!faculty || !loggedInUser) {
      return false;
    }

    const authUid = getAuth().currentUser?.uid || "";

    const allowedIds = [
      loggedInUser.id,
      loggedInUser.uid,
      authUid,
    ]
      .filter(Boolean)
      .map(String);

    const targetId = String(
      faculty.id ||
        faculty.userId ||
        faculty.uid ||
        ""
    );

    if (targetId && allowedIds.includes(targetId)) {
      return true;
    }

    const myCode = clean(
      loggedInUser.facultyCode ||
        loggedInUser.employeeCode ||
        loggedInUser.employeeId ||
        loggedInUser.code
    ).toLowerCase();

    const facultyCode = clean(
      faculty.facultyCode ||
        faculty.employeeCode ||
        faculty.employeeId ||
        faculty.code
    ).toLowerCase();

    if (
      myCode &&
      facultyCode &&
      myCode === facultyCode
    ) {
      return true;
    }

    const myEmail = clean(loggedInUser.email).toLowerCase();
    const facultyEmail = clean(faculty.email).toLowerCase();

    return Boolean(
      myEmail &&
        facultyEmail &&
        myEmail === facultyEmail
    );
  };

  const canAccessFaculty = (faculty) => {
    if (!canView || !faculty) {
      return false;
    }

    const facultyCollegeId =
      clean(faculty.collegeId) || clean(collegeId);

    if (
      facultyCollegeId &&
      !canAccessCollege(facultyCollegeId)
    ) {
      return false;
    }

    if (isFacultyRole) {
      return isOwnFaculty(faculty);
    }

    return true;
  };

  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");

      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "colleges"));

        const data = snap.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .sort((a, b) =>
            String(a.name || "").localeCompare(
              String(b.name || "")
            )
          );

        setColleges(data);
        setScopedCollegeId("");
        return;
      }

      const ownCollege = await resolveOwnCollege(loggedInUser);

      if (!ownCollege) {
        setColleges([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }

      setColleges([ownCollege]);
      setScopedCollegeId(ownCollege.id);
      setCollegeId(ownCollege.id);
    } catch (error) {
      console.error(
        "Faculty leave credit role scope error:",
        error
      );

      setScopeError(
        error.message ||
          "Unable to prepare Faculty Leave Credit access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

  /* ============================================================
     LOAD POLICIES + FACULTY
  ============================================================ */

  const loadCollegeData = async (
    targetCollegeId = collegeId
  ) => {
    if (!targetCollegeId || !canView) {
      return;
    }

    if (!canAccessCollege(targetCollegeId)) {
      setScopeError(
        "You cannot access leave balances for another college."
      );
      return;
    }

    try {
      setLoadingMasters(true);

      const [, facultyData] = await Promise.all([
        fetchPolicies(targetCollegeId),
        fetchFaculty(targetCollegeId),
      ]);

      if (isFacultyRole && facultyData.length === 1) {
        const ownFaculty = facultyData[0];

        setSelectedFaculty(ownFaculty.id);
        setSelectedSearchFaculty(ownFaculty);
        setSearch(
          `${ownFaculty.name || ""}${
            ownFaculty.facultyCode
              ? ` (${ownFaculty.facultyCode})`
              : ""
          }`
        );

        await refreshSelectedFacultyBalance(ownFaculty);
      }
    } catch (error) {
      alert(
        "Unable to load college data: " + error.message
      );
    } finally {
      setLoadingMasters(false);
    }
  };

  /* ============================================================
     FETCH LEAVE POLICIES
  ============================================================ */

  const fetchPolicies = async (
    targetCollegeId = collegeId
  ) => {
    if (
      !targetCollegeId ||
      !canAccessCollege(targetCollegeId)
    ) {
      setLeavePolicies([]);
      return [];
    }

    const policyQuery = query(
      collection(db, "leave_credits"),
      where("collegeId", "==", targetCollegeId)
    );

    const snap = await getDocs(policyQuery);

    const data = snap.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));

    data.sort((a, b) =>
      getLeaveName(a).localeCompare(getLeaveName(b))
    );

    setLeavePolicies(data);
    return data;
  };

  /* ============================================================
     FETCH FACULTY
  ============================================================ */

  const fetchFaculty = async (
    targetCollegeId = collegeId
  ) => {
    if (
      !targetCollegeId ||
      !canAccessCollege(targetCollegeId)
    ) {
      setFacultyList([]);
      return [];
    }

    const facultyQuery = query(
      collection(db, "users"),
      where("collegeId", "==", targetCollegeId)
    );

    const snap = await getDocs(facultyQuery);

    let data = snap.docs
      .map((item) => ({
        id: item.id,
        ...item.data(),
      }))
      .filter((user) => {
        const singleRole = normalizeRole(user.role);

        const roles = Array.isArray(user.roles)
          ? user.roles.map((role) => normalizeRole(role))
          : [];

        const isFaculty =
          singleRole === "faculty" ||
          roles.includes("faculty");

        const isActive =
          user.status === undefined ||
          String(user.status).toLowerCase() === "active";

        return isFaculty && isActive;
      })
      .sort((a, b) =>
        String(a.name || "").localeCompare(
          String(b.name || "")
        )
      );

    if (isFacultyRole) {
      data = data.filter((faculty) =>
        isOwnFaculty(faculty)
      );
    }

    setFacultyList(data);
    return data;
  };

  /* ============================================================
     POLICY HELPERS
  ============================================================ */

  function getLeaveName(policy) {
    if (!policy) return "";

    if (policy.leaveType === "Other") {
      return String(
        policy.customLeaveType || "Other"
      ).trim();
    }

    return String(policy.leaveType || "").trim();
  }

  const isPolicyActive = (policy) => {
    if (!policy) return false;

    if (
      String(policy.status || "active").toLowerCase() ===
      "inactive"
    ) {
      return false;
    }

    if (policy.validFrom && policy.validFrom > today) {
      return false;
    }

    if (policy.validTill && policy.validTill < today) {
      return false;
    }

    return true;
  };

  const activePolicies = useMemo(() => {
    const map = new Map();

    leavePolicies
      .filter(isPolicyActive)
      .forEach((policy) => {
        const leaveName = getLeaveName(policy);

        if (!leaveName) return;

        if (!map.has(leaveName.toLowerCase())) {
          map.set(leaveName.toLowerCase(), policy);
        }
      });

    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leavePolicies, today]);

  const selectedPolicy = useMemo(
    () =>
      activePolicies.find(
        (policy) => policy.id === selectedPolicyId
      ) || null,
    [activePolicies, selectedPolicyId]
  );

  const selectedLeaveType = selectedPolicy
    ? getLeaveName(selectedPolicy)
    : "";

  const selectedPolicyMaxLimit = Number(
    selectedPolicy?.maxLimit || 0
  );

  const handlePolicyChange = (policyId) => {
    setSelectedPolicyId(policyId);

    const policy = activePolicies.find(
      (item) => item.id === policyId
    );

    if (!policy) {
      setCreditValue(0);
      return;
    }

    setCreditValue(Number(policy.creditValue || 0));
  };

  /* ============================================================
     BALANCE HELPERS
  ============================================================ */

  const getFacultyBalance = async (faculty) => {
    if (!faculty?.id) {
      return null;
    }

    if (!canAccessFaculty(faculty)) {
      throw new Error(
        "You cannot access this faculty leave balance."
      );
    }

    const balanceRef = doc(
      db,
      "faculty_leave_balance",
      faculty.id
    );

    const snap = await getDoc(balanceRef);

    if (snap.exists()) {
      return {
        id: snap.id,
        ...snap.data(),
      };
    }

    return {
      facultyId: faculty.id,
      facultyName: faculty.name || "",
      facultyCode: faculty.facultyCode || "",
      collegeId: faculty.collegeId || "",
      departmentId: faculty.departmentId || "",
      branchId: faculty.branchId || "",
      leaveBalances: {},
    };
  };

  const refreshSelectedFacultyBalance = async (faculty) => {
    if (!faculty?.id) {
      setSearchResult(null);
      return;
    }

    if (!canAccessFaculty(faculty)) {
      setSearchResult(null);
      alert(
        "You cannot access this faculty leave balance."
      );
      return;
    }

    try {
      setLoadingBalance(true);

      const balance = await getFacultyBalance(faculty);
      setSearchResult(balance);
    } catch (error) {
      alert(
        "Unable to load leave balance: " + error.message
      );
    } finally {
      setLoadingBalance(false);
    }
  };

  /* ============================================================
     TRANSACTION HELPER
     changeType = "credit" | "deduct"
  ============================================================ */

  const changeFacultyLeaveBalance = async ({
    faculty,
    leaveType,
    amount,
    changeType,
    policy = null,
    remarks = "",
    source = "manual",
  }) => {
    if (!faculty?.id) {
      throw new Error("Faculty record not found.");
    }

    if (!canAccessFaculty(faculty)) {
      throw new Error(
        "You cannot modify this faculty leave balance."
      );
    }

    if (isFacultyRole) {
      throw new Error(
        "Faculty role can view its own leave balance but cannot manually credit or deduct leave."
      );
    }

    if (changeType === "credit" && !canAdd) {
      throw new Error(
        "Add permission is required to credit leave."
      );
    }

    if (changeType === "deduct" && !canEdit) {
      throw new Error(
        "Edit permission is required to deduct or adjust leave."
      );
    }

    if (!leaveType) {
      throw new Error("Leave type is required.");
    }

    const numericAmount = Number(amount || 0);

    if (numericAmount <= 0) {
      throw new Error(
        "Leave value must be greater than 0."
      );
    }

    if (
      policy?.collegeId &&
      !canAccessCollege(policy.collegeId)
    ) {
      throw new Error(
        "The selected leave policy is outside your permitted college."
      );
    }

    const balanceRef = doc(
      db,
      "faculty_leave_balance",
      faculty.id
    );

    const transactionRef = doc(
      collection(db, "faculty_leave_transactions")
    );

    return await runTransaction(
      db,
      async (transaction) => {
        const balanceSnap = await transaction.get(
          balanceRef
        );

        const existingData = balanceSnap.exists()
          ? balanceSnap.data()
          : {};

        const balances = {
          ...(existingData.leaveBalances || {}),
        };

        const currentBalance = Number(
          balances[leaveType] || 0
        );

        let newBalance = currentBalance;

        if (changeType === "credit") {
          const maxLimit = Number(policy?.maxLimit || 0);

          if (
            maxLimit > 0 &&
            currentBalance >= maxLimit
          ) {
            return {
              status: "skipped",
              currentBalance,
              newBalance: currentBalance,
              reason: "Maximum limit already reached.",
            };
          }

          newBalance = currentBalance + numericAmount;

          if (maxLimit > 0 && newBalance > maxLimit) {
            newBalance = maxLimit;
          }
        }

        if (changeType === "deduct") {
          if (numericAmount > currentBalance) {
            throw new Error(
              `Not enough ${leaveType} balance. Available: ${currentBalance}`
            );
          }

          newBalance = currentBalance - numericAmount;
        }

        const actualChange =
          changeType === "credit"
            ? newBalance - currentBalance
            : currentBalance - newBalance;

        if (actualChange <= 0) {
          return {
            status: "skipped",
            currentBalance,
            newBalance,
            reason: "No balance change required.",
          };
        }

        balances[leaveType] = newBalance;

        const balancePayload = {
          facultyId: faculty.id,
          facultyName: faculty.name || "",
          facultyCode: faculty.facultyCode || "",
          email: faculty.email || "",
          mobile: faculty.mobile || "",
          collegeId: faculty.collegeId || collegeId,
          collegeName:
            faculty.collegeName ||
            colleges.find(
              (college) => college.id === collegeId
            )?.name ||
            "",
          departmentId: faculty.departmentId || "",
          departmentName: faculty.departmentName || "",
          branchId: faculty.branchId || "",
          branchName: faculty.branchName || "",
          leaveBalances: balances,
          updatedAt: serverTimestamp(),
        };

        if (balanceSnap.exists()) {
          transaction.set(
            balanceRef,
            balancePayload,
            {
              merge: true,
            }
          );
        } else {
          transaction.set(balanceRef, {
            ...balancePayload,
            createdAt: serverTimestamp(),
          });
        }

        transaction.set(transactionRef, {
          facultyId: faculty.id,
          facultyName: faculty.name || "",
          facultyCode: faculty.facultyCode || "",
          collegeId: faculty.collegeId || collegeId,
          collegeName:
            faculty.collegeName ||
            colleges.find(
              (college) => college.id === collegeId
            )?.name ||
            "",
          departmentId: faculty.departmentId || "",
          leaveType,
          changeType,
          requestedAmount: numericAmount,
          actualAmount: actualChange,
          previousBalance: currentBalance,
          newBalance,
          policyId: policy?.id || "",
          policyCreditValue: Number(
            policy?.creditValue || 0
          ),
          policyMaxLimit: Number(policy?.maxLimit || 0),
          remarks: String(remarks || "").trim(),
          source,
          createdAt: serverTimestamp(),
        });

        return {
          status: "updated",
          currentBalance,
          newBalance,
          actualChange,
        };
      }
    );
  };

  /* ============================================================
     CREDIT VALIDATION
  ============================================================ */

  const validateCredit = () => {
    if (!canAdd) {
      alert("You do not have Add permission.");
      return false;
    }

    if (isFacultyRole) {
      alert(
        "Faculty role cannot manually credit leave."
      );
      return false;
    }

    if (!collegeId) {
      alert("Please select a college.");
      return false;
    }

    if (!canAccessCollege(collegeId)) {
      alert(
        "You cannot manage leave balances for another college."
      );
      return false;
    }

    if (!selectedPolicy) {
      alert("Please select an active leave type.");
      return false;
    }

    if (
      selectedPolicy.collegeId &&
      selectedPolicy.collegeId !== collegeId
    ) {
      alert(
        "The selected policy does not belong to this college."
      );
      return false;
    }

    if (Number(creditValue) <= 0) {
      alert(
        "Credit value must be greater than 0."
      );
      return false;
    }

    if (
      selectedPolicyMaxLimit > 0 &&
      Number(creditValue) > selectedPolicyMaxLimit
    ) {
      alert(
        `Credit value cannot be greater than maximum limit ${selectedPolicyMaxLimit}.`
      );
      return false;
    }

    return true;
  };

  /* ============================================================
     CREDIT SINGLE FACULTY
  ============================================================ */

  const handleCreditSingle = async () => {
    if (!validateCredit()) {
      return;
    }

    const faculty = facultyList.find(
      (item) => item.id === selectedFaculty
    );

    if (!faculty) {
      alert("Please select faculty.");
      return;
    }

    if (!canAccessFaculty(faculty)) {
      alert(
        "You cannot credit leave for this faculty."
      );
      return;
    }

    try {
      setCreditingSingle(true);

      const result =
        await changeFacultyLeaveBalance({
          faculty,
          leaveType: selectedLeaveType,
          amount: creditValue,
          changeType: "credit",
          policy: selectedPolicy,
          remarks: creditRemarks,
          source: "single_credit",
        });

      if (result.status === "skipped") {
        alert(
          `${faculty.name}: ${result.reason}`
        );
      } else {
        alert(
          `${result.actualChange} ${selectedLeaveType} credited successfully to ${faculty.name}.`
        );
      }

      if (
        selectedSearchFaculty?.id === faculty.id
      ) {
        await refreshSelectedFacultyBalance(faculty);
      }
    } catch (error) {
      alert(
        "Unable to credit leave: " + error.message
      );
    } finally {
      setCreditingSingle(false);
    }
  };

  /* ============================================================
     CREDIT ALL FACULTY
  ============================================================ */

  const handleCreditAll = async () => {
    if (!validateCredit()) {
      return;
    }

    const allowedFaculty = facultyList.filter(
      (faculty) => canAccessFaculty(faculty)
    );

    if (!allowedFaculty.length) {
      alert(
        "No active faculty found for the selected college."
      );
      return;
    }

    if (
      !window.confirm(
        `Credit ${creditValue} ${selectedLeaveType} to ${allowedFaculty.length} faculty members?\n\nMaximum limit will be respected automatically.`
      )
    ) {
      return;
    }

    try {
      setCreditingAll(true);

      setBulkProgress({
        done: 0,
        total: allowedFaculty.length,
      });

      let updatedCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (
        let index = 0;
        index < allowedFaculty.length;
        index += 1
      ) {
        const faculty = allowedFaculty[index];

        try {
          const result =
            await changeFacultyLeaveBalance({
              faculty,
              leaveType: selectedLeaveType,
              amount: creditValue,
              changeType: "credit",
              policy: selectedPolicy,
              remarks: creditRemarks,
              source: "bulk_credit",
            });

          if (result.status === "updated") {
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
        } catch (error) {
          console.error(
            "Leave credit failed for faculty:",
            faculty.id,
            error
          );

          failedCount += 1;
        }

        setBulkProgress({
          done: index + 1,
          total: allowedFaculty.length,
        });
      }

      alert(
        `Bulk leave credit completed.\n\nUpdated: ${updatedCount}\nSkipped / Max Reached: ${skippedCount}\nFailed: ${failedCount}`
      );

      if (selectedSearchFaculty) {
        await refreshSelectedFacultyBalance(
          selectedSearchFaculty
        );
      }
    } finally {
      setCreditingAll(false);

      setBulkProgress({
        done: 0,
        total: 0,
      });
    }
  };

  /* ============================================================
     FACULTY SEARCH
  ============================================================ */

  const handleSearchChange = (value) => {
    if (isFacultyRole) {
      return;
    }

    setSearch(value);
    setSelectedSearchFaculty(null);
    setSearchResult(null);

    setDecreaseType("");
    setDecreaseValue("");
    setDeductionRemarks("");

    if (!value.trim()) {
      setSuggestions([]);
      return;
    }

    const text = value.trim().toLowerCase();

    const filtered = facultyList.filter(
      (faculty) =>
        canAccessFaculty(faculty) &&
        (String(faculty.name || "")
          .toLowerCase()
          .includes(text) ||
          String(faculty.facultyCode || "")
            .toLowerCase()
            .includes(text) ||
          String(faculty.email || "")
            .toLowerCase()
            .includes(text) ||
          String(faculty.mobile || "")
            .toLowerCase()
            .includes(text))
    );

    setSuggestions(filtered.slice(0, 8));
  };

  const handleSelectSuggestion = async (faculty) => {
    if (!faculty || !canAccessFaculty(faculty)) {
      alert(
        "You cannot access this faculty leave balance."
      );
      return;
    }

    setSelectedSearchFaculty(faculty);

    setSearch(
      `${faculty.name || ""}${
        faculty.facultyCode
          ? ` (${faculty.facultyCode})`
          : ""
      }`
    );

    setSuggestions([]);

    setDecreaseType("");
    setDecreaseValue("");
    setDeductionRemarks("");

    await refreshSelectedFacultyBalance(faculty);
  };

  const handleSearch = async () => {
    if (!search.trim()) {
      alert("Enter faculty name or code.");
      return;
    }

    if (selectedSearchFaculty) {
      await refreshSelectedFacultyBalance(
        selectedSearchFaculty
      );
      return;
    }

    const text = search.trim().toLowerCase();

    const faculty = facultyList.find(
      (item) =>
        canAccessFaculty(item) &&
        (String(item.name || "")
          .toLowerCase()
          .includes(text) ||
          String(item.facultyCode || "")
            .toLowerCase()
            .includes(text))
    );

    if (!faculty) {
      alert("Faculty not found.");
      return;
    }

    await handleSelectSuggestion(faculty);
  };

  /* ============================================================
     DEDUCT LEAVE
  ============================================================ */

  const handleDecreaseLeave = async () => {
    if (!canEdit) {
      alert("You do not have Edit permission.");
      return;
    }

    if (isFacultyRole) {
      alert(
        "Faculty role can view its own balance but cannot manually deduct leave."
      );
      return;
    }

    if (!selectedSearchFaculty) {
      alert("Please select faculty.");
      return;
    }

    if (!canAccessFaculty(selectedSearchFaculty)) {
      alert(
        "You cannot adjust leave for this faculty."
      );
      return;
    }

    if (!decreaseType) {
      alert("Please select leave type.");
      return;
    }

    const value = Number(decreaseValue || 0);

    if (value <= 0) {
      alert(
        "Deduction value must be greater than 0."
      );
      return;
    }

    const currentBalance = Number(
      searchResult?.leaveBalances?.[
        decreaseType
      ] || 0
    );

    if (value > currentBalance) {
      alert(
        `Not enough ${decreaseType} balance. Available: ${currentBalance}`
      );
      return;
    }

    if (
      !window.confirm(
        `Deduct ${value} ${decreaseType} from ${selectedSearchFaculty.name}?`
      )
    ) {
      return;
    }

    try {
      setDeducting(true);

      const policy =
        leavePolicies.find(
          (item) =>
            getLeaveName(item) === decreaseType
        ) || null;

      const result =
        await changeFacultyLeaveBalance({
          faculty: selectedSearchFaculty,
          leaveType: decreaseType,
          amount: value,
          changeType: "deduct",
          policy,
          remarks: deductionRemarks,
          source: "manual_deduction",
        });

      alert(
        `${result.actualChange} ${decreaseType} deducted successfully.`
      );

      setDecreaseValue("");
      setDeductionRemarks("");

      await refreshSelectedFacultyBalance(
        selectedSearchFaculty
      );
    } catch (error) {
      alert(
        "Unable to deduct leave: " + error.message
      );
    } finally {
      setDeducting(false);
    }
  };

  /* ============================================================
     BALANCE VIEW
  ============================================================ */

  const balanceRows = useMemo(() => {
    const balances =
      searchResult?.leaveBalances || {};

    const map = new Map();

    leavePolicies.forEach((policy) => {
      const leaveName = getLeaveName(policy);

      if (!leaveName) {
        return;
      }

      if (!map.has(leaveName)) {
        map.set(leaveName, {
          leaveType: leaveName,
          balance: Number(
            balances[leaveName] || 0
          ),
          policy,
        });
      }
    });

    Object.entries(balances).forEach(
      ([leaveType, balance]) => {
        if (!map.has(leaveType)) {
          map.set(leaveType, {
            leaveType,
            balance: Number(balance || 0),
            policy: null,
          });
        }
      }
    );

    return Array.from(map.values()).sort(
      (a, b) =>
        a.leaveType.localeCompare(b.leaveType)
    );
  }, [searchResult, leavePolicies]);

  const totalLeave = useMemo(
    () =>
      Object.values(
        searchResult?.leaveBalances || {}
      ).reduce(
        (sum, value) =>
          sum + Number(value || 0),
        0
      ),
    [searchResult]
  );

  const selectedCollegeName =
    colleges.find(
      (college) => college.id === collegeId
    )?.name || "";

  /* ============================================================
     ACCESS STATES
  ============================================================ */

  if (
    permissionLoading ||
    !authReady ||
    roleScopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading Faculty Leave Credit...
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
            <li className="breadcrumb-item">
              HR Management
            </li>
            <li className="breadcrumb-item">
              Leave Management
            </li>
            <li className="breadcrumb-item active">
              Faculty Leave Credit
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for this page.
              </div>

              <small className="d-block">
                Active Role:{" "}
                <strong>{activeRole || "-"}</strong>
              </small>

              <small className="d-block">
                Page:{" "}
                <strong>{pagePath || "-"}</strong>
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

  /* ============================================================
     UI
  ============================================================ */

  return (
    <div className="container-fluid faculty-leave-credit-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            HR Management
          </li>

          <li className="breadcrumb-item">
            Leave Management
          </li>

          <li className="breadcrumb-item active">
            Faculty Leave Credit
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}

        <div className="row gutters">
          {/* ===================================================
              COLLEGE SELECTION
          =================================================== */}

          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            <div className="card mb-3">
              <div className="card-header">
                <div className="card-title">
                  <u>Faculty Leave Credit Management</u>
                </div>
              </div>

              <div className="card-body">
                <div className="row">
                  <div className="col-12 col-xl-4 col-lg-4 col-md-6 mb-2">
                    <label>College</label>

                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        value={collegeId}
                        onChange={(event) =>
                          setCollegeId(
                            event.target.value
                          )
                        }
                      >
                        <option value="">
                          Select College
                        </option>

                        {colleges.map((college) => (
                          <option
                            key={college.id}
                            value={college.id}
                          >
                            {college.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={
                          selectedCollegeName ||
                          loggedInUser?.collegeName ||
                          "-"
                        }
                        readOnly
                      />
                    )}
                  </div>

                  <div className="col-12 col-xl-8 col-lg-8 col-md-6">
                    {collegeId && (
                      <div className="alert alert-info mb-0">
                        <b>{selectedCollegeName}</b>
                        <br />
                        Active Faculty:{" "}
                        <b>{facultyList.length}</b>
                        {" | "}
                        Active Leave Types:{" "}
                        <b>{activePolicies.length}</b>
                        <br />
                        <small>
                          Active Role:{" "}
                          <strong>
                            {activeRole || "-"}
                          </strong>
                          {isFacultyRole &&
                            " — own leave balance only"}
                        </small>
                      </div>
                    )}
                  </div>
                </div>

                {loadingMasters && (
                  <div className="alert alert-warning mt-3 mb-0">
                    Loading faculty and leave policies...
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ===================================================
              CREDIT LEAVE
          =================================================== */}

          {collegeId &&
            !loadingMasters &&
            !isFacultyRole &&
            canAdd && (
              <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title">
                      <u>Credit Leave</u>
                    </div>
                  </div>

                  <div className="card-body">
                    {activePolicies.length === 0 ? (
                      <div className="alert alert-warning mb-0">
                        No active leave policy found for this
                        college. Create or activate a leave
                        policy first.
                      </div>
                    ) : (
                      <>
                        <div className="row">
                          <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <label>Leave Type</label>

                            <select
                              className="form-control"
                              value={selectedPolicyId}
                              onChange={(event) =>
                                handlePolicyChange(
                                  event.target.value
                                )
                              }
                            >
                              <option value="">
                                Select Leave Type
                              </option>

                              {activePolicies.map(
                                (policy) => (
                                  <option
                                    key={policy.id}
                                    value={policy.id}
                                  >
                                    {getLeaveName(
                                      policy
                                    )}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <label>Credit Value</label>

                            <input
                              type="number"
                              min="0.5"
                              step="0.5"
                              className="form-control"
                              value={creditValue}
                              onChange={(event) =>
                                setCreditValue(
                                  event.target.value
                                )
                              }
                              disabled={!selectedPolicy}
                            />

                            {selectedPolicy && (
                              <small className="text-muted">
                                Policy default:{" "}
                                {selectedPolicy.creditValue ||
                                  0}
                                {" | "}
                                Maximum balance:{" "}
                                {selectedPolicy.maxLimit ||
                                  "No limit"}
                              </small>
                            )}
                          </div>

                          <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <label>
                              Selected Faculty
                            </label>

                            <select
                              className="form-control"
                              value={selectedFaculty}
                              onChange={(event) =>
                                setSelectedFaculty(
                                  event.target.value
                                )
                              }
                            >
                              <option value="">
                                Select Faculty
                              </option>

                              {facultyList.map(
                                (faculty) => (
                                  <option
                                    key={faculty.id}
                                    value={faculty.id}
                                  >
                                    {faculty.name}
                                    {faculty.facultyCode
                                      ? ` (${faculty.facultyCode})`
                                      : ""}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <label>
                              Credit Remarks
                            </label>

                            <input
                              type="text"
                              className="form-control"
                              placeholder="Optional remarks"
                              value={creditRemarks}
                              onChange={(event) =>
                                setCreditRemarks(
                                  event.target.value
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="d-flex flex-wrap faculty-leave-actions">
                          <button
                            type="button"
                            className="btn btn-primary mr-2 mb-2"
                            onClick={
                              handleCreditSingle
                            }
                            disabled={
                              creditingSingle ||
                              creditingAll
                            }
                          >
                            {creditingSingle
                              ? "Crediting..."
                              : "Credit to Selected Faculty"}
                          </button>

                          <button
                            type="button"
                            className="btn btn-success mb-2"
                            onClick={handleCreditAll}
                            disabled={
                              creditingAll ||
                              creditingSingle
                            }
                          >
                            {creditingAll
                              ? `Processing ${bulkProgress.done}/${bulkProgress.total}`
                              : `Credit to All Faculty (${facultyList.length})`}
                          </button>
                        </div>

                        {creditingAll && (
                          <div className="alert alert-warning mt-2 mb-0">
                            Leave is being credited to faculty
                            records. Keep this page open until
                            the operation completes.
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

          {/* ===================================================
              SEARCH / OWN BALANCE
          =================================================== */}

          {collegeId && !loadingMasters && (
            <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
              <div className="card mb-3">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      {isFacultyRole
                        ? "My Leave Balance"
                        : "Faculty Leave Balance & Adjustment"}
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  {!isFacultyRole && (
                    <div className="row">
                      <div className="col-12 col-xl-6 col-lg-6 col-md-8 mb-3">
                        <label>
                          Search Faculty
                        </label>

                        <div className="position-relative">
                          <div className="input-group">
                            <input
                              type="text"
                              className="form-control"
                              placeholder="Search by faculty name, code, email or mobile"
                              value={search}
                              onChange={(event) =>
                                handleSearchChange(
                                  event.target.value
                                )
                              }
                            />

                            <div className="input-group-append">
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleSearch}
                              >
                                Search
                              </button>
                            </div>
                          </div>

                          {suggestions.length > 0 && (
                            <div
                              className="list-group position-absolute w-100 faculty-search-suggestions"
                              style={{
                                zIndex: 1050,
                              }}
                            >
                              {suggestions.map(
                                (faculty) => (
                                  <button
                                    key={faculty.id}
                                    type="button"
                                    className="list-group-item list-group-item-action"
                                    onClick={() =>
                                      handleSelectSuggestion(
                                        faculty
                                      )
                                    }
                                  >
                                    <b>
                                      {faculty.name}
                                    </b>

                                    {faculty.facultyCode && (
                                      <>
                                        {" "}
                                        (
                                        {
                                          faculty.facultyCode
                                        }
                                        )
                                      </>
                                    )}

                                    {faculty.departmentName && (
                                      <small className="d-block text-muted">
                                        {
                                          faculty.departmentName
                                        }
                                      </small>
                                    )}
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {loadingBalance && (
                    <div className="alert alert-warning">
                      Loading faculty leave balance...
                    </div>
                  )}

                  {!loadingBalance &&
                    selectedSearchFaculty &&
                    searchResult && (
                      <>
                        <div className="row">
                          <div className="col-6 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <div className="alert alert-primary mb-0">
                              <b>Faculty</b>
                              <br />
                              {selectedSearchFaculty.name ||
                                "-"}
                            </div>
                          </div>

                          <div className="col-6 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <div className="alert alert-secondary mb-0">
                              <b>Faculty Code</b>
                              <br />
                              {selectedSearchFaculty.facultyCode ||
                                "-"}
                            </div>
                          </div>

                          <div className="col-6 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <div className="alert alert-info mb-0">
                              <b>Department</b>
                              <br />
                              {selectedSearchFaculty.departmentName ||
                                "-"}
                            </div>
                          </div>

                          <div className="col-6 col-xl-3 col-lg-4 col-md-6 mb-3">
                            <div className="alert alert-success mb-0">
                              <b>
                                Total Available Leave
                              </b>
                              <br />
                              {totalLeave}
                            </div>
                          </div>
                        </div>

                        <div className="table-responsive">
                          <table className="table table-bordered table-striped faculty-leave-table">
                            <thead>
                              <tr>
                                {!isFacultyRole &&
                                  canEdit && (
                                    <th>Select</th>
                                  )}
                                <th>Leave Type</th>
                                <th>Available</th>
                                <th>Policy Credit</th>
                                <th>Max Limit</th>
                                <th>
                                  Policy Status
                                </th>
                              </tr>
                            </thead>

                            <tbody>
                              {balanceRows.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={
                                      !isFacultyRole &&
                                      canEdit
                                        ? 6
                                        : 5
                                    }
                                    className="text-center"
                                  >
                                    No leave balance
                                    record found.
                                  </td>
                                </tr>
                              ) : (
                                balanceRows.map(
                                  (row) => {
                                    const policyActive =
                                      row.policy
                                        ? isPolicyActive(
                                            row.policy
                                          )
                                        : false;

                                    return (
                                      <tr
                                        key={
                                          row.leaveType
                                        }
                                      >
                                        {!isFacultyRole &&
                                          canEdit && (
                                            <td>
                                              <input
                                                type="radio"
                                                name="leaveType"
                                                checked={
                                                  decreaseType ===
                                                  row.leaveType
                                                }
                                                onChange={() =>
                                                  setDecreaseType(
                                                    row.leaveType
                                                  )
                                                }
                                              />
                                            </td>
                                          )}

                                        <td>
                                          <b>
                                            {
                                              row.leaveType
                                            }
                                          </b>
                                        </td>

                                        <td>
                                          {row.balance}
                                        </td>

                                        <td>
                                          {row.policy
                                            ?.creditValue ??
                                            "-"}
                                        </td>

                                        <td>
                                          {row.policy
                                            ?.maxLimit ??
                                            "-"}
                                        </td>

                                        <td>
                                          {row.policy ? (
                                            <span
                                              className={
                                                policyActive
                                                  ? "badge badge-success"
                                                  : "badge badge-secondary"
                                              }
                                            >
                                              {policyActive
                                                ? "ACTIVE"
                                                : "INACTIVE / EXPIRED"}
                                            </span>
                                          ) : (
                                            <span className="badge badge-secondary">
                                              OLD BALANCE
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  }
                                )
                              )}
                            </tbody>
                          </table>
                        </div>

                        {!isFacultyRole && canEdit && (
                          <div className="card mt-3">
                            <div className="card-header">
                              <div className="card-title">
                                <u>
                                  Manual Leave
                                  Deduction /
                                  Adjustment
                                </u>
                              </div>
                            </div>

                            <div className="card-body">
                              <div className="row">
                                <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                                  <label>
                                    Leave Type
                                  </label>

                                  <select
                                    className="form-control"
                                    value={
                                      decreaseType
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      setDecreaseType(
                                        event.target
                                          .value
                                      )
                                    }
                                  >
                                    <option value="">
                                      Select Leave
                                      Type
                                    </option>

                                    {balanceRows.map(
                                      (row) => (
                                        <option
                                          key={
                                            row.leaveType
                                          }
                                          value={
                                            row.leaveType
                                          }
                                        >
                                          {
                                            row.leaveType
                                          }{" "}
                                          (Available:{" "}
                                          {
                                            row.balance
                                          }
                                          )
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>

                                <div className="col-12 col-xl-3 col-lg-4 col-md-6 mb-3">
                                  <label>
                                    Deduction
                                    Value
                                  </label>

                                  <input
                                    type="number"
                                    min="0.5"
                                    step="0.5"
                                    className="form-control"
                                    placeholder="Enter value"
                                    value={
                                      decreaseValue
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      setDecreaseValue(
                                        event.target
                                          .value
                                      )
                                    }
                                  />
                                </div>

                                <div className="col-12 col-xl-4 col-lg-4 col-md-6 mb-3">
                                  <label>
                                    Deduction
                                    Remarks
                                  </label>

                                  <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Reason / adjustment note"
                                    value={
                                      deductionRemarks
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      setDeductionRemarks(
                                        event.target
                                          .value
                                      )
                                    }
                                  />
                                </div>

                                <div className="col-12 col-xl-2 col-lg-12 col-md-6 mb-3">
                                  <label>
                                    Action
                                  </label>

                                  <button
                                    type="button"
                                    className="btn btn-danger w-100"
                                    onClick={
                                      handleDecreaseLeave
                                    }
                                    disabled={
                                      deducting
                                    }
                                  >
                                    {deducting
                                      ? "Deducting..."
                                      : "Deduct Leave"}
                                  </button>
                                </div>
                              </div>

                              <small className="text-muted">
                                Every manual
                                deduction is recorded
                                in the leave
                                transaction history.
                              </small>
                            </div>
                          </div>
                        )}

                        {isFacultyRole && (
                          <div className="alert alert-info mt-3 mb-0">
                            Faculty access is
                            read-only. Manual leave
                            credit and deduction are
                            available only to
                            permitted management
                            roles.
                          </div>
                        )}
                      </>
                    )}

                  {!loadingBalance &&
                    collegeId &&
                    !selectedSearchFaculty &&
                    !isFacultyRole && (
                      <div className="alert alert-light border mb-0">
                        Search a faculty member to
                        view the current leave
                        balance.
                      </div>
                    )}

                  {!loadingBalance &&
                    isFacultyRole &&
                    facultyList.length === 0 && (
                      <div className="alert alert-warning mb-0">
                        No Faculty user record could
                        be matched with your logged-in
                        ERP account.
                      </div>
                    )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .faculty-leave-credit-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .faculty-leave-credit-page .faculty-leave-table {
          min-width: 760px;
        }

        .faculty-leave-credit-page .faculty-leave-actions {
          gap: 4px;
        }

        .faculty-leave-credit-page .faculty-search-suggestions {
          max-height: 260px;
          overflow-y: auto;
        }

        @media (max-width: 767px) {
          .faculty-leave-credit-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .faculty-leave-credit-page .faculty-leave-actions {
            width: 100%;
          }

          .faculty-leave-credit-page .faculty-leave-actions .btn {
            width: 100%;
            margin-right: 0 !important;
          }

          .faculty-leave-credit-page .input-group {
            flex-wrap: nowrap;
          }

          .faculty-leave-credit-page .input-group .form-control {
            min-width: 0;
          }

          .faculty-leave-credit-page .btn {
            white-space: normal;
          }

          .faculty-leave-credit-page .card-body {
            overflow-wrap: anywhere;
          }
        }
      `}</style>
    </div>
  );
};

export default AdminFacultyLeaveCredit;
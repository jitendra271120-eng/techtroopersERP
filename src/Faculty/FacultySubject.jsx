import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";

import { auth, db, storage } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable
} from "firebase/storage";

const TAB_CONFIG = {
  lessonplan: {
    label: "Lesson Plan",
    collection: null,
    folder: "lesson_plans"
  },
  assignments: {
    label: "Assignments",
    collection: "assignments",
    folder: "assignments"
  },
  notes: {
    label: "Lecture Notes",
    collection: "lecture_notes",
    folder: "lecture_notes"
  },
  coursefiles: {
    label: "Course Files",
    collection: "course_files",
    folder: "course_files"
  },
  copo: {
    label: "CO / PO Mapping",
    collection: "co_po_mapping",
    folder: null
  }
};

const MySubjects = () => {
  /* =========================================================
     PAGE PERMISSIONS / AUTH STATE
  ========================================================= */
  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canEdit,
    canDelete,
    canExport,
    canDownload
  } = usePagePermissions();

  const [activeTab, setActiveTab] = useState("lessonplan");
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [currentUserLoading, setCurrentUserLoading] = useState(true);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  /* =========================================================
     SUBJECT MAPPING STATE
  ========================================================= */
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ type: "", text: "" });

  /* =========================================================
     SEARCH / FILTER STATE
  ========================================================= */
  const [searchTerm, setSearchTerm] = useState("");
  const [facultyFilter, setFacultyFilter] = useState("");
  const [collegeFilter, setCollegeFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [schemeFilter, setSchemeFilter] = useState("");

  /* =========================================================
     UPLOAD STATE
  ========================================================= */
  const [uploadingKey, setUploadingKey] = useState("");
  const [uploadProgress, setUploadProgress] = useState({});
  const [uploadErrors, setUploadErrors] = useState({});

  /* =========================================================
     RESOURCE MANAGER STATE
  ========================================================= */
  const [resourceModal, setResourceModal] = useState({
    open: false,
    type: "",
    row: null
  });
  const [resourceFiles, setResourceFiles] = useState([]);
  const [resourceLoading, setResourceLoading] = useState(false);

  // Loaded resource list for the active resource tab.
  // Used especially by Lecture Notes so filtered notes are shown first.
  const [tabResourceFiles, setTabResourceFiles] = useState([]);
  const [tabResourceLoading, setTabResourceLoading] = useState(false);
  const [resourceSearchTerm, setResourceSearchTerm] = useState("");

  /* =========================================================
     CO / PO STATE
  ========================================================= */
  const [coPoModal, setCoPoModal] = useState({
    open: false,
    row: null,
    docId: ""
  });

  const [coPoLoading, setCoPoLoading] = useState(false);
  const [coPoSaving, setCoPoSaving] = useState(false);

  const [coPoDraft, setCoPoDraft] = useState({
    cosText: "CO1, CO2, CO3",
    posText: "PO1, PO2, PO3",
    matrix: {},
    notes: ""
  });

  /* =========================================================
     HELPERS
  ========================================================= */
  const clean = (value) => String(value ?? "").trim();

  const lower = (value) => clean(value).toLowerCase();

  const normalizeRole = (role) =>
    lower(
      typeof role === "object"
        ? role?.value || role?.name || role?.label
        : role
    ).replace(/[\s_-]/g, "");

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFaculty = activeRoleKey === "faculty";

  const currentUserCollegeKey =
    userProfile?.collegeId ||
    userProfile?.college?.id ||
    userProfile?.college?.value ||
    userProfile?.collegeCode ||
    (typeof userProfile?.college === "string" ? userProfile.college : "") ||
    userProfile?.collegeName ||
    "";

  const currentFacultyCode =
    userProfile?.facultyCode ||
    userProfile?.employeeCode ||
    userProfile?.code ||
    "";

  const same = (a, b) => lower(a) === lower(b);

  const unique = (values = []) => {
    const map = new Map();

    values.forEach((value) => {
      const text = clean(value);
      if (!text) return;

      const key = lower(text);
      if (!map.has(key)) map.set(key, text);
    });

    return [...map.values()];
  };

  const safeDocPart = (value) =>
    clean(value || "x")
      .replace(/[\/\\.#$[\]]/g, "_")
      .replace(/\s+/g, "_");

  const safeFileName = (value) =>
    clean(value || "file")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "_");

  const formatDateTime = (value) => {
    if (!value) return "-";

    try {
      let date = null;

      if (typeof value?.toDate === "function") {
        date = value.toDate();
      } else if (value?.seconds) {
        date = new Date(Number(value.seconds) * 1000);
      } else {
        date = new Date(value);
      }

      if (!date || Number.isNaN(date.getTime())) {
        return "-";
      }

      return date.toLocaleString();
    } catch (error) {
      return "-";
    }
  };

  const showMessage = (type, text) => {
    setMessage({ type, text });

    window.clearTimeout(window.__mySubjectsMessageTimer);
    window.__mySubjectsMessageTimer = window.setTimeout(() => {
      setMessage({ type: "", text: "" });
    }, 6000);
  };

  const parseCodes = (text) =>
    unique(
      clean(text)
        .split(/[,;\n|]+/)
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean)
    );

  const syncMatrix = (cos, pos, previous = {}) => {
    const next = {};

    cos.forEach((co) => {
      next[co] = {};

      pos.forEach((po) => {
        const oldValue = Number(previous?.[co]?.[po] ?? 0);

        next[co][po] =
          oldValue >= 0 && oldValue <= 3 ? oldValue : 0;
      });
    });

    return next;
  };

  /* =========================================================
     AUTH + USER PROFILE / ACTIVE ROLE SCOPE
  ========================================================= */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUserLoading(true);
      setCurrentUser(user || null);
      setScopeError("");

      if (!user) {
        setSubjects([]);
        setUserProfile(null);
        setScopedCollegeId("");
        setLoading(false);
        setCurrentUserLoading(false);
        return;
      }

      try {
        let profile = null;

        const directSnap = await getDoc(doc(db, "users", user.uid));

        if (directSnap.exists()) {
          profile = {
            id: directSnap.id,
            firebaseUid: user.uid,
            ...directSnap.data()
          };
        }

        if (!profile && user.email) {
          const userQuery = query(
            collection(db, "users"),
            where("email", "==", user.email)
          );

          const userSnapshot = await getDocs(userQuery);

          if (!userSnapshot.empty) {
            profile = {
              id: userSnapshot.docs[0].id,
              firebaseUid: user.uid,
              ...userSnapshot.docs[0].data()
            };
          }
        }

        if (!profile) {
          setUserProfile(null);
          setSubjects([]);
          setScopedCollegeId("");
          setScopeError("Your ERP user profile was not found.");
          return;
        }

        setUserProfile(profile);
      } catch (error) {
        console.error("ERP user profile error:", error);
        setUserProfile(null);
        setSubjects([]);
        setScopedCollegeId("");
        setScopeError("Unable to determine the logged-in ERP user profile.");
      } finally {
        setCurrentUserLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const resolveOwnCollege = async () => {
    if (!currentUserCollegeKey) return null;

    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(currentUserCollegeKey))
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data()
        };
      }
    } catch (error) {
      console.warn("Direct college lookup failed:", error);
    }

    const fields = [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName"
    ];

    for (const field of fields) {
      try {
        const collegeSnap = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", currentUserCollegeKey)
          )
        );

        if (!collegeSnap.empty) {
          return {
            id: collegeSnap.docs[0].id,
            ...collegeSnap.docs[0].data()
          };
        }
      } catch (error) {
        console.warn(`College lookup failed for ${field}:`, error);
      }
    }

    return null;
  };

  const canAccessCollege = (collegeId) => {
    if (isSuperAdmin) return true;

    return (
      Boolean(scopedCollegeId) &&
      String(collegeId || "") === String(scopedCollegeId)
    );
  };

  const rowBelongsToCurrentFaculty = (row = {}) => {
    if (!isFaculty) return true;

    const facultyCode = clean(currentFacultyCode);

    if (facultyCode && row.facultyCode) {
      return same(facultyCode, row.facultyCode);
    }

    const currentIds = [
      userProfile?.id,
      userProfile?.firebaseUid,
      userProfile?.uid
    ]
      .filter(Boolean)
      .map(String);

    const mappingFacultyId = clean(
      row.facultyId || row.userId || row.uid
    );

    if (mappingFacultyId && currentIds.includes(String(mappingFacultyId))) {
      return true;
    }

    return false;
  };

  const canManageRow = (row = {}) => {
    if (!row) return false;
    if (!canAccessCollege(row.collegeId)) return false;
    if (!rowBelongsToCurrentFaculty(row)) return false;
    return true;
  };

  const clearPageStateForRoleChange = () => {
    setSearchTerm("");
    setFacultyFilter("");
    setCollegeFilter("");
    setDepartmentFilter("");
    setBranchFilter("");
    setSchemeFilter("");
    setResourceSearchTerm("");
    setTabResourceFiles([]);
    setResourceFiles([]);
    setResourceModal({ open: false, type: "", row: null });
    setCoPoModal({ open: false, row: null, docId: "" });
    setUploadErrors({});
    setUploadProgress({});
    setUploadingKey("");
  };

  const loadUserAndSubjects = async (firebaseUser = auth.currentUser) => {
    try {
      setLoading(true);
      setScopeError("");

      if (!canView) {
        setSubjects([]);
        return;
      }

      if (!firebaseUser || !userProfile) {
        setSubjects([]);
        return;
      }

      let mappingSnapshot;
      let ownCollege = null;

      if (isSuperAdmin) {
        setScopedCollegeId("");
        mappingSnapshot = await getDocs(
          collection(db, "faculty_subject_mapping")
        );
      } else {
        ownCollege = await resolveOwnCollege();

        if (!ownCollege) {
          setSubjects([]);
          setScopedCollegeId("");
          setScopeError(
            "No valid college is assigned to this ERP user. Please update the user's college mapping."
          );
          return;
        }

        setScopedCollegeId(ownCollege.id);

        if (isFaculty) {
          const facultyCode = clean(currentFacultyCode);

          if (!facultyCode) {
            setSubjects([]);
            setScopeError(
              "Faculty Code is not available in your ERP user profile."
            );
            return;
          }

          mappingSnapshot = await getDocs(
            query(
              collection(db, "faculty_subject_mapping"),
              where("facultyCode", "==", facultyCode)
            )
          );
        } else {
          mappingSnapshot = await getDocs(
            query(
              collection(db, "faculty_subject_mapping"),
              where("collegeId", "==", ownCollege.id)
            )
          );
        }
      }

      const data = mappingSnapshot.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((mapping) => {
          if (!isSuperAdmin) {
            if (
              mapping.collegeId &&
              String(mapping.collegeId) !== String(ownCollege?.id || "")
            ) {
              return false;
            }

            if (mapping.isActive === false) return false;
          }

          if (isFaculty) {
            return rowBelongsToCurrentFaculty(mapping);
          }

          return true;
        })
        .sort((a, b) => {
          const facultyCompare = clean(a.facultyName).localeCompare(
            clean(b.facultyName)
          );

          if (facultyCompare !== 0) return facultyCompare;

          return clean(a.subjectCode).localeCompare(
            clean(b.subjectCode),
            undefined,
            { numeric: true }
          );
        });

      setSubjects(data);
    } catch (error) {
      console.error("Load subjects error:", error);
      setSubjects([]);

      showMessage(
        "danger",
        error.message || "Could not load faculty subject mappings."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (permissionLoading || currentUserLoading) return;

    clearPageStateForRoleChange();

    if (!canView) {
      setSubjects([]);
      setLoading(false);
      return;
    }

    if (!currentUser || !userProfile) {
      setSubjects([]);
      setLoading(false);
      return;
    }

    if (!isSuperAdmin && !currentUserCollegeKey) {
      setSubjects([]);
      setScopedCollegeId("");
      setScopeError("No college is assigned to your ERP user account.");
      setLoading(false);
      return;
    }

    loadUserAndSubjects(currentUser);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    currentUserLoading,
    activeRole,
    canView,
    currentUser?.uid,
    userProfile?.id,
    currentUserCollegeKey,
    currentFacultyCode
  ]);

  /* =========================================================
     FLATTEN MAPPING -> ONE ROW PER SUBJECT
  ========================================================= */
  const subjectRows = useMemo(() => {
    const rawRows = [];

    subjects.forEach((mapping) => {
      const subjectList = Array.isArray(mapping.subjects)
        ? mapping.subjects
        : [];

      subjectList.forEach((subject, subjectIndex) => {
        const subjectId =
          clean(subject.subjectId) ||
          clean(subject.id) ||
          clean(subject.subjectCode) ||
          `${mapping.id}_${subjectIndex}`;

        const subjectCode =
          clean(subject.subjectCode) ||
          clean(subject.code);

        const subjectName =
          clean(subject.subjectName) ||
          clean(subject.name);

        const facultyCode = clean(mapping.facultyCode);
        const facultyName = clean(mapping.facultyName);

        const row = {
          rowKey: `${mapping.id}__${subjectId}`,
          mappingId: mapping.id,
          subjectIndex,

          facultyCode,
          facultyName,
          facultyId: clean(
            mapping.facultyId || mapping.userId || mapping.uid
          ),

          collegeId: clean(mapping.collegeId),
          collegeName: clean(mapping.collegeName),

          departmentId: clean(mapping.departmentId),
          departmentName: clean(mapping.departmentName),

          branchId: clean(mapping.branchId),
          branchName: clean(mapping.branchName),

          schemeType: clean(mapping.schemeType),
          schemeValue: clean(mapping.schemeValue),

          isActive: mapping.isActive !== false,

          subjectId,
          subjectCode,
          subjectName,

          lessonPlan: clean(subject.lessonPlan),
          lessonPlanName: clean(subject.lessonPlanName),

          subject,

          // Every physical Firestore source for this logical subject.
          sources: [
            {
              mappingId: mapping.id,
              subjectIndex,
              subjectId
            }
          ]
        };

        // Important:
        // same Faculty + Academic Context + Scheme + Subject Code/Name
        // is treated as ONE logical subject, even if duplicate mapping docs exist.
        row.dedupeKey = [
          lower(facultyCode || facultyName),
          lower(row.collegeId || row.collegeName),
          lower(row.departmentId || row.departmentName),
          lower(row.branchId || row.branchName),
          lower(row.schemeType),
          lower(row.schemeValue),
          lower(subjectCode),
          lower(subjectName)
        ].join("||");

        rawRows.push(row);
      });
    });

    const deduped = new Map();

    rawRows.forEach((row) => {
      const existing = deduped.get(row.dedupeKey);

      if (!existing) {
        deduped.set(row.dedupeKey, {
          ...row,
          duplicateCount: 1
        });
        return;
      }

      // Merge duplicate Firestore sources so future updates keep them aligned.
      existing.sources = [
        ...(existing.sources || []),
        ...(row.sources || [])
      ];

      existing.duplicateCount += 1;

      // Prefer whichever duplicate already has a Lesson Plan.
      if (!existing.lessonPlan && row.lessonPlan) {
        existing.lessonPlan = row.lessonPlan;
        existing.lessonPlanName = row.lessonPlanName;
        existing.mappingId = row.mappingId;
        existing.subjectIndex = row.subjectIndex;
        existing.subjectId = row.subjectId;
        existing.subject = row.subject;
        existing.rowKey = row.rowKey;
      }

      // If one duplicate is active, show the logical row as active.
      existing.isActive = existing.isActive || row.isActive;
    });

    return [...deduped.values()].sort((a, b) => {
      const facultyCompare = clean(a.facultyName).localeCompare(
        clean(b.facultyName)
      );

      if (facultyCompare !== 0) return facultyCompare;

      const codeCompare = clean(a.subjectCode).localeCompare(
        clean(b.subjectCode),
        undefined,
        { numeric: true }
      );

      if (codeCompare !== 0) return codeCompare;

      return clean(a.subjectName).localeCompare(clean(b.subjectName));
    });
  }, [subjects]);

  /* =========================================================
     FILTER OPTIONS
  ========================================================= */
  const facultyOptions = useMemo(
    () =>
      unique(
        subjectRows.map((row) =>
          row.facultyCode
            ? `${row.facultyName}||${row.facultyCode}`
            : row.facultyName
        )
      ).sort(),
    [subjectRows]
  );

  const collegeOptions = useMemo(
    () =>
      unique(subjectRows.map((row) => row.collegeName)).sort(),
    [subjectRows]
  );

  const departmentOptions = useMemo(
    () =>
      unique(subjectRows.map((row) => row.departmentName)).sort(),
    [subjectRows]
  );

  const branchOptions = useMemo(
    () =>
      unique(subjectRows.map((row) => row.branchName)).sort(),
    [subjectRows]
  );

  const schemeOptions = useMemo(
    () =>
      unique(
        subjectRows.map((row) =>
          `${row.schemeType || "Scheme"} - ${row.schemeValue}`
        )
      ).sort(),
    [subjectRows]
  );

  /* =========================================================
     SEARCH / FILTER
  ========================================================= */
  const filteredRows = useMemo(() => {
    const term = lower(searchTerm);

    return subjectRows.filter((row) => {
      if (facultyFilter) {
        const [facultyName, facultyCode] =
          facultyFilter.split("||");

        const facultyMatch =
          same(row.facultyName, facultyName) &&
          (!facultyCode || same(row.facultyCode, facultyCode));

        if (!facultyMatch) return false;
      }

      if (
        collegeFilter &&
        !same(row.collegeName, collegeFilter)
      ) {
        return false;
      }

      if (
        departmentFilter &&
        !same(row.departmentName, departmentFilter)
      ) {
        return false;
      }

      if (
        branchFilter &&
        !same(row.branchName, branchFilter)
      ) {
        return false;
      }

      if (schemeFilter) {
        const schemeLabel = `${row.schemeType || "Scheme"} - ${
          row.schemeValue
        }`;

        if (!same(schemeLabel, schemeFilter)) return false;
      }

      if (!term) return true;

      const haystack = [
        row.facultyName,
        row.facultyCode,
        row.collegeName,
        row.departmentName,
        row.branchName,
        row.schemeType,
        row.schemeValue,
        row.subjectCode,
        row.subjectName
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(term);
    });
  }, [
    subjectRows,
    searchTerm,
    facultyFilter,
    collegeFilter,
    departmentFilter,
    branchFilter,
    schemeFilter
  ]);

  const clearSearchFilters = () => {
    setSearchTerm("");
    setFacultyFilter("");
    setCollegeFilter("");
    setDepartmentFilter("");
    setBranchFilter("");
    setSchemeFilter("");
  };

  /* =========================================================
     ACTIVE RESOURCE LIST
     For Lecture Notes / Assignments / Course Files.

     Lecture Notes requirement:
     1. Apply current Faculty/College/Department/Branch/Scheme filters.
     2. Show already uploaded notes matching those filters first.
     3. Show remaining subject upload table below.
  ========================================================= */

  const loadTabResources = async (type = activeTab) => {
    const config = TAB_CONFIG[type];

    if (
      !config?.collection ||
      !["assignments", "notes", "coursefiles"].includes(type)
    ) {
      setTabResourceFiles([]);
      return;
    }

    try {
      setTabResourceLoading(true);

      // Load once and apply ERP role + academic filters client-side.
      // This also keeps older records working even if they do not have
      // every new metadata field.
      const snap = await getDocs(
        collection(db, config.collection)
      );

      const files = snap.docs
        .map((document) => ({
          id: document.id,
          ...document.data()
        }))
        .filter((item) => {
          if (!canView) return false;

          if (isSuperAdmin) return true;

          if (
            item.collegeId &&
            !canAccessCollege(item.collegeId)
          ) {
            return false;
          }

          if (isFaculty) {
            const facultyCode = clean(currentFacultyCode);

            if (!facultyCode) return false;

            if (item.facultyCode) {
              return same(item.facultyCode, facultyCode);
            }

            return subjectRows.some((row) => {
              if (!same(row.facultyCode, facultyCode)) return false;

              return (
                (item.subjectCode &&
                  same(item.subjectCode, row.subjectCode)) ||
                (item.subjectId &&
                  same(item.subjectId, row.subjectId))
              );
            });
          }

          return subjectRows.some((row) => {
            if (!canAccessCollege(row.collegeId)) return false;

            return (
              (item.subjectCode &&
                same(item.subjectCode, row.subjectCode)) ||
              (item.subjectId &&
                same(item.subjectId, row.subjectId))
            );
          });
        });

      setTabResourceFiles(files);
    } catch (error) {
      console.error("Load active tab resources error:", error);

      showMessage(
        "danger",
        error.message || "Could not load uploaded resources."
      );

      setTabResourceFiles([]);
    } finally {
      setTabResourceLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser) {
      setTabResourceFiles([]);
      return;
    }

    if (
      activeTab === "assignments" ||
      activeTab === "notes" ||
      activeTab === "coursefiles"
    ) {
      setResourceSearchTerm("");
      loadTabResources(activeTab);
    } else {
      setTabResourceFiles([]);
      setResourceSearchTerm("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeTab,
    currentUser?.uid,
    isSuperAdmin,
    isFaculty,
    activeRole,
    scopedCollegeId,
    currentFacultyCode
  ]);

  // Find the visible logical subject row for an uploaded resource.
  const matchResourceToFilteredRow = (item) => {
    return filteredRows.find((row) => {
      if (
        item.logicalSubjectKey &&
        item.logicalSubjectKey === row.dedupeKey
      ) {
        return true;
      }

      const facultyMatches =
        !item.facultyCode ||
        !row.facultyCode ||
        same(item.facultyCode, row.facultyCode);

      if (!facultyMatches) return false;

      const subjectMatches =
        (item.subjectCode &&
          row.subjectCode &&
          same(item.subjectCode, row.subjectCode)) ||
        (item.subjectId &&
          row.subjectId &&
          same(item.subjectId, row.subjectId));

      if (!subjectMatches) return false;

      const collegeMatches =
        !item.collegeId ||
        !row.collegeId ||
        item.collegeId === row.collegeId;

      const departmentMatches =
        !item.departmentId ||
        !row.departmentId ||
        item.departmentId === row.departmentId;

      const branchMatches =
        !item.branchId ||
        !row.branchId ||
        item.branchId === row.branchId;

      const schemeMatches =
        !item.schemeValue ||
        !row.schemeValue ||
        same(item.schemeValue, row.schemeValue);

      return (
        collegeMatches &&
        departmentMatches &&
        branchMatches &&
        schemeMatches
      );
    });
  };

  const filteredTabResources = useMemo(() => {
    const term = lower(resourceSearchTerm);

    return tabResourceFiles
      .map((item) => {
        const matchedRow = matchResourceToFilteredRow(item);

        return {
          ...item,
          __matchedRow: matchedRow || null
        };
      })
      // Current ERP filters are represented by filteredRows.
      .filter((item) => Boolean(item.__matchedRow))
      .filter((item) => {
        if (!term) return true;

        const row = item.__matchedRow || {};

        const haystack = [
          item.fileName,
          item.facultyName,
          item.facultyCode,
          item.subjectCode,
          item.subjectName,
          item.collegeName,
          item.departmentName,
          item.branchName,
          item.schemeValue,
          row.facultyName,
          row.facultyCode,
          row.subjectCode,
          row.subjectName,
          row.collegeName,
          row.departmentName,
          row.branchName,
          row.schemeValue
        ]
          .join(" ")
          .toLowerCase();

        return haystack.includes(term);
      })
      .sort((a, b) => {
        const aTime =
          a.createdAt?.toMillis?.() ||
          Number(a.createdAt?.seconds || 0) * 1000 ||
          0;

        const bTime =
          b.createdAt?.toMillis?.() ||
          Number(b.createdAt?.seconds || 0) * 1000 ||
          0;

        return bTime - aTime;
      });
  }, [
    tabResourceFiles,
    filteredRows,
    resourceSearchTerm
  ]);

  // Subjects with an uploaded resource in the current filtered context.
  const uploadedResourceSubjectKeys = useMemo(() => {
    return new Set(
      filteredTabResources
        .map((item) => item.__matchedRow?.dedupeKey)
        .filter(Boolean)
    );
  }, [filteredTabResources]);

  // "Rest" = subject rows that do not yet have a matching uploaded resource.
  const remainingFilteredRows = useMemo(() => {
    if (
      activeTab !== "assignments" &&
      activeTab !== "notes" &&
      activeTab !== "coursefiles"
    ) {
      return filteredRows;
    }

    return filteredRows.filter(
      (row) => !uploadedResourceSubjectKeys.has(row.dedupeKey)
    );
  }, [
    activeTab,
    filteredRows,
    uploadedResourceSubjectKeys
  ]);

  /* =========================================================
     PAGE SUMMARY
  ========================================================= */
  const summary = useMemo(() => {
    const facultyCodes = unique(
      subjectRows.map((row) => row.facultyCode || row.facultyName)
    );

    const mappedLessonPlans = subjectRows.filter(
      (row) => row.lessonPlan
    ).length;

    return {
      faculty: facultyCodes.length,
      mappings: subjectRows.length,
      subjects: subjectRows.length,
      lessonPlans: mappedLessonPlans
    };
  }, [subjects, subjectRows]);


  const updateAllDuplicateSubjectSources = async (row, updater) => {
    const sourceList =
      Array.isArray(row.sources) && row.sources.length
        ? row.sources
        : [
            {
              mappingId: row.mappingId,
              subjectIndex: row.subjectIndex,
              subjectId: row.subjectId
            }
          ];

    await Promise.all(
      sourceList.map(async (source) => {
        const mapping = subjects.find(
          (item) => item.id === source.mappingId
        );

        if (!mapping) return;

        const updatedSubjects = [
          ...(Array.isArray(mapping.subjects)
            ? mapping.subjects
            : [])
        ];

        if (!updatedSubjects[source.subjectIndex]) return;

        updatedSubjects[source.subjectIndex] = updater(
          updatedSubjects[source.subjectIndex],
          source
        );

        await updateDoc(
          doc(
            db,
            "faculty_subject_mapping",
            source.mappingId
          ),
          {
            subjects: updatedSubjects
          }
        );
      })
    );
  };

  /* =========================================================
     LESSON PLAN
  ========================================================= */
  const handleLessonUpload = async (file, row) => {
    if (!file) return;

    const requiredPermission = row?.lessonPlan ? canEdit : canAdd;

    if (!requiredPermission) {
      showMessage(
        "warning",
        row?.lessonPlan
          ? "You do not have Edit permission to replace a Lesson Plan."
          : "You do not have Add permission to upload a Lesson Plan."
      );
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot manage this subject record.");
      return;
    }

    if (!currentUser) {
      showMessage("danger", "Please login again before uploading.");
      return;
    }

    if (
      file.type &&
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      showMessage(
        "warning",
        "Lesson Plan must be uploaded as a PDF file."
      );
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      showMessage(
        "warning",
        "Maximum allowed file size is 25 MB."
      );
      return;
    }

    const uploadKey = `lessonplan__${row.rowKey}`;

    try {
      setUploadingKey(uploadKey);
      setUploadErrors((prev) => ({
        ...prev,
        [uploadKey]: ""
      }));

      setUploadProgress((prev) => ({
        ...prev,
        [uploadKey]: 0
      }));

      const storagePath = `lesson_plans/${safeDocPart(
        row.facultyCode || currentUser.uid || "faculty"
      )}/${safeDocPart(
        row.subjectCode || row.subjectId
      )}.pdf`;

      const storageRef = ref(storage, storagePath);

      // Use resumable upload wrapped in a Promise so React waits until
      // Firebase Storage really finishes before updating Firestore.
      const uploadTask = uploadBytesResumable(
        storageRef,
        file
      );

      await new Promise((resolve, reject) => {
        uploadTask.on(
          "state_changed",
          (snapshot) => {
            const progress = snapshot.totalBytes
              ? Math.round(
                  (snapshot.bytesTransferred /
                    snapshot.totalBytes) *
                    100
                )
              : 0;

            setUploadProgress((prev) => ({
              ...prev,
              [uploadKey]: progress
            }));
          },
          reject,
          resolve
        );
      });

      const downloadURL = await getDownloadURL(
        uploadTask.snapshot.ref
      );

      await updateAllDuplicateSubjectSources(
        row,
        (subject) => ({
          ...subject,
          lessonPlan: downloadURL,
          lessonPlanName: file.name,
          lessonPlanStoragePath: storagePath,
          lessonPlanUpdatedAt: new Date().toISOString()
        })
      );

      setUploadProgress((prev) => ({
        ...prev,
        [uploadKey]: 100
      }));

      showMessage(
        "success",
        `${row.subjectCode} lesson plan uploaded successfully.`
      );

      await loadUserAndSubjects(currentUser);
    } catch (error) {
      console.error("Lesson plan upload error:", error);

      const detail =
        error?.code
          ? `${error.code}: ${error.message || "Upload failed"}`
          : error?.message || "Could not upload lesson plan.";

      setUploadErrors((prev) => ({
        ...prev,
        [uploadKey]: detail
      }));

      showMessage("danger", detail);
    } finally {
      setUploadingKey("");
    }
  };

  const removeLessonPlan = async (row) => {
    if (!canDelete) {
      showMessage("warning", "You do not have Delete permission.");
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot manage this subject record.");
      return;
    }

    const proceed = window.confirm(
      `Remove Lesson Plan for ${row.subjectCode} - ${row.subjectName}?`
    );

    if (!proceed) return;

    try {
      const storagePath =
        clean(row.subject?.lessonPlanStoragePath) ||
        `lesson_plans/${safeDocPart(
          row.facultyCode || currentUser?.uid || "faculty"
        )}/${safeDocPart(
          row.subjectCode || row.subjectId
        )}.pdf`;

      try {
        await deleteObject(ref(storage, storagePath));
      } catch (storageError) {
        if (
          storageError?.code !== "storage/object-not-found"
        ) {
          console.warn(
            "Could not remove lesson plan storage object:",
            storageError
          );
        }
      }

      await updateAllDuplicateSubjectSources(
        row,
        (subject) => ({
          ...subject,
          lessonPlan: "",
          lessonPlanName: "",
          lessonPlanStoragePath: "",
          lessonPlanUpdatedAt: new Date().toISOString()
        })
      );

      showMessage(
        "success",
        "Lesson Plan removed successfully."
      );

      await loadUserAndSubjects(currentUser);
    } catch (error) {
      console.error("Lesson plan remove error:", error);

      showMessage(
        "danger",
        error.message || "Could not remove lesson plan."
      );
    }
  };

  /* =========================================================
     GENERIC RESOURCE UPLOAD
     ASSIGNMENT / NOTES / COURSE FILE
  ========================================================= */
  const uploadResource = async (file, row, type) => {
    if (!file) return;

    if (!canAdd) {
      showMessage("warning", "You do not have Add permission to upload resources.");
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot manage this subject record.");
      return;
    }

    const config = TAB_CONFIG[type];

    if (!config?.collection || !config?.folder) return;

    if (!currentUser) {
      showMessage("danger", "Please login again before uploading.");
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      showMessage(
        "warning",
        "Maximum allowed file size is 25 MB."
      );
      return;
    }

    const uploadKey = `${type}__${row.rowKey}`;

    let uploadedStorageRef = null;

    try {
      setUploadingKey(uploadKey);

      setUploadErrors((prev) => ({
        ...prev,
        [uploadKey]: ""
      }));

      setUploadProgress((prev) => ({
        ...prev,
        [uploadKey]: 0
      }));

      const path = `${config.folder}/${safeDocPart(
        row.facultyCode || currentUser.uid || "faculty"
      )}/${safeDocPart(
        row.subjectCode || row.subjectId
      )}/${Date.now()}_${safeFileName(file.name)}`;

      const storageRef = ref(storage, path);
      uploadedStorageRef = storageRef;

      const uploadTask = uploadBytesResumable(
        storageRef,
        file
      );

      // IMPORTANT FIX:
      // await the upload task instead of registering callbacks and returning.
      // This prevents the UI from remaining stuck on "Uploading 0%".
      await new Promise((resolve, reject) => {
        uploadTask.on(
          "state_changed",
          (snapshot) => {
            const progress = snapshot.totalBytes
              ? Math.round(
                  (snapshot.bytesTransferred /
                    snapshot.totalBytes) *
                    100
                )
              : 0;

            setUploadProgress((prev) => ({
              ...prev,
              [uploadKey]: progress
            }));
          },
          reject,
          resolve
        );
      });

      const url = await getDownloadURL(
        uploadTask.snapshot.ref
      );

      await addDoc(
        collection(db, config.collection),
        {
          mappingId: row.mappingId,
          mappingIds: (row.sources || []).map(
            (source) => source.mappingId
          ),

          facultyCode: row.facultyCode,
          facultyName: row.facultyName,

          collegeId: row.collegeId,
          collegeName: row.collegeName,

          departmentId: row.departmentId,
          departmentName: row.departmentName,

          branchId: row.branchId,
          branchName: row.branchName,

          schemeType: row.schemeType,
          schemeValue: row.schemeValue,

          subjectId: row.subjectId,
          subjectCode: row.subjectCode,
          subjectName: row.subjectName,

          logicalSubjectKey: row.dedupeKey,

          fileName: file.name,
          fileType: file.type || "",
          fileSize: file.size || 0,
          storagePath: path,
          url,

          uploadedByUid: currentUser.uid || "",
          uploadedByEmail: currentUser.email || "",

          createdAt: serverTimestamp()
        }
      );

      setUploadProgress((prev) => ({
        ...prev,
        [uploadKey]: 100
      }));

      showMessage(
        "success",
        `${config.label} uploaded successfully for ${row.subjectCode}.`
      );

      // Refresh the filtered resource list shown above the subject table.
      await loadTabResources(type);

      if (
        resourceModal.open &&
        resourceModal.type === type &&
        resourceModal.row?.dedupeKey === row.dedupeKey
      ) {
        await loadResourceFiles(type, row);
      }
    } catch (error) {
      console.error("Resource upload error:", error);

      const detail =
        error?.code
          ? `${error.code}: ${error.message || "Upload failed"}`
          : error?.message || "Could not upload resource.";

      setUploadErrors((prev) => ({
        ...prev,
        [uploadKey]: detail
      }));

      // If Storage succeeded but Firestore metadata failed,
      // remove the orphan file when possible.
      if (
        uploadedStorageRef &&
        (error?.code || "").startsWith("firestore/")
      ) {
        try {
          await deleteObject(uploadedStorageRef);
        } catch (_) {
          // Best-effort cleanup only.
        }
      }

      showMessage("danger", detail);
    } finally {
      setUploadingKey("");
    }
  };

  /* =========================================================
     RESOURCE FILE MANAGER
  ========================================================= */
  const openResourceManager = async (type, row) => {
    if (!canView) {
      showMessage("warning", "You do not have View permission.");
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot access this subject resource.");
      return;
    }

    setResourceModal({
      open: true,
      type,
      row
    });

    await loadResourceFiles(type, row);
  };

  const loadResourceFiles = async (type, row) => {
    const config = TAB_CONFIG[type];

    if (!config?.collection) {
      setResourceFiles([]);
      return;
    }

    try {
      setResourceLoading(true);
      setResourceFiles([]);

      const requests = [];

      if (row.subjectId) {
        requests.push(
          getDocs(
            query(
              collection(db, config.collection),
              where("subjectId", "==", row.subjectId)
            )
          )
        );
      }

      if (row.subjectCode) {
        requests.push(
          getDocs(
            query(
              collection(db, config.collection),
              where("subjectCode", "==", row.subjectCode)
            )
          )
        );
      }

      const snapshots = await Promise.all(requests);

      const fileMap = new Map();

      snapshots.forEach((snap) => {
        snap.docs.forEach((document) => {
          const item = {
            id: document.id,
            ...document.data()
          };

          const facultyMatches =
            !item.facultyCode ||
            same(item.facultyCode, row.facultyCode);

          const academicMatches =
            (!item.collegeId ||
              !row.collegeId ||
              String(item.collegeId) === String(row.collegeId)) &&
            (!item.departmentId ||
              !row.departmentId ||
              String(item.departmentId) === String(row.departmentId)) &&
            (!item.branchId ||
              !row.branchId ||
              String(item.branchId) === String(row.branchId)) &&
            (!item.schemeValue ||
              !row.schemeValue ||
              same(item.schemeValue, row.schemeValue));

          if (facultyMatches && academicMatches) {
            fileMap.set(item.id, item);
          }
        });
      });

      const files = [...fileMap.values()].sort((a, b) => {
        const aTime =
          a.createdAt?.toMillis?.() ||
          a.createdAt?.seconds ||
          0;

        const bTime =
          b.createdAt?.toMillis?.() ||
          b.createdAt?.seconds ||
          0;

        return bTime - aTime;
      });

      setResourceFiles(files);
    } catch (error) {
      console.error("Load resource files error:", error);

      showMessage(
        "danger",
        error.message || "Could not load uploaded files."
      );
    } finally {
      setResourceLoading(false);
    }
  };

  const removeResourceFile = async (
    fileItem,
    explicitType = ""
  ) => {
    if (!canDelete) {
      showMessage("warning", "You do not have Delete permission.");
      return;
    }

    if (
      fileItem?.collegeId &&
      !canAccessCollege(fileItem.collegeId)
    ) {
      showMessage("danger", "You cannot delete another college's resource.");
      return;
    }

    if (
      isFaculty &&
      fileItem?.facultyCode &&
      !same(fileItem.facultyCode, currentFacultyCode)
    ) {
      showMessage("danger", "You cannot delete another faculty's resource.");
      return;
    }

    const relatedRow =
      fileItem?.__matchedRow || resourceModal.row || null;

    if (relatedRow && !canManageRow(relatedRow)) {
      showMessage("danger", "You cannot delete this resource.");
      return;
    }

    const proceed = window.confirm(
      `Delete "${fileItem.fileName || "this file"}"?`
    );

    if (!proceed) return;

    try {
      const type =
        explicitType ||
        resourceModal.type ||
        activeTab;

      const config = TAB_CONFIG[type];

      if (!config?.collection) return;

      if (fileItem.storagePath) {
        try {
          await deleteObject(
            ref(storage, fileItem.storagePath)
          );
        } catch (storageError) {
          if (
            storageError?.code !==
            "storage/object-not-found"
          ) {
            console.warn(
              "Storage delete warning:",
              storageError
            );
          }
        }
      }

      await deleteDoc(
        doc(
          db,
          config.collection,
          fileItem.id
        )
      );

      showMessage(
        "success",
        "File removed successfully."
      );

      await loadTabResources(type);

      if (
        resourceModal.open &&
        resourceModal.row &&
        resourceModal.type === type
      ) {
        await loadResourceFiles(
          type,
          resourceModal.row
        );
      }
    } catch (error) {
      console.error("Resource delete error:", error);

      showMessage(
        "danger",
        error.message || "Could not remove file."
      );
    }
  };

  /* =========================================================
     CO / PO MAPPING - ADVANCED MATRIX
  ========================================================= */
  const openCoPoEditor = async (row) => {
    if (!canView) {
      showMessage("warning", "You do not have View permission.");
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot access this CO/PO mapping.");
      return;
    }

    try {
      setCoPoLoading(true);

      setCoPoModal({
        open: true,
        row,
        docId: ""
      });

      let existing = null;
      let existingId = "";

      // Search both subjectId and subjectCode. This keeps CO/PO stable
      // even when duplicate faculty-subject mapping documents use different IDs.
      const lookupSnaps = await Promise.all([
        row.subjectId
          ? getDocs(
              query(
                collection(db, "co_po_mapping"),
                where("subjectId", "==", row.subjectId)
              )
            )
          : Promise.resolve({ docs: [] }),

        row.subjectCode
          ? getDocs(
              query(
                collection(db, "co_po_mapping"),
                where("subjectCode", "==", row.subjectCode)
              )
            )
          : Promise.resolve({ docs: [] })
      ]);

      const docMap = new Map();

      lookupSnaps.forEach((snap) => {
        snap.docs.forEach((document) => {
          docMap.set(document.id, {
            id: document.id,
            ...document.data()
          });
        });
      });

      const docs = [...docMap.values()];

      existing =
        docs.find(
          (item) =>
            item.logicalSubjectKey &&
            item.logicalSubjectKey === row.dedupeKey
        ) ||
        docs.find(
          (item) =>
            item.mappingId === row.mappingId
        ) ||
        docs.find(
          (item) =>
            item.facultyCode &&
            same(item.facultyCode, row.facultyCode) &&
            (!item.branchId ||
              !row.branchId ||
              item.branchId === row.branchId) &&
            (!item.schemeValue ||
              !row.schemeValue ||
              same(item.schemeValue, row.schemeValue))
        ) ||
        docs.find(
          (item) =>
            !item.mappingId &&
            !item.facultyCode
        ) ||
        null;

      if (existing) {
        existingId = existing.id;
      }

      const oldCos = existing?.cos?.length
        ? existing.cos
        : parseCodes(existing?.co || "CO1, CO2, CO3");

      const oldPos = existing?.pos?.length
        ? existing.pos
        : parseCodes(existing?.po || "PO1, PO2, PO3");

      const cos = oldCos.length
        ? oldCos
        : ["CO1", "CO2", "CO3"];

      const pos = oldPos.length
        ? oldPos
        : ["PO1", "PO2", "PO3"];

      setCoPoDraft({
        cosText: cos.join(", "),
        posText: pos.join(", "),
        matrix: syncMatrix(
          cos,
          pos,
          existing?.matrix || {}
        ),
        notes: clean(existing?.notes)
      });

      setCoPoModal({
        open: true,
        row,
        docId: existingId
      });
    } catch (error) {
      console.error("Load CO/PO error:", error);

      showMessage(
        "danger",
        "Could not load CO/PO mapping."
      );
    } finally {
      setCoPoLoading(false);
    }
  };

  const updateCoPoCodes = (field, value) => {
    setCoPoDraft((prev) => {
      const next = {
        ...prev,
        [field]: value
      };

      const cos =
        field === "cosText"
          ? parseCodes(value)
          : parseCodes(prev.cosText);

      const pos =
        field === "posText"
          ? parseCodes(value)
          : parseCodes(prev.posText);

      next.matrix = syncMatrix(
        cos,
        pos,
        prev.matrix
      );

      return next;
    });
  };

  const updateMatrixValue = (co, po, value) => {
    const strength = Number(value);

    setCoPoDraft((prev) => ({
      ...prev,
      matrix: {
        ...prev.matrix,
        [co]: {
          ...(prev.matrix?.[co] || {}),
          [po]:
            strength >= 0 && strength <= 3
              ? strength
              : 0
        }
      }
    }));
  };

  const saveCoPoMapping = async () => {
    const row = coPoModal.row;

    if (!row) return;

    const isExistingMapping = Boolean(coPoModal.docId);
    const allowed = isExistingMapping ? canEdit : canAdd;

    if (!allowed) {
      showMessage(
        "warning",
        isExistingMapping
          ? "You do not have Edit permission for CO/PO Mapping."
          : "You do not have Add permission for CO/PO Mapping."
      );
      return;
    }

    if (!canManageRow(row)) {
      showMessage("danger", "You cannot manage this CO/PO mapping.");
      return;
    }

    const cos = parseCodes(coPoDraft.cosText);
    const pos = parseCodes(coPoDraft.posText);

    if (!cos.length) {
      showMessage(
        "warning",
        "Enter at least one Course Outcome (CO)."
      );

      return;
    }

    if (!pos.length) {
      showMessage(
        "warning",
        "Enter at least one Program Outcome (PO)."
      );

      return;
    }

    try {
      setCoPoSaving(true);

      const matrix = syncMatrix(
        cos,
        pos,
        coPoDraft.matrix
      );

      const payload = {
        mappingId: row.mappingId,

        facultyCode: row.facultyCode,
        facultyName: row.facultyName,

        collegeId: row.collegeId,
        collegeName: row.collegeName,

        departmentId: row.departmentId,
        departmentName: row.departmentName,

        branchId: row.branchId,
        branchName: row.branchName,

        schemeType: row.schemeType,
        schemeValue: row.schemeValue,

        subjectId: row.subjectId,
        subjectCode: row.subjectCode,
        subjectName: row.subjectName,
        logicalSubjectKey: row.dedupeKey,
        mappingIds: (row.sources || []).map(
          (source) => source.mappingId
        ),

        // New structured format.
        cos,
        pos,
        matrix,
        notes: clean(coPoDraft.notes),

        // Legacy fields retained for old pages.
        co: cos.join(","),
        po: pos.join(","),

        updatedAt: serverTimestamp(),
        updatedByUid: currentUser?.uid || "",
        updatedByEmail: currentUser?.email || ""
      };

      let targetId = coPoModal.docId;

      if (!targetId) {
        targetId = `copo_${safeDocPart(
          row.facultyCode || row.facultyName
        )}_${safeDocPart(
          row.branchId || row.branchName
        )}_${safeDocPart(
          row.schemeValue
        )}_${safeDocPart(
          row.subjectCode || row.subjectId
        )}`;

        await setDoc(
          doc(db, "co_po_mapping", targetId),
          {
            ...payload,
            createdAt: serverTimestamp()
          },
          { merge: true }
        );
      } else {
        await setDoc(
          doc(db, "co_po_mapping", targetId),
          payload,
          { merge: true }
        );
      }

      setCoPoModal((prev) => ({
        ...prev,
        docId: targetId
      }));

      showMessage(
        "success",
        `CO/PO mapping saved for ${row.subjectCode}.`
      );
    } catch (error) {
      console.error("Save CO/PO error:", error);

      showMessage(
        "danger",
        error.message || "Could not save CO/PO mapping."
      );
    } finally {
      setCoPoSaving(false);
    }
  };

  /* =========================================================
     EXPORT FILTERED SUBJECT LIST
  ========================================================= */
  const exportFilteredCSV = () => {
    if (!canExport) {
      showMessage("warning", "You do not have Export permission.");
      return;
    }

    if (!filteredRows.length) {
      showMessage(
        "warning",
        "No filtered subject records available to export."
      );

      return;
    }

    const columns = [
      "Faculty Name",
      "Faculty Code",
      "College",
      "Department",
      "Branch",
      "Scheme Type",
      "Scheme Value",
      "Subject Code",
      "Subject Name",
      "Lesson Plan"
    ];

    const csvRows = [
      columns,
      ...filteredRows.map((row) => [
        row.facultyName,
        row.facultyCode,
        row.collegeName,
        row.departmentName,
        row.branchName,
        row.schemeType,
        row.schemeValue,
        row.subjectCode,
        row.subjectName,
        row.lessonPlan ? "Uploaded" : "Pending"
      ])
    ];

    const csv = csvRows
      .map((row) =>
        row
          .map((cell) => {
            const value = String(cell ?? "");
            return `"${value.replace(/"/g, '""')}"`;
          })
          .join(",")
      )
      .join("\n");

    const blob = new Blob(
      ["\uFEFF" + csv],
      {
        type: "text/csv;charset=utf-8;"
      }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "Faculty_Subject_Mapping.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  /* =========================================================
     TAB ACTION RENDERER
  ========================================================= */
  const renderSubjectAction = (row) => {
    const uploadKey = `${activeTab}__${row.rowKey}`;
    const progress = uploadProgress[uploadKey] || 0;

    if (activeTab === "lessonplan") {
      return (
        <div>
          {row.lessonPlan ? (
            <div className="resource-action-stack">
              {canDownload && (
                <a
                  href={row.lessonPlan}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-outline-primary"
                >
                  Open Lesson Plan
                </a>
              )}

              {canEdit && (
                <label className="btn btn-sm btn-outline-secondary mb-0 resource-upload-label">
                  Replace
                <input
                  type="file"
                  hidden
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";

                    handleLessonUpload(file, row);
                  }}
                  />
                </label>
              )}

              {canDelete && (
                <button
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => removeLessonPlan(row)}
                >
                  Remove
                </button>
              )}
            </div>
          ) : canAdd ? (
            <label className="btn btn-sm btn-primary mb-0 resource-upload-label">
              {uploadingKey === uploadKey
                ? "Uploading..."
                : "Upload Lesson Plan"}

              <input
                type="file"
                hidden
                accept="application/pdf,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";

                  handleLessonUpload(file, row);
                }}
              />
            </label>
          ) : (
            <span className="text-muted small">No Add permission</span>
          )}
          {uploadErrors[uploadKey] && (
            <div className="small text-danger mt-2">
              {uploadErrors[uploadKey]}
            </div>
          )}
        </div>
      );
    }

    if (
      activeTab === "assignments" ||
      activeTab === "notes" ||
      activeTab === "coursefiles"
    ) {
      const config = TAB_CONFIG[activeTab];

      return (
        <div>
          <div className="resource-action-stack">
            {canAdd && (
              <label
                className="btn btn-sm btn-primary mb-0 resource-upload-label"
                title={`Upload ${config.label}`}
              >
              {uploadingKey === uploadKey
                ? `Uploading ${progress}%`
                : `Upload ${config.label}`}

              <input
                type="file"
                hidden
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";

                  uploadResource(
                    file,
                    row,
                    activeTab
                  );
                }}
                />
              </label>
            )}

            <button
              className="btn btn-sm btn-outline-dark"
              onClick={() =>
                openResourceManager(
                  activeTab,
                  row
                )
              }
            >
              View Files
            </button>
          </div>

          {uploadingKey === uploadKey && (
            <div className="resource-progress mt-2">
              <div
                className="resource-progress-bar"
                style={{
                  width: `${progress}%`
                }}
              />
            </div>
          )}

          {uploadErrors[uploadKey] && (
            <div className="small text-danger mt-2">
              {uploadErrors[uploadKey]}
            </div>
          )}
        </div>
      );
    }

    if (activeTab === "copo") {
      if (!canView) return null;

      return (
        <button
          className="btn btn-sm btn-primary"
          onClick={() => openCoPoEditor(row)}
        >
          {canAdd || canEdit ? "Manage CO / PO Matrix" : "View CO / PO Matrix"}
        </button>
      );
    }

    return null;
  };

  /* =========================================================
     LOADING / ACCESS DENIED
  ========================================================= */
  if (permissionLoading || currentUserLoading) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Faculty</li>
            <li className="breadcrumb-item active">
              My Subjects & Course Resources
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              <div className="spinner-border text-primary" role="status" />
              <div className="mt-2">Loading permissions and login scope...</div>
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
            <li className="breadcrumb-item">Faculty</li>
            <li className="breadcrumb-item active">
              My Subjects & Course Resources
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

  const currentCollegeName =
    subjects.find((item) => item.collegeId === scopedCollegeId)?.collegeName ||
    userProfile?.collegeName ||
    userProfile?.college?.name ||
    "-";

  /* =========================================================
     UI
  ========================================================= */
  return (
    <div className="container-fluid">
      <style>{`
        .my-subjects-summary {
          border: 1px solid #e2e6ea;
          background: #fff;
          height: 100%;
        }

        .my-subjects-summary .summary-value {
          font-size: 23px;
          font-weight: 700;
          line-height: 1.15;
        }

        .my-subject-tabbar {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }

        .my-subject-toolbar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 7px;
        }

        .my-subject-table th {
          white-space: nowrap;
          vertical-align: middle;
        }

        .my-subject-table td {
          vertical-align: middle;
        }

        .subject-code-badge {
          display: inline-block;
          font-size: 11px;
          padding: 4px 7px;
          background: #eef2f7;
          border: 1px solid #dce2ea;
          font-weight: 700;
          margin-bottom: 4px;
        }

        .resource-action-stack {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          align-items: center;
        }

        /* File-upload controls are labels, so explicitly force hand cursor. */
        .resource-upload-label,
        .resource-upload-label:hover,
        .resource-upload-label *,
        .resource-upload-label:hover * {
          cursor: pointer !important;
        }

        .uploaded-resource-table th,
        .uploaded-resource-table td {
          vertical-align: middle;
        }

        .uploaded-resource-file {
          max-width: 260px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .uploaded-resource-count {
          display: inline-block;
          min-width: 28px;
          text-align: center;
          padding: 3px 8px;
          border: 1px solid #dce2ea;
          background: #f7f9fc;
          font-weight: 700;
          font-size: 12px;
        }

        .resource-progress {
          height: 6px;
          background: #e9ecef;
          overflow: hidden;
        }

        .resource-progress-bar {
          height: 100%;
          background: #6f1496;
          transition: width .2s ease;
        }

        .copo-table th,
        .copo-table td {
          text-align: center;
          vertical-align: middle;
          white-space: nowrap;
        }

        .copo-table th:first-child,
        .copo-table td:first-child {
          text-align: left;
          font-weight: 700;
          position: sticky;
          left: 0;
          background: #fff;
          z-index: 2;
        }

        .copo-strength-select {
          min-width: 72px;
        }

        .resource-list-item {
          border: 1px solid #e3e6ea;
          padding: 12px;
          margin-bottom: 8px;
          background: #fff;
        }

        .role-banner {
          border-left: 4px solid #6f1496;
          background: #faf7fc;
          padding: 10px 12px;
          margin-bottom: 15px;
        }

        .my-subject-table {
          min-width: 980px;
        }

        .uploaded-resource-table {
          min-width: 980px;
        }

        .my-subject-modal {
          position: fixed;
          inset: 0;
          overflow: hidden;
          padding: 12px;
        }

        .my-subject-modal .modal-dialog {
          width: 100%;
          height: calc(100dvh - 24px);
          margin: 0 auto;
        }

        .my-subject-modal .modal-content {
          height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .my-subject-modal .modal-header {
          flex: 0 0 auto;
        }

        .my-subject-modal .modal-scroll-body {
          flex: 1 1 auto;
          min-height: 0;
          max-height: none;
          overflow-y: auto;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .my-subject-modal .modal-footer {
          flex: 0 0 auto;
          position: sticky;
          bottom: 0;
          z-index: 3;
          background: #fff;
          padding-bottom: max(12px, env(safe-area-inset-bottom));
        }

        @media (max-width: 767px) {
          .my-subject-tabbar .btn {
            width: 100%;
          }

          .my-subject-toolbar {
            width: 100%;
          }

          .my-subject-toolbar .btn {
            width: 100%;
          }

          .resource-action-stack {
            width: 100%;
          }

          .resource-action-stack .btn,
          .resource-action-stack .resource-upload-label {
            width: 100%;
            text-align: center;
          }

          .my-subject-modal {
            padding: 10px;
          }

          .my-subject-modal .modal-dialog {
            height: calc(100dvh - 20px);
          }
        }
      `}</style>

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Faculty
          </li>

          <li className="breadcrumb-item active">
            My Subjects & Course Resources
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-12 col-lg-12 col-md-12 col-sm-12">
            {message.text && (
              <div
                className={`alert alert-${message.type} py-2`}
              >
                {message.text}
              </div>
            )}

            {scopeError && (
              <div className="alert alert-danger py-2">
                {scopeError}
              </div>
            )}

            {/* ================= ROLE INFORMATION ================= */}
            <div className="role-banner">
              <strong>
                {isSuperAdmin
                  ? "Super Admin View"
                  : isFaculty
                    ? "Faculty View"
                    : `${activeRole || "Role"} View`}
              </strong>

              <div className="small text-muted mt-1">
                {isSuperAdmin
                  ? "You can view permitted subject resources across all colleges."
                  : isFaculty
                    ? `Showing only your mapped subjects${
                        currentFacultyCode
                          ? ` (${currentFacultyCode})`
                          : ""
                      } in ${currentCollegeName}.`
                    : `Showing only ${currentCollegeName} subject resources allowed for the selected role.`}
              </div>
            </div>

            {/* ================= SUMMARY CARDS ================= */}
            <div className="row gutters">
              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                <div className="my-subjects-summary p-3">
                  <small className="text-muted">
                    Faculty
                  </small>
                  <div className="summary-value mt-1">
                    {summary.faculty}
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                <div className="my-subjects-summary p-3">
                  <small className="text-muted">
                    Mapping Records
                  </small>
                  <div className="summary-value mt-1">
                    {summary.mappings}
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                <div className="my-subjects-summary p-3">
                  <small className="text-muted">
                    Subjects
                  </small>
                  <div className="summary-value mt-1">
                    {summary.subjects}
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-6 mb-3">
                <div className="my-subjects-summary p-3">
                  <small className="text-muted">
                    Lesson Plans Uploaded
                  </small>
                  <div className="summary-value mt-1">
                    {summary.lessonPlans}
                  </div>
                </div>
              </div>
            </div>

            {/* ================= TAB CARD ================= */}
            <div className="card mb-3">
              <div className="card-header">
                <div className="card-title">
                  <u>Course Resource Manager</u>
                </div>
              </div>

              <div className="card-body">
                <div className="my-subject-tabbar">
                  {Object.entries(TAB_CONFIG).map(
                    ([key, config]) => (
                      <button
                        key={key}
                        className={`btn ${
                          activeTab === key
                            ? "btn-primary"
                            : "btn-outline-primary"
                        }`}
                        onClick={() =>
                          setActiveTab(key)
                        }
                      >
                        {config.label}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* ================= SEARCH / FILTER CARD ================= */}
            <div className="card mb-3">
              <div className="card-header">
                <div className="d-flex flex-wrap align-items-center justify-content-between w-100">
                  <div>
                    <div className="card-title mb-0">
                      <u>Search & Filter Subjects</u>
                    </div>

                    <small className="text-muted">
                      Search faculty, subject, department,
                      branch, college or scheme.
                    </small>
                  </div>

                  <div className="my-subject-toolbar mt-2 mt-md-0">
                    {canExport && (
                      <button
                        className="btn btn-sm btn-outline-success"
                        onClick={exportFilteredCSV}
                      >
                        Export CSV
                      </button>
                    )}

                    <button
                      className="btn btn-sm btn-light"
                      onClick={clearSearchFilters}
                    >
                      Clear Filters
                    </button>
                  </div>
                </div>
              </div>

              <div className="card-body">
                <div className="row">
                  <div className="col-xl-4 col-lg-4 col-md-12 mb-2">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Search faculty code/name, subject code/name..."
                      value={searchTerm}
                      onChange={(e) =>
                        setSearchTerm(e.target.value)
                      }
                    />
                  </div>

                  {!isFaculty && (
                    <div className="col-xl-2 col-lg-2 col-md-4 mb-2">
                      <select
                        className="form-control"
                        value={facultyFilter}
                        onChange={(e) =>
                          setFacultyFilter(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          All Faculty
                        </option>

                        {facultyOptions.map(
                          (value) => {
                            const [
                              facultyName,
                              facultyCode
                            ] = value.split("||");

                            return (
                              <option
                                key={value}
                                value={value}
                              >
                                {facultyName}
                                {facultyCode
                                  ? ` (${facultyCode})`
                                  : ""}
                              </option>
                            );
                          }
                        )}
                      </select>
                    </div>
                  )}

                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">
                    {isSuperAdmin ? (
                      <select
                        className="form-control"
                        value={collegeFilter}
                        onChange={(e) =>
                          setCollegeFilter(e.target.value)
                        }
                      >
                        <option value="">All Colleges</option>

                        {collegeOptions.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="form-control"
                        value={currentCollegeName}
                        readOnly
                        title="College is locked to the logged-in ERP user"
                      />
                    )}
                  </div>

                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">
                    <select
                      className="form-control"
                      value={departmentFilter}
                      onChange={(e) =>
                        setDepartmentFilter(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        All Departments
                      </option>

                      {departmentOptions.map(
                        (value) => (
                          <option
                            key={value}
                            value={value}
                          >
                            {value}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">
                    <select
                      className="form-control"
                      value={branchFilter}
                      onChange={(e) =>
                        setBranchFilter(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        All Branches
                      </option>

                      {branchOptions.map(
                        (value) => (
                          <option
                            key={value}
                            value={value}
                          >
                            {value}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">
                    <select
                      className="form-control"
                      value={schemeFilter}
                      onChange={(e) =>
                        setSchemeFilter(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        All Schemes
                      </option>

                      {schemeOptions.map(
                        (value) => (
                          <option
                            key={value}
                            value={value}
                          >
                            {value}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>

                <div className="small text-muted mt-2">
                  Showing{" "}
                  <strong>{filteredRows.length}</strong>{" "}
                  unique subject record(s).
                  {subjects.reduce(
                    (count, mapping) =>
                      count +
                      (Array.isArray(mapping.subjects)
                        ? mapping.subjects.length
                        : 0),
                    0
                  ) > subjectRows.length && (
                    <>
                      {" "}
                      <span className="text-success">
                        Duplicate subject mappings have been merged automatically.
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* =====================================================
                FILTERED UPLOADED RESOURCES
                Lecture Notes are shown here first based on the current
                Faculty/College/Department/Branch/Scheme filters.
                The remaining subject upload list is shown below.
            ===================================================== */}
            {(activeTab === "notes" ||
              activeTab === "assignments" ||
              activeTab === "coursefiles") && (
              <div className="card mb-3">
                <div className="card-header">
                  <div className="d-flex flex-wrap align-items-center justify-content-between w-100">
                    <div>
                      <div className="card-title mb-0">
                        <u>
                          Uploaded{" "}
                          {TAB_CONFIG[activeTab]?.label}
                        </u>
                      </div>

                      <small className="text-muted">
                        Showing uploaded files that match
                        the current filters first.
                      </small>
                    </div>

                    <div className="d-flex align-items-center mt-2 mt-md-0">
                      <span className="uploaded-resource-count mr-2">
                        {filteredTabResources.length}
                      </span>

                      <button
                        className="btn btn-sm btn-outline-primary"
                        onClick={() =>
                          loadTabResources(activeTab)
                        }
                        disabled={tabResourceLoading}
                      >
                        {tabResourceLoading
                          ? "Refreshing..."
                          : "Refresh Files"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="card-body">
                  <div className="row mb-3">
                    <div className="col-xl-6 col-lg-7 col-md-12">
                      <input
                        type="text"
                        className="form-control"
                        placeholder={`Search uploaded ${TAB_CONFIG[
                          activeTab
                        ]?.label?.toLowerCase()} by file, subject, faculty...`}
                        value={resourceSearchTerm}
                        onChange={(e) =>
                          setResourceSearchTerm(
                            e.target.value
                          )
                        }
                      />
                    </div>
                  </div>

                  {tabResourceLoading ? (
                    <div className="text-center py-4">
                      Loading uploaded{" "}
                      {TAB_CONFIG[
                        activeTab
                      ]?.label?.toLowerCase()}
                      ...
                    </div>
                  ) : filteredTabResources.length ? (
                    <div className="table-responsive">
                      <table className="table table-bordered table-hover uploaded-resource-table mb-0">
                        <thead className="table-primary">
                          <tr>
                            <th style={{ width: 60 }}>
                              S.No.
                            </th>

                            {!isFaculty && (
                              <th>Faculty</th>
                            )}

                            <th>Academic Context</th>
                            <th>Subject</th>
                            <th>File</th>
                            <th>Uploaded On</th>
                            <th style={{ minWidth: 190 }}>
                              Actions
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {filteredTabResources.map(
                            (fileItem, index) => {
                              const row =
                                fileItem.__matchedRow ||
                                {};

                              return (
                                <tr
                                  key={
                                    fileItem.id ||
                                    `${fileItem.fileName}-${index}`
                                  }
                                >
                                  <td>{index + 1}</td>

                                  {!isFaculty && (
                                    <td
                                      style={{
                                        minWidth: 170
                                      }}
                                    >
                                      <strong>
                                        {fileItem.facultyName ||
                                          row.facultyName ||
                                          "-"}
                                      </strong>

                                      <div className="small text-muted">
                                        {fileItem.facultyCode ||
                                          row.facultyCode ||
                                          "-"}
                                      </div>
                                    </td>
                                  )}

                                  <td
                                    style={{
                                      minWidth: 220
                                    }}
                                  >
                                    <strong>
                                      {fileItem.collegeName ||
                                        row.collegeName ||
                                        "-"}
                                    </strong>

                                    <div className="small text-muted">
                                      {fileItem.departmentName ||
                                        row.departmentName ||
                                        "-"}
                                    </div>

                                    <div className="small text-muted">
                                      {fileItem.branchName ||
                                        row.branchName ||
                                        "-"}
                                    </div>

                                    <div className="small text-muted">
                                      {fileItem.schemeType ||
                                        row.schemeType ||
                                        "Scheme"}{" "}
                                      -{" "}
                                      {fileItem.schemeValue ||
                                        row.schemeValue ||
                                        "-"}
                                    </div>
                                  </td>

                                  <td
                                    style={{
                                      minWidth: 210
                                    }}
                                  >
                                    <span className="subject-code-badge">
                                      {fileItem.subjectCode ||
                                        row.subjectCode ||
                                        "NO CODE"}
                                    </span>

                                    <div>
                                      <strong>
                                        {fileItem.subjectName ||
                                          row.subjectName ||
                                          "-"}
                                      </strong>
                                    </div>
                                  </td>

                                  <td>
                                    <div
                                      className="uploaded-resource-file"
                                      title={
                                        fileItem.fileName ||
                                        "Uploaded File"
                                      }
                                    >
                                      <strong>
                                        {fileItem.fileName ||
                                          "Uploaded File"}
                                      </strong>
                                    </div>
                                  </td>

                                  <td
                                    style={{
                                      minWidth: 160
                                    }}
                                  >
                                    {formatDateTime(
                                      fileItem.createdAt
                                    )}
                                  </td>

                                  <td>
                                    <div className="resource-action-stack">
                                      {canDownload && fileItem.url && (
                                        <a
                                          href={
                                            fileItem.url
                                          }
                                          target="_blank"
                                          rel="noreferrer"
                                          className="btn btn-sm btn-outline-primary"
                                        >
                                          Open / Download
                                        </a>
                                      )}

                                      {canDelete && (
                                        <button
                                          className="btn btn-sm btn-outline-danger"
                                          onClick={() =>
                                            removeResourceFile(
                                            fileItem,
                                            activeTab
                                          )
                                        }
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center text-muted py-4">
                      No uploaded{" "}
                      {TAB_CONFIG[
                        activeTab
                      ]?.label?.toLowerCase()}{" "}
                      match the current filters.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= SUBJECT TABLE ================= */}
            <div className="card">
              <div className="card-header">
                <div className="d-flex flex-wrap align-items-center justify-content-between w-100">
                  <div>
                    <div className="card-title mb-0">
                      <u>
                        {TAB_CONFIG[activeTab]?.label}
                      </u>
                    </div>

                    <small className="text-muted">
                      {activeTab === "assignments" ||
                      activeTab === "notes" ||
                      activeTab === "coursefiles"
                        ? "Remaining filtered subjects that do not yet have an uploaded file are shown here."
                        : "Manage the selected resource for each mapped subject."}
                    </small>
                  </div>

                  {!loading && (
                    <button
                      className="btn btn-sm btn-outline-primary mt-2 mt-md-0"
                      onClick={() =>
                        loadUserAndSubjects(currentUser)
                      }
                    >
                      Refresh
                    </button>
                  )}
                </div>
              </div>

              <div className="card-body p-0">
                {loading ? (
                  <div className="text-center py-5">
                    Loading subject mappings...
                  </div>
                ) : !(
                    activeTab === "assignments" ||
                    activeTab === "notes" ||
                    activeTab === "coursefiles"
                      ? remainingFilteredRows
                      : filteredRows
                  ).length ? (
                  <div className="text-center py-5 text-muted">
                    {activeTab === "assignments" ||
                    activeTab === "notes" ||
                    activeTab === "coursefiles"
                      ? `All filtered subjects already have uploaded ${
                          TAB_CONFIG[activeTab]?.label || "resources"
                        }. They are shown above.`
                      : "No subject mapping matches the current search/filter."}
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover mb-0 my-subject-table">
                      <thead className="table-primary">
                        <tr>
                          <th style={{ width: 60 }}>
                            S.No.
                          </th>

                          {!isFaculty && (
                            <th>Faculty</th>
                          )}

                          <th>Academic Context</th>
                          <th>Subject</th>
                          <th>Scheme</th>
                          <th>Status</th>
                          <th style={{ minWidth: 300 }}>
                            {TAB_CONFIG[activeTab]?.label}
                          </th>
                        </tr>
                      </thead>

                      <tbody>
                        {(activeTab === "assignments" ||
                        activeTab === "notes" ||
                        activeTab === "coursefiles"
                          ? remainingFilteredRows
                          : filteredRows
                        ).map(
                          (row, index) => (
                            <tr key={row.rowKey}>
                              <td>{index + 1}</td>

                              {!isFaculty && (
                                <td
                                  style={{
                                    minWidth: 180
                                  }}
                                >
                                  <strong>
                                    {row.facultyName ||
                                      "-"}
                                  </strong>

                                  <div className="small text-muted mt-1">
                                    {row.facultyCode ||
                                      "No Faculty Code"}
                                  </div>
                                </td>
                              )}

                              <td
                                style={{
                                  minWidth: 240
                                }}
                              >
                                <strong>
                                  {row.collegeName ||
                                    "-"}
                                </strong>

                                <div className="small text-muted">
                                  {row.departmentName ||
                                    "-"}
                                </div>

                                <div className="small text-muted">
                                  {row.branchName || "-"}
                                </div>
                              </td>

                              <td
                                style={{
                                  minWidth: 230
                                }}
                              >
                                <span className="subject-code-badge">
                                  {row.subjectCode ||
                                    "NO CODE"}
                                </span>

                                <div>
                                  <strong>
                                    {row.subjectName ||
                                      "-"}
                                  </strong>
                                </div>
                              </td>

                              <td
                                style={{
                                  minWidth: 140
                                }}
                              >
                                <strong>
                                  {row.schemeType ||
                                    "Scheme"}
                                </strong>

                                <div className="small text-muted">
                                  {row.schemeValue ||
                                    "-"}
                                </div>
                              </td>

                              <td>
                                <span
                                  className={`badge ${
                                    row.isActive
                                      ? "badge-success"
                                      : "badge-secondary"
                                  }`}
                                >
                                  {row.isActive
                                    ? "Active"
                                    : "Inactive"}
                                </span>
                              </td>

                              <td>
                                {renderSubjectAction(
                                  row
                                )}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================
          RESOURCE MANAGER MODAL
      ===================================================== */}
      {resourceModal.open &&
        resourceModal.row && (
          <div
            className="modal fade show d-block my-subject-modal"
            style={{
              background:
                "rgba(0,0,0,.55)"
            }}
          >
            <div className="modal-dialog modal-lg">
              <div className="modal-content">
                <div className="modal-header bg-dark text-white">
                  <div>
                    <h5 className="modal-title mb-1">
                      {
                        TAB_CONFIG[
                          resourceModal.type
                        ]?.label
                      }
                    </h5>

                    <small>
                      {
                        resourceModal.row
                          .subjectCode
                      }{" "}
                      -{" "}
                      {
                        resourceModal.row
                          .subjectName
                      }
                    </small>
                  </div>

                  <button
                    className="close text-white"
                    onClick={() => {
                      setResourceModal({
                        open: false,
                        type: "",
                        row: null
                      });

                      setResourceFiles([]);
                    }}
                  >
                    &times;
                  </button>
                </div>

                <div className="modal-body modal-scroll-body">
                  {resourceLoading ? (
                    <div className="text-center py-5">
                      Loading files...
                    </div>
                  ) : resourceFiles.length ? (
                    resourceFiles.map(
                      (fileItem) => (
                        <div
                          className="resource-list-item"
                          key={fileItem.id}
                        >
                          <div className="d-flex flex-wrap align-items-center justify-content-between">
                            <div>
                              <strong>
                                {fileItem.fileName ||
                                  "Uploaded File"}
                              </strong>

                              <div className="small text-muted mt-1">
                                {fileItem.facultyName ||
                                  resourceModal.row
                                    .facultyName}
                                {fileItem.facultyCode
                                  ? ` (${fileItem.facultyCode})`
                                  : ""}
                              </div>
                            </div>

                            <div className="resource-action-stack mt-2 mt-md-0">
                              {canDownload && fileItem.url && (
                                <a
                                  className="btn btn-sm btn-outline-primary"
                                  href={
                                    fileItem.url
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Open / Download
                                </a>
                              )}

                              {canDelete && (
                                <button
                                  className="btn btn-sm btn-outline-danger"
                                  onClick={() =>
                                    removeResourceFile(
                                      fileItem
                                    )
                                  }
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    )
                  ) : (
                    <div className="text-center text-muted py-5">
                      No uploaded files found for
                      this subject.
                    </div>
                  )}
                </div>

                <div className="modal-footer">
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      setResourceModal({
                        open: false,
                        type: "",
                        row: null
                      });

                      setResourceFiles([]);
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* =====================================================
          CO / PO MATRIX MODAL
      ===================================================== */}
      {coPoModal.open &&
        coPoModal.row && (
          <div
            className="modal fade show d-block my-subject-modal"
            style={{
              background:
                "rgba(0,0,0,.55)"
            }}
          >
            <div className="modal-dialog modal-xl">
              <div className="modal-content">
                <div className="modal-header bg-dark text-white">
                  <div>
                    <h5 className="modal-title mb-1">
                      CO / PO Mapping Matrix
                    </h5>

                    <small>
                      {
                        coPoModal.row
                          .subjectCode
                      }{" "}
                      -{" "}
                      {
                        coPoModal.row
                          .subjectName
                      }
                    </small>
                  </div>

                  <button
                    className="close text-white"
                    onClick={() =>
                      setCoPoModal({
                        open: false,
                        row: null,
                        docId: ""
                      })
                    }
                  >
                    &times;
                  </button>
                </div>

                <div className="modal-body modal-scroll-body">
                  {coPoLoading ? (
                    <div className="text-center py-5">
                      Loading CO/PO mapping...
                    </div>
                  ) : (
                    <>
                      <div className="row">
                        <div className="col-md-6 mb-3">
                          <label className="font-weight-bold">
                            Course Outcomes (CO)
                          </label>

                          <textarea
                            className="form-control"
                            rows="3"
                            placeholder="CO1, CO2, CO3, CO4"
                            value={
                              coPoDraft.cosText
                            }
                            disabled={!(canEdit || (!coPoModal.docId && canAdd))}
                            onChange={(e) =>
                              updateCoPoCodes(
                                "cosText",
                                e.target.value
                              )
                            }
                          />

                          <small className="text-muted">
                            Separate outcomes using
                            comma, newline, semicolon or
                            |.
                          </small>
                        </div>

                        <div className="col-md-6 mb-3">
                          <label className="font-weight-bold">
                            Program Outcomes (PO)
                          </label>

                          <textarea
                            className="form-control"
                            rows="3"
                            placeholder="PO1, PO2, PO3 ... PO12"
                            value={
                              coPoDraft.posText
                            }
                            disabled={!(canEdit || (!coPoModal.docId && canAdd))}
                            onChange={(e) =>
                              updateCoPoCodes(
                                "posText",
                                e.target.value
                              )
                            }
                          />

                          <small className="text-muted">
                            You can use PO1...PO12 or
                            your own configured outcome
                            codes.
                          </small>
                        </div>
                      </div>

                      <div className="alert alert-light border py-2">
                        <strong>
                          Mapping Strength:
                        </strong>{" "}
                        0 = No Mapping, 1 = Low, 2 =
                        Moderate, 3 = High
                      </div>

                      {parseCodes(
                        coPoDraft.cosText
                      ).length > 0 &&
                      parseCodes(
                        coPoDraft.posText
                      ).length > 0 ? (
                        <div className="table-responsive">
                          <table className="table table-bordered table-sm copo-table">
                            <thead className="table-primary">
                              <tr>
                                <th>CO \ PO</th>

                                {parseCodes(
                                  coPoDraft.posText
                                ).map((po) => (
                                  <th key={po}>
                                    {po}
                                  </th>
                                ))}
                              </tr>
                            </thead>

                            <tbody>
                              {parseCodes(
                                coPoDraft.cosText
                              ).map((co) => (
                                <tr key={co}>
                                  <td>{co}</td>

                                  {parseCodes(
                                    coPoDraft.posText
                                  ).map((po) => (
                                    <td
                                      key={`${co}-${po}`}
                                    >
                                      <select
                                        className="form-control form-control-sm copo-strength-select"
                                        value={
                                          coPoDraft
                                            .matrix?.[
                                            co
                                          ]?.[po] ?? 0
                                        }
                                        disabled={!(canEdit || (!coPoModal.docId && canAdd))}
                                        onChange={(
                                          e
                                        ) =>
                                          updateMatrixValue(
                                            co,
                                            po,
                                            e.target
                                              .value
                                          )
                                        }
                                      >
                                        <option value="0">
                                          0
                                        </option>
                                        <option value="1">
                                          1
                                        </option>
                                        <option value="2">
                                          2
                                        </option>
                                        <option value="3">
                                          3
                                        </option>
                                      </select>
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="text-center text-muted py-4">
                          Enter CO and PO codes to
                          generate the matrix.
                        </div>
                      )}

                      <div className="form-group mt-3">
                        <label className="font-weight-bold">
                          Mapping Notes / Remarks
                        </label>

                        <textarea
                          className="form-control"
                          rows="3"
                          placeholder="Optional notes related to this CO/PO mapping..."
                          value={
                            coPoDraft.notes
                          }
                          disabled={!(canEdit || (!coPoModal.docId && canAdd))}
                          onChange={(e) =>
                            setCoPoDraft(
                              (prev) => ({
                                ...prev,
                                notes:
                                  e.target
                                    .value
                              })
                            )
                          }
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="modal-footer">
                  <button
                    className="btn btn-secondary"
                    onClick={() =>
                      setCoPoModal({
                        open: false,
                        row: null,
                        docId: ""
                      })
                    }
                  >
                    Cancel
                  </button>

                  {(canEdit || (!coPoModal.docId && canAdd)) && (
                    <button
                      className="btn btn-success"
                      disabled={
                        coPoSaving || coPoLoading
                      }
                      onClick={saveCoPoMapping}
                    >
                      {coPoSaving
                        ? "Saving..."
                        : "Save CO / PO Mapping"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};

export default MySubjects;

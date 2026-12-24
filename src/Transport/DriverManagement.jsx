import React, {
  useEffect,
  useMemo,
  useState
} from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytes
} from "firebase/storage";
import { onAuthStateChanged } from "firebase/auth";
import * as XLSX from "xlsx";
import {
  auth,
  db
} from "../firebase/firebase";
import {
  usePagePermissions
} from "../hooks/usePagePermissions";
/* =========================================================
   HELPERS
========================================================= */
const normalizeRole = value => {
  return String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      /[\s_-]/g,
      ""
    );
};
const normalizeText = value => {
  return String(
    value || ""
  )
    .trim()
    .toLowerCase();
};
const todayText = () => {
  return new Date()
    .toISOString()
    .split("T")[0];
};
const cleanFileName = value => {
  return String(
    value || "document"
  )
    .replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
};
const formatDate = value => {
  if (!value) {
    return "-";
  }
  try {
    return new Date(
      `${value}T00:00:00`
    ).toLocaleDateString(
      "en-IN"
    );
  } catch {
    return value;
  }
};
const daysUntil = dateString => {
  if (!dateString) {
    return null;
  }
  const today =
    new Date();
  today.setHours(
    0,
    0,
    0,
    0
  );
  const target =
    new Date(
      `${dateString}T00:00:00`
    );
  return Math.ceil(
    (
      target.getTime() -
      today.getTime()
    ) /
    (
      1000 *
      60 *
      60 *
      24
    )
  );
};
/* =========================================================
   DATE RANGE OVERLAP
========================================================= */
const dateRangesOverlap = (
  startA,
  endA,
  startB,
  endB
) => {
  const aStart =
    startA ||
    "0000-01-01";
  const aEnd =
    endA ||
    "9999-12-31";
  const bStart =
    startB ||
    "0000-01-01";
  const bEnd =
    endB ||
    "9999-12-31";
  return (
    aStart <= bEnd &&
    bStart <= aEnd
  );
};
/* =========================================================
   SHIFT OVERLAP
========================================================= */
const shiftOverlaps = (
  shiftA,
  shiftB
) => {
  const a =
    normalizeText(
      shiftA
    );
  const b =
    normalizeText(
      shiftB
    );
  if (
    a === "all_day" ||
    b === "all_day"
  ) {
    return true;
  }
  return a === b;
};
/* =========================================================
   DOCUMENT TYPES
========================================================= */
const driverDocumentTypes = [
  "Driving License",
  "Aadhaar Card",
  "PAN Card",
  "Police Verification",
  "Medical Certificate",
  "Address Proof",
  "Employment Document",
  "Training Certificate",
  "Eye Test Certificate",
  "Other"
];
/* =========================================================
   DRIVER STATUS
========================================================= */
const driverStatuses = [
  {
    value: "active",
    label: "Active"
  },
  {
    value: "on_leave",
    label: "On Leave"
  },
  {
    value: "inactive",
    label: "Inactive"
  },
  {
    value: "suspended",
    label: "Suspended"
  }
];
/* =========================================================
   LICENSE TYPES
========================================================= */
const licenseTypes = [
  "LMV",
  "LMV-TR",
  "HMV",
  "HGMV",
  "HTV",
  "Transport",
  "Commercial",
  "Other"
];
/* =========================================================
   EMPTY DOCUMENT
========================================================= */
const emptyDocument = () => ({
  id:
    `${Date.now()}_${Math.random()}`,
  documentType:
    "",
  documentNumber:
    "",
  issueDate:
    "",
  expiryDate:
    "",
  remarks:
    "",
  fileName:
    "",
  fileURL:
    "",
  storagePath:
    "",
  file:
    null
});
/* =========================================================
   INITIAL DRIVER FORM
========================================================= */
const initialDriverForm = (
  collegeId = ""
) => ({
  collegeId,
  driverCode:
    "",
  name:
    "",
  mobile:
    "",
  alternateMobile:
    "",
  emergencyContact:
    "",
  emergencyContactName:
    "",
  email:
    "",
  dateOfBirth:
    "",
  bloodGroup:
    "",
  address:
    "",
  city:
    "",
  state:
    "",
  pincode:
    "",
  aadhaarNumber:
    "",
  joiningDate:
    "",
  experienceYears:
    "",
  previousEmployer:
    "",
  licenseNumber:
    "",
  licenseType:
    "Transport",
  licenseIssueDate:
    "",
  licenseExpiryDate:
    "",
  status:
    "active",
  remarks:
    "",
  documents:
    []
});
/* =========================================================
   INITIAL ASSIGNMENT FORM
========================================================= */
const initialAssignmentForm = () => ({
  driverId:
    "",
  vehicleId:
    "",
  shift:
    "all_day",
  fromDate:
    todayText(),
  toDate:
    "",
  assignmentType:
    "regular",
  remarks:
    "",
  status:
    "active"
});
/* =========================================================
   COMPONENT
========================================================= */
export const DriverManagement = () => {
  /* =======================================================
     PERMISSIONS
  ======================================================= */
  const permissionData =
    usePagePermissions();
  const {
    activeRole,
    pagePath,
    loading:
      permissionLoading,
    error:
      permissionError,
    canView,
    canAdd,
    canEdit,
    canExport,
    canDownload
  } =
    permissionData;
  const canDelete =
    permissionData?.canDelete ??
    false;
  const activeRoleKey =
    normalizeRole(
      activeRole
    );
  const isSuperAdmin =
    activeRoleKey ===
    "superadmin";
  /* =======================================================
     CURRENT ERP USER
  ======================================================= */
  const [
    currentERPUser,
    setCurrentERPUser
  ] =
    useState(null);
  const [
    currentUserLoading,
    setCurrentUserLoading
  ] =
    useState(true);
  const [
    scopeError,
    setScopeError
  ] =
    useState("");
  const [
    scopedCollegeId,
    setScopedCollegeId
  ] =
    useState("");
  const [
    scopeLoading,
    setScopeLoading
  ] =
    useState(true);
  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.collegeCode ||
    (
      typeof currentERPUser?.college ===
      "string"
        ? currentERPUser.college
        : ""
    ) ||
    currentERPUser?.collegeName ||
    "";
  const currentUserCollegeId =
    scopedCollegeId;
  /* =======================================================
     MASTER DATA
  ======================================================= */
  const [
    colleges,
    setColleges
  ] =
    useState([]);
  const [
    vehicles,
    setVehicles
  ] =
    useState([]);
  /* =======================================================
     DRIVERS
  ======================================================= */
  const [
    drivers,
    setDrivers
  ] =
    useState([]);
  const [
    driverAssignments,
    setDriverAssignments
  ] =
    useState([]);
  /* =======================================================
     FILTERS
  ======================================================= */
  const [
    filters,
    setFilters
  ] =
    useState({
      collegeId:
        "",
      status:
        "",
      vehicleId:
        "",
      search:
        ""
    });
  /* =======================================================
     ADD / EDIT DRIVER
  ======================================================= */
  const [
    showDriverModal,
    setShowDriverModal
  ] =
    useState(false);
  const [
    editingDriver,
    setEditingDriver
  ] =
    useState(null);
  const [
    driverForm,
    setDriverForm
  ] =
    useState(
      initialDriverForm()
    );
  /* =======================================================
     VIEW DRIVER
  ======================================================= */
  const [
    viewDriver,
    setViewDriver
  ] =
    useState(null);
  /* =======================================================
     ASSIGNMENT MODAL
  ======================================================= */
  const [
    showAssignmentModal,
    setShowAssignmentModal
  ] =
    useState(false);
  const [
    editingAssignment,
    setEditingAssignment
  ] =
    useState(null);
  const [
    assignmentDriver,
    setAssignmentDriver
  ] =
    useState(null);
  const [
    assignmentForm,
    setAssignmentForm
  ] =
    useState(
      initialAssignmentForm()
    );
  /* =======================================================
     STATE
  ======================================================= */
  const [
    pageLoading,
    setPageLoading
  ] =
    useState(false);
  const [
    saving,
    setSaving
  ] =
    useState(false);
  const [
    uploadingDocumentIndex,
    setUploadingDocumentIndex
  ] =
    useState(null);
  const storage =
    getStorage();
  /* =======================================================
     ROLE / COLLEGE SCOPE HELPERS
  ======================================================= */
  const resolveOwnCollege =
    async profile => {
      const collegeKey =
        profile?.collegeId ||
        profile?.college?.id ||
        profile?.college?.value ||
        profile?.collegeCode ||
        (
          typeof profile?.college ===
          "string"
            ? profile.college
            : ""
        ) ||
        profile?.collegeName ||
        "";
      if (
        !collegeKey
      ) {
        return null;
      }
      try {
        const direct =
          await getDoc(
            doc(
              db,
              "colleges",
              String(
                collegeKey
              )
            )
          );
        if (
          direct.exists()
        ) {
          return {
            id:
              direct.id,
            ...direct.data()
          };
        }
      } catch (error) {
        console.warn(
          "Direct college lookup failed:",
          error
        );
      }
      const lookupFields = [
        "collegeId",
        "collegeCode",
        "code",
        "name",
        "collegeName"
      ];
      for (
        const field of
        lookupFields
      ) {
        try {
          const snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "colleges"
                ),
                where(
                  field,
                  "==",
                  collegeKey
                )
              )
            );
          if (
            !snapshot.empty
          ) {
            return {
              id:
                snapshot.docs[0].id,
              ...snapshot.docs[0].data()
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
  const canAccessCollege =
    collegeId => {
      if (
        isSuperAdmin
      ) {
        return true;
      }
      return Boolean(
        currentUserCollegeId &&
        String(
          collegeId || ""
        ) ===
          String(
            currentUserCollegeId
          )
      );
    };
  const canAccessDriver =
    driver => {
      return Boolean(
        driver &&
        canView &&
        canAccessCollege(
          driver.collegeId
        )
      );
    };
  const canAccessVehicle =
    vehicle => {
      return Boolean(
        vehicle &&
        canView &&
        canAccessCollege(
          vehicle.collegeId
        )
      );
    };
  const canAccessAssignment =
    assignment => {
      return Boolean(
        assignment &&
        canView &&
        canAccessCollege(
          assignment.collegeId
        )
      );
    };
  /* =======================================================
     LOGGED IN USER
  ======================================================= */
  useEffect(() => {
    const unsubscribe =
      onAuthStateChanged(
        auth,
        async firebaseUser => {
          setCurrentUserLoading(
            true
          );
          setScopeError(
            ""
          );
          if (
            !firebaseUser
          ) {
            setCurrentERPUser(
              null
            );
            setCurrentUserLoading(
              false
            );
            return;
          }
          try {
            let userData =
              null;
            /* ===============================================
               UID LOOKUP
            =============================================== */
            const directSnapshot =
              await getDoc(
                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )
              );
            if (
              directSnapshot.exists()
            ) {
              userData = {
                id:
                  directSnapshot.id,
                ...directSnapshot.data()
              };
            }
            /* ===============================================
               EMAIL FALLBACK
            =============================================== */
            if (
              !userData &&
              firebaseUser.email
            ) {
              const q =
                query(
                  collection(
                    db,
                    "users"
                  ),
                  where(
                    "email",
                    "==",
                    firebaseUser.email
                  )
                );
              const snapshot =
                await getDocs(
                  q
                );
              if (
                !snapshot.empty
              ) {
                userData = {
                  id:
                    snapshot.docs[0].id,
                  ...snapshot.docs[0].data()
                };
              }
            }
            setCurrentERPUser(
              userData
            );
          } catch (error) {
            console.error(
              "ERP User Error:",
              error
            );
            setCurrentERPUser(
              null
            );
            setScopeError(
              "Unable to identify the logged-in ERP user."
            );
          } finally {
            setCurrentUserLoading(
              false
            );
          }
        }
      );
    return () => {
      unsubscribe();
    };
  }, []);
  /* =======================================================
     COLLEGE LOCK / ACTIVE ROLE SCOPE
  ======================================================= */
  useEffect(() => {
    let cancelled =
      false;
    const prepareScope =
      async () => {
        if (
          permissionLoading ||
          currentUserLoading
        ) {
          return;
        }
        setScopeLoading(
          true
        );
        setScopeError(
          ""
        );
        setDrivers(
          []
        );
        setDriverAssignments(
          []
        );
        setVehicles(
          []
        );
        setColleges(
          []
        );
        setViewDriver(
          null
        );
        setShowDriverModal(
          false
        );
        setEditingDriver(
          null
        );
        setShowAssignmentModal(
          false
        );
        setEditingAssignment(
          null
        );
        setAssignmentDriver(
          null
        );
        setAssignmentForm(
          initialAssignmentForm()
        );
        if (
          !canView
        ) {
          if (
            !cancelled
          ) {
            setScopedCollegeId(
              ""
            );
            setScopeLoading(
              false
            );
          }
          return;
        }
        if (
          isSuperAdmin
        ) {
          if (
            !cancelled
          ) {
            setScopedCollegeId(
              ""
            );
            setFilters({
              collegeId:
                "",
              status:
                "",
              vehicleId:
                "",
              search:
                ""
            });
            setDriverForm(
              initialDriverForm()
            );
            setScopeLoading(
              false
            );
          }
          return;
        }
        const ownCollege =
          await resolveOwnCollege(
            currentERPUser
          );
        if (
          cancelled
        ) {
          return;
        }
        if (
          !ownCollege
        ) {
          setScopedCollegeId(
            ""
          );
          setFilters({
            collegeId:
              "",
            status:
              "",
            vehicleId:
              "",
            search:
              ""
          });
          setDriverForm(
            initialDriverForm()
          );
          setScopeError(
            currentUserCollegeKey
              ? "The college assigned to your ERP user account could not be resolved."
              : "No college is assigned to your ERP user account."
          );
          setScopeLoading(
            false
          );
          return;
        }
        setScopedCollegeId(
          ownCollege.id
        );
        setColleges([
          ownCollege
        ]);
        setFilters({
          collegeId:
            ownCollege.id,
          status:
            "",
          vehicleId:
            "",
          search:
            ""
        });
        setDriverForm(
          initialDriverForm(
            ownCollege.id
          )
        );
        setScopeLoading(
          false
        );
      };
    prepareScope();
    return () => {
      cancelled =
        true;
    };
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    isSuperAdmin,
    activeRole,
    currentERPUser?.id,
    currentUserCollegeKey
  ]);
  /* =======================================================
     CLOSE ACTION UI IF PERMISSION DISAPPEARS
  ======================================================= */
  useEffect(() => {
    if (
      showDriverModal &&
      editingDriver &&
      !canEdit
    ) {
      setShowDriverModal(
        false
      );
      setEditingDriver(
        null
      );
    }
    if (
      showDriverModal &&
      !editingDriver &&
      !canAdd
    ) {
      setShowDriverModal(
        false
      );
    }
    if (
      showAssignmentModal &&
      editingAssignment &&
      !canEdit
    ) {
      setShowAssignmentModal(
        false
      );
      setEditingAssignment(
        null
      );
      setAssignmentDriver(
        null
      );
    }
    if (
      showAssignmentModal &&
      !editingAssignment &&
      !canAdd
    ) {
      setShowAssignmentModal(
        false
      );
      setAssignmentDriver(
        null
      );
    }
  }, [
    canAdd,
    canEdit,
    showDriverModal,
    editingDriver,
    showAssignmentModal,
    editingAssignment
  ]);
  /* =======================================================
     INITIAL DATA
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading ||
      scopeLoading ||
      !canView
    ) {
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      return;
    }
    loadInitialData();
  }, [
    permissionLoading,
    currentUserLoading,
    scopeLoading,
    canView,
    isSuperAdmin,
    currentUserCollegeId,
    activeRole
  ]);
  /* =======================================================
     LOAD INITIAL
  ======================================================= */
  const loadInitialData =
    async () => {
      try {
        setPageLoading(
          true
        );
        await Promise.all([
          fetchColleges(),
          fetchVehicles()
        ]);
      } finally {
        setPageLoading(
          false
        );
      }
    };
  /* =======================================================
     COLLEGES
  ======================================================= */
  const fetchColleges =
    async () => {
      try {
        if (
          isSuperAdmin
        ) {
          const snapshot =
            await getDocs(
              collection(
                db,
                "colleges"
              )
            );
          const data =
            snapshot.docs.map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            );
          data.sort(
            (
              a,
              b
            ) =>
              String(
                a.name || ""
              ).localeCompare(
                String(
                  b.name || ""
                )
              )
          );
          setColleges(
            data
          );
          return;
        }
        if (
          !currentUserCollegeId
        ) {
          setColleges(
            []
          );
          return;
        }
        const direct =
          await getDoc(
            doc(
              db,
              "colleges",
              currentUserCollegeId
            )
          );
        if (
          direct.exists()
        ) {
          setColleges([
            {
              id:
                direct.id,
              ...direct.data()
            }
          ]);
          return;
        }
        const all =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );
        const matching =
          all.docs
            .map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            )
            .find(
              item =>
                item.id ===
                  currentUserCollegeId ||
                item.collegeId ===
                  currentUserCollegeId ||
                item.code ===
                  currentUserCollegeId
            );
        setColleges(
          matching
            ? [matching]
            : []
        );
      } catch (error) {
        console.error(
          "College Error:",
          error
        );
        setColleges(
          []
        );
      }
    };
  /* =======================================================
     VEHICLES
  ======================================================= */
  const fetchVehicles =
    async () => {
      try {
        let snapshot;
        if (
          isSuperAdmin
        ) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_vehicles"
              )
            );
        } else {
          const q =
            query(
              collection(
                db,
                "transport_vehicles"
              ),
              where(
                "collegeId",
                "==",
                currentUserCollegeId
              )
            );
          snapshot =
            await getDocs(
              q
            );
        }
        const data =
          snapshot.docs
            .map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            )
            .filter(
              canAccessVehicle
            );
        data.sort(
          (
            a,
            b
          ) =>
            String(
              a.vehicleNumber ||
              ""
            ).localeCompare(
              String(
                b.vehicleNumber ||
                ""
              ),
              undefined,
              {
                numeric:
                  true
              }
            )
        );
        setVehicles(
          data
        );
      } catch (error) {
        console.error(
          "Vehicle Error:",
          error
        );
        setVehicles(
          []
        );
      }
    };
  /* =======================================================
     REAL-TIME DRIVERS
  ======================================================= */
  useEffect(() => {
    if (
      !canView ||
      currentUserLoading ||
      scopeLoading
    ) {
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setDrivers(
        []
      );
      return;
    }
    const source =
      isSuperAdmin
        ? collection(
            db,
            "transport_drivers"
          )
        : query(
            collection(
              db,
              "transport_drivers"
            ),
            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )
          );
    const unsubscribe =
      onSnapshot(
        source,
        snapshot => {
          const data =
            snapshot.docs
              .map(
                item => ({
                  id:
                    item.id,
                  ...item.data()
                })
              )
              .filter(
                canAccessDriver
              )
              .sort(
                (
                  a,
                  b
                ) =>
                  String(
                    a.name ||
                    ""
                  ).localeCompare(
                    String(
                      b.name ||
                      ""
                    )
                  )
              );
          setDrivers(
            data
          );
        },
        error => {
          console.error(
            "Driver Listener Error:",
            error
          );
        }
      );
    return () => {
      unsubscribe();
    };
  }, [
    canView,
    currentUserLoading,
    scopeLoading,
    isSuperAdmin,
    currentUserCollegeId
  ]);
  /* =======================================================
     REAL-TIME DRIVER ASSIGNMENTS
  ======================================================= */
  useEffect(() => {
    if (
      !canView ||
      scopeLoading
    ) {
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setDriverAssignments(
        []
      );
      return;
    }
    const source =
      isSuperAdmin
        ? collection(
            db,
            "transport_driver_assignments"
          )
        : query(
            collection(
              db,
              "transport_driver_assignments"
            ),
            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )
          );
    const unsubscribe =
      onSnapshot(
        source,
        snapshot => {
          const data =
            snapshot.docs
              .map(
                item => ({
                  id:
                    item.id,
                  ...item.data()
                })
              )
              .filter(
                canAccessAssignment
              );
          setDriverAssignments(
            data
          );
        },
        error => {
          console.error(
            "Driver Assignment Error:",
            error
          );
        }
      );
    return () => {
      unsubscribe();
    };
  }, [
    canView,
    scopeLoading,
    isSuperAdmin,
    currentUserCollegeId
  ]);
  /* =======================================================
     COLLEGE MAP
  ======================================================= */
  const collegeMap =
    useMemo(
      () =>
        Object.fromEntries(
          colleges.map(
            item => [
              item.id,
              item.name
            ]
          )
        ),
      [
        colleges
      ]
    );
  /* =======================================================
     VEHICLE MAP
  ======================================================= */
  const vehicleMap =
    useMemo(
      () =>
        Object.fromEntries(
          vehicles.map(
            item => [
              item.id,
              item
            ]
          )
        ),
      [
        vehicles
      ]
    );
  /* =======================================================
     CURRENT DRIVER ASSIGNMENT
  ======================================================= */
  const getCurrentAssignment =
    (
      driverId,
      compareDate =
        todayText()
    ) => {
      const assignments =
        driverAssignments
          .filter(
            item => {
              if (
                item.driverId !==
                driverId
              ) {
                return false;
              }
              if (
                normalizeText(
                  item.status
                ) ===
                  "cancelled" ||
                normalizeText(
                  item.status
                ) ===
                  "inactive"
              ) {
                return false;
              }
              if (
                item.fromDate &&
                item.fromDate >
                  compareDate
              ) {
                return false;
              }
              if (
                item.toDate &&
                item.toDate <
                  compareDate
              ) {
                return false;
              }
              return true;
            }
          )
          .sort(
            (
              a,
              b
            ) =>
              String(
                b.fromDate || ""
              ).localeCompare(
                String(
                  a.fromDate || ""
                )
              )
          );
      return (
        assignments[0] ||
        null
      );
    };
  /* =======================================================
     DRIVER ASSIGNMENT HISTORY
  ======================================================= */
  const getDriverAssignments =
    driverId => {
      return driverAssignments
        .filter(
          item =>
            item.driverId ===
            driverId
        )
        .sort(
          (
            a,
            b
          ) =>
            String(
              b.fromDate || ""
            ).localeCompare(
              String(
                a.fromDate || ""
              )
            )
        );
    };
  /* =======================================================
     DOCUMENT SUMMARY
  ======================================================= */
  const getDocumentSummary =
    driver => {
      const documents =
        Array.isArray(
          driver.documents
        )
          ? driver.documents
          : [];
      let expired =
        0;
      let expiring =
        0;
      let valid =
        0;
      documents.forEach(
        item => {
          if (
            !item.expiryDate
          ) {
            valid +=
              1;
            return;
          }
          const remaining =
            daysUntil(
              item.expiryDate
            );
          if (
            remaining <
            0
          ) {
            expired +=
              1;
          } else if (
            remaining <=
            30
          ) {
            expiring +=
              1;
          } else {
            valid +=
              1;
          }
        }
      );
      return {
        total:
          documents.length,
        expired,
        expiring,
        valid
      };
    };
  /* =======================================================
     LICENSE STATUS
  ======================================================= */
  const getLicenseStatus =
    driver => {
      if (
        !driver.licenseExpiryDate
      ) {
        return {
          type:
            "unknown",
          text:
            "No Expiry Date"
        };
      }
      const remaining =
        daysUntil(
          driver.licenseExpiryDate
        );
      if (
        remaining <
        0
      ) {
        return {
          type:
            "expired",
          text:
            "Expired"
        };
      }
      if (
        remaining <=
        30
      ) {
        return {
          type:
            "warning",
          text:
            `${remaining} Day(s) Left`
        };
      }
      return {
        type:
          "valid",
        text:
          "Valid"
      };
    };
  /* =======================================================
     FILTERED DRIVERS
  ======================================================= */
  const filteredDrivers =
    useMemo(() => {
      const search =
        normalizeText(
          filters.search
        );
      return drivers.filter(
        driver => {
          const collegeMatch =
            !filters.collegeId ||
            driver.collegeId ===
              filters.collegeId;
          const statusMatch =
            !filters.status ||
            driver.status ===
              filters.status;
          const assignment =
            getCurrentAssignment(
              driver.id
            );
          const vehicleMatch =
            !filters.vehicleId ||
            assignment?.vehicleId ===
              filters.vehicleId;
          const vehicle =
            vehicleMap[
              assignment?.vehicleId
            ];
          const searchable =
            [
              driver.driverCode,
              driver.name,
              driver.mobile,
              driver.alternateMobile,
              driver.email,
              driver.licenseNumber,
              driver.aadhaarNumber,
              vehicle?.vehicleNumber,
              vehicle?.registrationNumber
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase();
          const searchMatch =
            !search ||
            searchable.includes(
              search
            );
          return (
            collegeMatch &&
            statusMatch &&
            vehicleMatch &&
            searchMatch
          );
        }
      );
    }, [
      drivers,
      filters,
      driverAssignments,
      vehicleMap
    ]);
  /* =======================================================
     DASHBOARD
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let active =
        0;
      let onLeave =
        0;
      let assigned =
        0;
      let available =
        0;
      let licenseAlerts =
        0;
      let documentAlerts =
        0;
      filteredDrivers.forEach(
        driver => {
          if (
            driver.status ===
            "active"
          ) {
            active +=
              1;
          }
          if (
            driver.status ===
            "on_leave"
          ) {
            onLeave +=
              1;
          }
          if (
            getCurrentAssignment(
              driver.id
            )
          ) {
            assigned +=
              1;
          } else if (
            driver.status ===
            "active"
          ) {
            available +=
              1;
          }
          const license =
            getLicenseStatus(
              driver
            );
          if (
            license.type ===
              "expired" ||
            license.type ===
              "warning"
          ) {
            licenseAlerts +=
              1;
          }
          const docs =
            getDocumentSummary(
              driver
            );
          documentAlerts +=
            docs.expired +
            docs.expiring;
        }
      );
      return {
        total:
          filteredDrivers.length,
        active,
        onLeave,
        assigned,
        available,
        licenseAlerts,
        documentAlerts
      };
    }, [
      filteredDrivers,
      driverAssignments
    ]);
  /* =======================================================
     ADD DRIVER
  ======================================================= */
  const openAddDriver = () => {
    if (
      !canAdd
    ) {
      alert(
        "You do not have Add permission."
      );
      return;
    }
    setEditingDriver(
      null
    );
    setDriverForm(
      initialDriverForm(
        isSuperAdmin
          ? filters.collegeId ||
            ""
          : currentUserCollegeId
      )
    );
    setShowDriverModal(
      true
    );
  };
  /* =======================================================
     EDIT DRIVER
  ======================================================= */
  const openEditDriver =
    driver => {
      if (
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessDriver(
          driver
        )
      ) {
        alert(
          "You cannot edit a driver outside your permitted college scope."
        );
        return;
      }
      setEditingDriver(
        driver
      );
      setDriverForm({
        collegeId:
          driver.collegeId ||
          "",
        driverCode:
          driver.driverCode ||
          "",
        name:
          driver.name ||
          "",
        mobile:
          driver.mobile ||
          "",
        alternateMobile:
          driver.alternateMobile ||
          "",
        emergencyContact:
          driver.emergencyContact ||
          "",
        emergencyContactName:
          driver.emergencyContactName ||
          "",
        email:
          driver.email ||
          "",
        dateOfBirth:
          driver.dateOfBirth ||
          "",
        bloodGroup:
          driver.bloodGroup ||
          "",
        address:
          driver.address ||
          "",
        city:
          driver.city ||
          "",
        state:
          driver.state ||
          "",
        pincode:
          driver.pincode ||
          "",
        aadhaarNumber:
          driver.aadhaarNumber ||
          "",
        joiningDate:
          driver.joiningDate ||
          "",
        experienceYears:
          driver.experienceYears ||
          "",
        previousEmployer:
          driver.previousEmployer ||
          "",
        licenseNumber:
          driver.licenseNumber ||
          "",
        licenseType:
          driver.licenseType ||
          "Transport",
        licenseIssueDate:
          driver.licenseIssueDate ||
          "",
        licenseExpiryDate:
          driver.licenseExpiryDate ||
          "",
        status:
          driver.status ||
          "active",
        remarks:
          driver.remarks ||
          "",
        documents:
          Array.isArray(
            driver.documents
          )
            ? driver.documents.map(
                item => ({
                  ...item,
                  file:
                    null
                })
              )
            : []
      });
      setShowDriverModal(
        true
      );
    };
  /* =======================================================
     DRIVER FORM CHANGE
  ======================================================= */
  const handleDriverChange =
    e => {
      const {
        name,
        value
      } =
        e.target;
      setDriverForm(
        previous => ({
          ...previous,
          [name]:
            value
        })
      );
    };
  /* =======================================================
     ADD DOCUMENT
  ======================================================= */
  const canModifyDriverForm =
    () => {
      if (
        editingDriver
      ) {
        return Boolean(
          canEdit &&
          canAccessDriver(
            editingDriver
          )
        );
      }
      return Boolean(
        canAdd &&
        canAccessCollege(
          driverForm.collegeId
        )
      );
    };
  const addDocument = () => {
    if (
      !canModifyDriverForm()
    ) {
      alert(
        editingDriver
          ? "Edit permission is required to modify driver documents."
          : "Add permission is required to add driver documents."
      );
      return;
    }
    setDriverForm(
      previous => ({
        ...previous,
        documents: [
          ...previous.documents,
          emptyDocument()
        ]
      })
    );
  };
  /* =======================================================
     UPDATE DOCUMENT
  ======================================================= */
  const updateDocument =
    (
      index,
      field,
      value
    ) => {
      if (
        !canModifyDriverForm()
      ) {
        return;
      }
      setDriverForm(
        previous => {
          const documents =
            [
              ...previous.documents
            ];
          documents[
            index
          ] = {
            ...documents[
              index
            ],
            [field]:
              value
          };
          return {
            ...previous,
            documents
          };
        }
      );
    };
  /* =======================================================
     FILE CHANGE
  ======================================================= */
  const handleDocumentFile =
    (
      index,
      file
    ) => {
      if (
        !canModifyDriverForm()
      ) {
        return;
      }
      setDriverForm(
        previous => {
          const documents =
            [
              ...previous.documents
            ];
          documents[
            index
          ] = {
            ...documents[
              index
            ],
            file:
              file ||
              null,
            fileName:
              file
                ? file.name
                : documents[
                    index
                  ].fileName
          };
          return {
            ...previous,
            documents
          };
        }
      );
    };
  /* =======================================================
     REMOVE DOCUMENT
  ======================================================= */
  const removeDocument =
    async index => {
      if (
        !canModifyDriverForm()
      ) {
        alert(
          editingDriver
            ? "Edit permission is required to remove driver documents."
            : "Add permission is required to change driver documents."
        );
        return;
      }
      const item =
        driverForm.documents[
          index
        ];
      const confirmed =
        window.confirm(
          "Remove this document?"
        );
      if (
        !confirmed
      ) {
        return;
      }
      if (
        item?.storagePath
      ) {
        try {
          await deleteObject(
            storageRef(
              storage,
              item.storagePath
            )
          );
        } catch (error) {
          console.warn(
            "File remove warning:",
            error
          );
        }
      }
      setDriverForm(
        previous => ({
          ...previous,
          documents:
            previous.documents.filter(
              (
                _,
                itemIndex
              ) =>
                itemIndex !==
                index
            )
        })
      );
    };
  /* =======================================================
     UPLOAD DOCUMENTS
  ======================================================= */
  const uploadDocuments =
    async (
      driverId,
      documents
    ) => {
      const finalDocuments =
        [];
      for (
        let index =
          0;
        index <
        documents.length;
        index +=
          1
      ) {
        const item =
          documents[
            index
          ];
        let finalItem = {
          ...item
        };
        delete finalItem.file;
        if (
          item.file
        ) {
          setUploadingDocumentIndex(
            index
          );
          const safeName =
            cleanFileName(
              item.file.name
            );
          const path =
            `transport/drivers/${driverId}/documents/${Date.now()}_${index}_${safeName}`;
          const reference =
            storageRef(
              storage,
              path
            );
          await uploadBytes(
            reference,
            item.file
          );
          const fileURL =
            await getDownloadURL(
              reference
            );
          if (
            item.storagePath &&
            item.storagePath !==
              path
          ) {
            try {
              await deleteObject(
                storageRef(
                  storage,
                  item.storagePath
                )
              );
            } catch (error) {
              console.warn(
                "Old file delete warning:",
                error
              );
            }
          }
          finalItem = {
            ...finalItem,
            fileName:
              item.file.name,
            fileURL,
            storagePath:
              path
          };
        }
        finalDocuments.push(
          finalItem
        );
      }
      setUploadingDocumentIndex(
        null
      );
      return finalDocuments;
    };
  /* =======================================================
     VALIDATE DRIVER
  ======================================================= */
  const validateDriver = () => {
    if (
      !driverForm.collegeId
    ) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (
      !driverForm.name.trim()
    ) {
      alert(
        "Please enter Driver Name."
      );
      return false;
    }
    if (
      !driverForm.mobile.trim()
    ) {
      alert(
        "Please enter Driver Mobile Number."
      );
      return false;
    }
    if (
      !driverForm.licenseNumber.trim()
    ) {
      alert(
        "Please enter Driving License Number."
      );
      return false;
    }
    if (
      !driverForm.licenseExpiryDate
    ) {
      alert(
        "Please enter Driving License Expiry Date."
      );
      return false;
    }
    const duplicateLicense =
      drivers.some(
        driver =>
          driver.id !==
            editingDriver?.id &&
          normalizeText(
            driver.licenseNumber
          ) ===
            normalizeText(
              driverForm.licenseNumber
            )
      );
    if (
      duplicateLicense
    ) {
      alert(
        "This Driving License Number is already registered."
      );
      return false;
    }
    if (
      driverForm.aadhaarNumber
    ) {
      const duplicateAadhaar =
        drivers.some(
          driver =>
            driver.id !==
              editingDriver?.id &&
            driver.aadhaarNumber &&
            normalizeText(
              driver.aadhaarNumber
            ) ===
              normalizeText(
                driverForm.aadhaarNumber
              )
        );
      if (
        duplicateAadhaar
      ) {
        alert(
          "This Aadhaar Number is already registered with another driver."
        );
        return false;
      }
    }
    if (
      !isSuperAdmin &&
      driverForm.collegeId !==
        currentUserCollegeId
    ) {
      alert(
        "You cannot add a driver outside your assigned college."
      );
      return false;
    }
    return true;
  };
  /* =======================================================
     SAVE DRIVER
  ======================================================= */
  const saveDriver =
    async e => {
      e.preventDefault();
      if (
        editingDriver
          ? !canEdit
          : !canAdd
      ) {
        alert(
          "You do not have permission for this operation."
        );
        return;
      }
      if (
        editingDriver &&
        !canAccessDriver(
          editingDriver
        )
      ) {
        alert(
          "You cannot update a driver outside your permitted college scope."
        );
        return;
      }
      if (
        !canAccessCollege(
          driverForm.collegeId
        )
      ) {
        alert(
          "You cannot save a driver outside your permitted college scope."
        );
        return;
      }
      if (
        !validateDriver()
      ) {
        return;
      }
      try {
        setSaving(
          true
        );
        const baseData = {
          collegeId:
            driverForm.collegeId,
          driverCode:
            driverForm.driverCode.trim(),
          name:
            driverForm.name.trim(),
          mobile:
            driverForm.mobile.trim(),
          alternateMobile:
            driverForm.alternateMobile.trim(),
          emergencyContact:
            driverForm.emergencyContact.trim(),
          emergencyContactName:
            driverForm.emergencyContactName.trim(),
          email:
            driverForm.email.trim(),
          dateOfBirth:
            driverForm.dateOfBirth,
          bloodGroup:
            driverForm.bloodGroup,
          address:
            driverForm.address.trim(),
          city:
            driverForm.city.trim(),
          state:
            driverForm.state.trim(),
          pincode:
            driverForm.pincode.trim(),
          aadhaarNumber:
            driverForm.aadhaarNumber.trim(),
          joiningDate:
            driverForm.joiningDate,
          experienceYears:
            Number(
              driverForm.experienceYears ||
              0
            ),
          previousEmployer:
            driverForm.previousEmployer.trim(),
          licenseNumber:
            driverForm.licenseNumber.trim(),
          licenseType:
            driverForm.licenseType,
          licenseIssueDate:
            driverForm.licenseIssueDate,
          licenseExpiryDate:
            driverForm.licenseExpiryDate,
          status:
            driverForm.status,
          remarks:
            driverForm.remarks.trim(),
          updatedAt:
            serverTimestamp(),
          updatedAtText:
            new Date()
              .toISOString()
        };
        let driverId;
        /* ================= EDIT ================= */
        if (
          editingDriver
        ) {
          driverId =
            editingDriver.id;
          await setDoc(
            doc(
              db,
              "transport_drivers",
              driverId
            ),
            baseData,
            {
              merge:
                true
            }
          );
        } else {
          /* ================= ADD ================= */
          const newDriver =
            await addDoc(
              collection(
                db,
                "transport_drivers"
              ),
              {
                ...baseData,
                documents:
                  [],
                createdBy:
                  currentERPUser?.id ||
                  auth.currentUser?.uid ||
                  "",
                createdAt:
                  serverTimestamp(),
                createdAtText:
                  new Date()
                    .toISOString()
              }
            );
          driverId =
            newDriver.id;
        }
        /* ================= DOCUMENTS ================= */
        const uploadedDocuments =
          await uploadDocuments(
            driverId,
            driverForm.documents
          );
        await setDoc(
          doc(
            db,
            "transport_drivers",
            driverId
          ),
          {
            documents:
              uploadedDocuments,
            updatedAt:
              serverTimestamp(),
            updatedAtText:
              new Date()
                .toISOString()
          },
          {
            merge:
              true
          }
        );
        alert(
          editingDriver
            ? "Driver updated successfully."
            : "Driver registered successfully."
        );
        setShowDriverModal(
          false
        );
        setEditingDriver(
          null
        );
      } catch (error) {
        console.error(
          "Driver Save Error:",
          error
        );
        alert(
          error.message
        );
      } finally {
        setSaving(
          false
        );
        setUploadingDocumentIndex(
          null
        );
      }
    };
  /* =======================================================
     OPEN BUS ASSIGNMENT
  ======================================================= */
  const openAssignment =
    driver => {
      if (
        !canAdd
      ) {
        alert(
          "You do not have Add permission to create a new vehicle assignment."
        );
        return;
      }
      if (
        !canAccessDriver(
          driver
        )
      ) {
        alert(
          "You cannot assign a vehicle to a driver outside your permitted college scope."
        );
        return;
      }
      const license =
        getLicenseStatus(
          driver
        );
      if (
        license.type ===
        "expired"
      ) {
        alert(
          "Driver's license has expired. Renew the license before assigning a vehicle."
        );
        return;
      }
      if (
        driver.status !==
        "active"
      ) {
        alert(
          `Driver status is "${driver.status}". Only active drivers can receive a new vehicle assignment.`
        );
        return;
      }
      setAssignmentDriver(
        driver
      );
      setEditingAssignment(
        null
      );
      setAssignmentForm({
        ...initialAssignmentForm(),
        driverId:
          driver.id
      });
      setShowAssignmentModal(
        true
      );
    };
  /* =======================================================
     EDIT ASSIGNMENT
  ======================================================= */
  const openEditAssignment =
    (
      driver,
      assignment
    ) => {
      if (
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessDriver(
          driver
        ) ||
        !canAccessAssignment(
          assignment
        )
      ) {
        alert(
          "You cannot edit this vehicle assignment."
        );
        return;
      }
      setAssignmentDriver(
        driver
      );
      setEditingAssignment(
        assignment
      );
      setAssignmentForm({
        driverId:
          driver.id,
        vehicleId:
          assignment.vehicleId ||
          "",
        shift:
          assignment.shift ||
          "all_day",
        fromDate:
          assignment.fromDate ||
          todayText(),
        toDate:
          assignment.toDate ||
          "",
        assignmentType:
          assignment.assignmentType ||
          "regular",
        remarks:
          assignment.remarks ||
          "",
        status:
          assignment.status ||
          "active"
      });
      setShowAssignmentModal(
        true
      );
    };
  /* =======================================================
     ASSIGNMENT FORM CHANGE
  ======================================================= */
  const handleAssignmentChange =
    e => {
      const {
        name,
        value
      } =
        e.target;
      setAssignmentForm(
        previous => ({
          ...previous,
          [name]:
            value
        })
      );
    };
  /* =======================================================
     VEHICLES AVAILABLE FOR DRIVER
  ======================================================= */
  const availableVehiclesForAssignment =
    useMemo(() => {
      if (
        !assignmentDriver
      ) {
        return [];
      }
      return vehicles
        .filter(
          vehicle => {
            if (
              vehicle.collegeId !==
              assignmentDriver.collegeId
            ) {
              return false;
            }
            if (
              vehicle.status ===
                "out_of_service" ||
              vehicle.status ===
                "inactive"
            ) {
              return false;
            }
            return true;
          }
        )
        .sort(
          (
            a,
            b
          ) =>
            String(
              a.vehicleNumber ||
              ""
            ).localeCompare(
              String(
                b.vehicleNumber ||
                ""
              ),
              undefined,
              {
                numeric:
                  true
              }
            )
        );
    }, [
      vehicles,
      assignmentDriver
    ]);
  /* =======================================================
     VALIDATE DRIVER ASSIGNMENT
  ======================================================= */
  const validateAssignment = () => {
    if (
      !assignmentDriver
    ) {
      alert(
        "Driver not selected."
      );
      return false;
    }
    if (
      !canAccessDriver(
        assignmentDriver
      )
    ) {
      alert(
        "The selected driver is outside your permitted college scope."
      );
      return false;
    }
    if (
      !assignmentForm.vehicleId
    ) {
      alert(
        "Please select Bus / Vehicle."
      );
      return false;
    }
    if (
      !assignmentForm.fromDate
    ) {
      alert(
        "Please select From Date."
      );
      return false;
    }
    if (
      assignmentForm.toDate &&
      assignmentForm.toDate <
        assignmentForm.fromDate
    ) {
      alert(
        "To Date cannot be before From Date."
      );
      return false;
    }
    const vehicle =
      vehicleMap[
        assignmentForm.vehicleId
      ];
    if (
      !vehicle
    ) {
      alert(
        "Selected vehicle could not be found."
      );
      return false;
    }
    if (
      !canAccessVehicle(
        vehicle
      ) ||
      vehicle.collegeId !==
        assignmentDriver.collegeId
    ) {
      alert(
        "Selected vehicle is outside the permitted college scope."
      );
      return false;
    }
    if (
      vehicle.status ===
      "out_of_service"
    ) {
      alert(
        "Selected vehicle is Out of Service."
      );
      return false;
    }
    /* =====================================================
       DRIVER OVERLAP
    ===================================================== */
    const driverConflict =
      driverAssignments.find(
        item => {
          if (
            item.id ===
            editingAssignment?.id
          ) {
            return false;
          }
          if (
            item.driverId !==
            assignmentDriver.id
          ) {
            return false;
          }
          if (
            normalizeText(
              item.status
            ) !==
            "active"
          ) {
            return false;
          }
          return (
            dateRangesOverlap(
              item.fromDate,
              item.toDate,
              assignmentForm.fromDate,
              assignmentForm.toDate
            ) &&
            shiftOverlaps(
              item.shift,
              assignmentForm.shift
            )
          );
        }
      );
    if (
      driverConflict
    ) {
      const conflictVehicle =
        vehicleMap[
          driverConflict.vehicleId
        ];
      alert(
        `This driver already has another overlapping assignment.\n\nVehicle: ${conflictVehicle?.vehicleNumber || "-"}\nShift: ${driverConflict.shift || "-"}\nFrom: ${driverConflict.fromDate || "-"}\nTo: ${driverConflict.toDate || "Open Ended"}`
      );
      return false;
    }
    /* =====================================================
       VEHICLE DRIVER CONFLICT
    ===================================================== */
    const vehicleConflict =
      driverAssignments.find(
        item => {
          if (
            item.id ===
            editingAssignment?.id
          ) {
            return false;
          }
          if (
            item.vehicleId !==
            assignmentForm.vehicleId
          ) {
            return false;
          }
          if (
            normalizeText(
              item.status
            ) !==
            "active"
          ) {
            return false;
          }
          return (
            dateRangesOverlap(
              item.fromDate,
              item.toDate,
              assignmentForm.fromDate,
              assignmentForm.toDate
            ) &&
            shiftOverlaps(
              item.shift,
              assignmentForm.shift
            )
          );
        }
      );
    if (
      vehicleConflict
    ) {
      const existingDriver =
        drivers.find(
          item =>
            item.id ===
            vehicleConflict.driverId
        );
      alert(
        `This vehicle already has a driver assigned for the selected date/shift.\n\nDriver: ${existingDriver?.name || "-"}\nShift: ${vehicleConflict.shift || "-"}`
      );
      return false;
    }
    return true;
  };
  /* =======================================================
     SAVE DRIVER ASSIGNMENT
  ======================================================= */
  const saveAssignment =
    async e => {
      e.preventDefault();
      if (
        editingAssignment
          ? !canEdit
          : !canAdd
      ) {
        alert(
          editingAssignment
            ? "You do not have Edit permission."
            : "You do not have Add permission."
        );
        return;
      }
      if (
        editingAssignment &&
        !canAccessAssignment(
          editingAssignment
        )
      ) {
        alert(
          "You cannot update this vehicle assignment."
        );
        return;
      }
      if (
        !validateAssignment()
      ) {
        return;
      }
      try {
        setSaving(
          true
        );
        const vehicle =
          vehicleMap[
            assignmentForm.vehicleId
          ];
        const data = {
          collegeId:
            assignmentDriver.collegeId,
          driverId:
            assignmentDriver.id,
          driverName:
            assignmentDriver.name,
          driverCode:
            assignmentDriver.driverCode ||
            "",
          vehicleId:
            vehicle.id,
          vehicleNumber:
            vehicle.vehicleNumber ||
            "",
          registrationNumber:
            vehicle.registrationNumber ||
            "",
          shift:
            assignmentForm.shift,
          fromDate:
            assignmentForm.fromDate,
          toDate:
            assignmentForm.toDate,
          assignmentType:
            assignmentForm.assignmentType,
          status:
            assignmentForm.status,
          remarks:
            assignmentForm.remarks.trim(),
          updatedAt:
            serverTimestamp(),
          updatedAtText:
            new Date()
              .toISOString()
        };
        if (
          editingAssignment
        ) {
          await setDoc(
            doc(
              db,
              "transport_driver_assignments",
              editingAssignment.id
            ),
            data,
            {
              merge:
                true
            }
          );
        } else {
          await addDoc(
            collection(
              db,
              "transport_driver_assignments"
            ),
            {
              ...data,
              createdAt:
                serverTimestamp(),
              createdAtText:
                new Date()
                  .toISOString(),
              createdBy:
                currentERPUser?.id ||
                auth.currentUser?.uid ||
                ""
            }
          );
        }
        alert(
          editingAssignment
            ? "Driver assignment updated successfully."
            : "Bus assigned to driver successfully."
        );
        setShowAssignmentModal(
          false
        );
        setAssignmentDriver(
          null
        );
        setEditingAssignment(
          null
        );
      } catch (error) {
        console.error(
          "Driver Assignment Error:",
          error
        );
        alert(
          error.message
        );
      } finally {
        setSaving(
          false
        );
      }
    };
  /* =======================================================
     END DRIVER ASSIGNMENT
  ======================================================= */
  const endAssignment =
    async assignment => {
      if (
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessAssignment(
          assignment
        )
      ) {
        alert(
          "You cannot end this vehicle assignment."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `End assignment for ${assignment.driverName || "this driver"}?`
        );
      if (
        !confirmed
      ) {
        return;
      }
      try {
        await setDoc(
          doc(
            db,
            "transport_driver_assignments",
            assignment.id
          ),
          {
            toDate:
              todayText(),
            status:
              "completed",
            completedAt:
              serverTimestamp(),
            updatedAt:
              serverTimestamp(),
            updatedAtText:
              new Date()
                .toISOString()
          },
          {
            merge:
              true
          }
        );
        alert(
          "Driver assignment ended successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE ASSIGNMENT
  ======================================================= */
  const deleteAssignment =
    async assignment => {
      if (
        !canDelete
      ) {
        alert(
          "You do not have Delete permission."
        );
        return;
      }
      if (
        !canAccessAssignment(
          assignment
        )
      ) {
        alert(
          "You cannot delete this vehicle assignment."
        );
        return;
      }
      const confirmed =
        window.confirm(
          "Delete this driver assignment?"
        );
      if (
        !confirmed
      ) {
        return;
      }
      try {
        await deleteDoc(
          doc(
            db,
            "transport_driver_assignments",
            assignment.id
          )
        );
        alert(
          "Assignment deleted."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE DRIVER
  ======================================================= */
  const deleteDriver =
    async driver => {
      if (
        !canDelete
      ) {
        alert(
          "You do not have Delete permission."
        );
        return;
      }
      if (
        !canAccessDriver(
          driver
        )
      ) {
        alert(
          "You cannot delete a driver outside your permitted college scope."
        );
        return;
      }
      const activeAssignment =
        getCurrentAssignment(
          driver.id
        );
      if (
        activeAssignment
      ) {
        alert(
          "This driver currently has an active vehicle assignment. End the assignment before deleting the driver."
        );
        return;
      }
      const assignmentHistory =
        getDriverAssignments(
          driver.id
        );
      if (
        assignmentHistory.length >
        0
      ) {
        alert(
          "This driver already has assignment history. For audit safety, change the driver status to Inactive instead of deleting the record."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete driver "${driver.name}"?`
        );
      if (
        !confirmed
      ) {
        return;
      }
      try {
        const documents =
          Array.isArray(
            driver.documents
          )
            ? driver.documents
            : [];
        for (
          const item of
          documents
        ) {
          if (
            item.storagePath
          ) {
            try {
              await deleteObject(
                storageRef(
                  storage,
                  item.storagePath
                )
              );
            } catch (error) {
              console.warn(
                "Document delete warning:",
                error
              );
            }
          }
        }
        await deleteDoc(
          doc(
            db,
            "transport_drivers",
            driver.id
          )
        );
        setViewDriver(
          null
        );
        alert(
          "Driver deleted successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     EXPORT
  ======================================================= */
  const exportExcel = () => {
    if (
      !canExport
    ) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    const exportableDrivers =
      filteredDrivers.filter(
        canAccessDriver
      );
    if (
      exportableDrivers.length ===
      0
    ) {
      alert(
        "No drivers available to export."
      );
      return;
    }
    const rows =
      exportableDrivers.map(
        (
          driver,
          index
        ) => {
          const assignment =
            getCurrentAssignment(
              driver.id
            );
          const vehicle =
            vehicleMap[
              assignment?.vehicleId
            ];
          const license =
            getLicenseStatus(
              driver
            );
          const docs =
            getDocumentSummary(
              driver
            );
          return {
            "S.No.":
              index + 1,
            "Driver Code":
              driver.driverCode ||
              "",
            "Driver Name":
              driver.name ||
              "",
            "Mobile":
              driver.mobile ||
              "",
            "Alternate Mobile":
              driver.alternateMobile ||
              "",
            "College":
              collegeMap[
                driver.collegeId
              ] ||
              "",
            "License Number":
              driver.licenseNumber ||
              "",
            "License Type":
              driver.licenseType ||
              "",
            "License Expiry":
              driver.licenseExpiryDate ||
              "",
            "License Status":
              license.text,
            "Current Vehicle":
              vehicle?.vehicleNumber ||
              "",
            "Vehicle Registration":
              vehicle?.registrationNumber ||
              "",
            "Shift":
              assignment?.shift ||
              "",
            "Assignment From":
              assignment?.fromDate ||
              "",
            "Assignment To":
              assignment?.toDate ||
              "",
            "Experience":
              driver.experienceYears ||
              0,
            "Joining Date":
              driver.joiningDate ||
              "",
            "Documents":
              docs.total,
            "Document Alerts":
              docs.expired +
              docs.expiring,
            "Driver Status":
              driver.status ||
              ""
          };
        }
      );
    const worksheet =
      XLSX.utils.json_to_sheet(
        rows
      );
    worksheet["!cols"] =
      Object.keys(
        rows[0]
      ).map(
        header => ({
          wch:
            Math.max(
              14,
              header.length +
              3
            )
        })
      );
    const workbook =
      XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Drivers"
    );
    XLSX.writeFile(
      workbook,
      `Transport_Drivers_${todayText()}.xlsx`
    );
  };
  /* =======================================================
     DOCUMENT BADGE
  ======================================================= */
  const renderDocumentStatus =
    documentItem => {
      if (
        !documentItem.expiryDate
      ) {
        return (
          <span className="badge bg-secondary">
            No Expiry
          </span>
        );
      }
      const remaining =
        daysUntil(
          documentItem.expiryDate
        );
      if (
        remaining <
        0
      ) {
        return (
          <span className="badge bg-danger">
            Expired
          </span>
        );
      }
      if (
        remaining <=
        30
      ) {
        return (
          <span className="badge bg-warning text-dark">
            {
              remaining
            } Day(s)
          </span>
        );
      }
      return (
        <span className="badge bg-success">
          Valid
        </span>
      );
    };
  /* =======================================================
     DRIVER STATUS
  ======================================================= */
  const renderDriverStatus =
    status => {
      switch (
        status
      ) {
        case "active":
          return (
            <span className="badge bg-success">
              Active
            </span>
          );
        case "on_leave":
          return (
            <span className="badge bg-warning text-dark">
              On Leave
            </span>
          );
        case "suspended":
          return (
            <span className="badge bg-danger">
              Suspended
            </span>
          );
        default:
          return (
            <span className="badge bg-secondary">
              Inactive
            </span>
          );
      }
    };
  /* =======================================================
     LICENSE BADGE
  ======================================================= */
  const renderLicense =
    driver => {
      const license =
        getLicenseStatus(
          driver
        );
      if (
        license.type ===
        "expired"
      ) {
        return (
          <span className="badge bg-danger">
            Expired
          </span>
        );
      }
      if (
        license.type ===
        "warning"
      ) {
        return (
          <span className="badge bg-warning text-dark">
            {
              license.text
            }
          </span>
        );
      }
      if (
        license.type ===
        "valid"
      ) {
        return (
          <span className="badge bg-success">
            Valid
          </span>
        );
      }
      return (
        <span className="badge bg-secondary">
          Unknown
        </span>
      );
    };
  /* =======================================================
     CLEAR FILTERS
  ======================================================= */
  const clearFilters = () => {
    setFilters({
      collegeId:
        isSuperAdmin
          ? ""
          : currentUserCollegeId,
      status:
        "",
      vehicleId:
        "",
      search:
        ""
    });
  };
  /* =======================================================
     LOADING
  ======================================================= */
  if (
    permissionLoading ||
    currentUserLoading ||
    scopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Driver Management
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center p-5">
              <div
                className="spinner-border text-primary"
                role="status"
              />
              <div className="mt-2 text-muted">
                Loading Driver Management...
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
  /* =======================================================
     ACCESS DENIED
  ======================================================= */
  if (
    !canView
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Driver Management
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Driver Management.
              </div>
              <small>
                Active Role:{" "}
                <strong>
                  {activeRole}
                </strong>
              </small>
              <br />
              <small>
                Page:{" "}
                <strong>
                  {pagePath}
                </strong>
              </small>
              {permissionError && (
                <div className="alert alert-warning mt-3">
                  {permissionError}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
  /* =======================================================
     UI
  ======================================================= */
  return (
    <div className="container-fluid">
      {/* ===================================================
          PAGE HEADER
      =================================================== */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Transportation
          </li>
          <li className="breadcrumb-item active">
            Driver Management
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        {/* =================================================
            INFORMATION
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Driver Management:
          </strong>{" "}
          Manage driver information, driving licence,
          documents and vehicle assignment.
          Route and event assignment will remain under{" "}
          <strong>
            Assign Vehicle
          </strong>.
        </div>
        {/* =================================================
            DASHBOARD
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Total Drivers
                </small>
                <h4 className="mb-0">
                  {dashboard.total}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Active
                </small>
                <h4 className="mb-0 text-success">
                  {dashboard.active}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Assigned
                </small>
                <h4 className="mb-0 text-info">
                  {dashboard.assigned}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Available
                </small>
                <h4 className="mb-0">
                  {dashboard.available}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  License Alerts
                </small>
                <h4 className="mb-0 text-danger">
                  {dashboard.licenseAlerts}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Document Alerts
                </small>
                <h4 className="mb-0 text-warning">
                  {dashboard.documentAlerts}
                </h4>
              </div>
            </div>
          </div>
        </div>
        {/* =================================================
            FILTER
        ================================================= */}
        <div className="card mb-3">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center flex-wrap">
              <div className="card-title mb-0">
                <u>
                  Driver Search & Filter
                </u>
              </div>
              <div className="d-flex flex-wrap">
                {canAdd && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={
                      openAddDriver
                    }
                  >
                    + Add Driver
                  </button>
                )}
                {canExport && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm mr-2"
                    onClick={
                      exportExcel
                    }
                  >
                    Export Excel
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={
                    clearFilters
                  }
                >
                  Clear Filters
                </button>
              </div>
            </div>
          </div>
          <div className="card-body">
            <div className="row gutters">
              {/* ================= COLLEGE ================= */}
              <div className="col-xl-3 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    College
                  </label>
                  {isSuperAdmin ? (
                    <select
                      className="form-control"
                      value={
                        filters.collegeId
                      }
                      onChange={
                        e =>
                          setFilters(
                            previous => ({
                              ...previous,
                              collegeId:
                                e.target.value
                            })
                          )
                      }
                    >
                      <option value="">
                        All Colleges
                      </option>
                      {colleges.map(
                        college => (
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
                  ) : (
                    <input
                      className="form-control"
                      readOnly
                      value={
                        collegeMap[
                          currentUserCollegeId
                        ] ||
                        currentERPUser?.collegeName ||
                        ""
                      }
                    />
                  )}
                </div>
              </div>
              {/* ================= STATUS ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Driver Status
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.status
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            status:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    {driverStatuses.map(
                      item => (
                        <option
                          key={
                            item.value
                          }
                          value={
                            item.value
                          }
                        >
                          {
                            item.label
                          }
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              {/* ================= VEHICLE ================= */}
              <div className="col-xl-3 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Assigned Vehicle
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.vehicleId
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            vehicleId:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All Vehicles
                    </option>
                    {vehicles.map(
                      vehicle => (
                        <option
                          key={
                            vehicle.id
                          }
                          value={
                            vehicle.id
                          }
                        >
                          {
                            vehicle.vehicleNumber
                          }
                          {
                            vehicle.registrationNumber
                              ? ` | ${vehicle.registrationNumber}`
                              : ""
                          }
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              {/* ================= SEARCH ================= */}
              <div className="col-xl-4 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Search
                  </label>
                  <input
                    className="form-control"
                    placeholder="Name, Mobile, Driver Code, License, Bus..."
                    value={
                      filters.search
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            search:
                              e.target.value
                          })
                        )
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* =================================================
            DRIVER LIST
        ================================================= */}
        <div className="card">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center">
              <div className="card-title mb-0">
                <u>
                  Registered Drivers
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredDrivers.length
                }
              </span>
            </div>
          </div>
          <div className="card-body table-responsive">
            {pageLoading ? (
              <div className="text-center py-5">
                <div
                  className="spinner-border text-primary"
                  role="status"
                />
              </div>
            ) : (
              <table
                className="table table-bordered table-hover align-middle mb-0"
                style={{
                  minWidth:
                    "1550px"
                }}
              >
                <thead>
                  <tr>
                    <th>
                      #
                    </th>
                    <th>
                      Driver
                    </th>
                    <th>
                      Mobile
                    </th>
                    <th>
                      License
                    </th>
                    <th>
                      License Expiry
                    </th>
                    <th>
                      Current Bus
                    </th>
                    <th>
                      Shift
                    </th>
                    <th>
                      Assigned From
                    </th>
                    <th>
                      Experience
                    </th>
                    <th>
                      Documents
                    </th>
                    <th>
                      Status
                    </th>
                    <th
                      style={{
                        minWidth:
                          "280px"
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDrivers.map(
                    (
                      driver,
                      index
                    ) => {
                      const assignment =
                        getCurrentAssignment(
                          driver.id
                        );
                      const vehicle =
                        vehicleMap[
                          assignment?.vehicleId
                        ];
                      const docs =
                        getDocumentSummary(
                          driver
                        );
                      return (
                        <tr
                          key={
                            driver.id
                          }
                        >
                          <td>
                            {index + 1}
                          </td>
                          <td>
                            <strong>
                              {
                                driver.name ||
                                "-"
                              }
                            </strong>
                            {driver.driverCode && (
                              <div className="small text-muted">
                                ID:{" "}
                                {
                                  driver.driverCode
                                }
                              </div>
                            )}
                          </td>
                          <td>
                            {
                              driver.mobile ||
                              "-"
                            }
                            {driver.alternateMobile && (
                              <div className="small text-muted">
                                Alt:{" "}
                                {
                                  driver.alternateMobile
                                }
                              </div>
                            )}
                          </td>
                          <td>
                            <strong>
                              {
                                driver.licenseNumber ||
                                "-"
                              }
                            </strong>
                            <div className="small text-muted">
                              {
                                driver.licenseType ||
                                "-"
                              }
                            </div>
                          </td>
                          <td>
                            {
                              formatDate(
                                driver.licenseExpiryDate
                              )
                            }
                            <div className="mt-1">
                              {
                                renderLicense(
                                  driver
                                )
                              }
                            </div>
                          </td>
                          <td>
                            {vehicle ? (
                              <>
                                <strong>
                                  {
                                    vehicle.vehicleNumber
                                  }
                                </strong>
                                <div className="small text-muted">
                                  {
                                    vehicle.registrationNumber ||
                                    ""
                                  }
                                </div>
                              </>
                            ) : (
                              <span className="badge bg-secondary">
                                Not Assigned
                              </span>
                            )}
                          </td>
                          <td>
                            {
                              assignment?.shift ===
                                "all_day"
                                ? "All Day"
                                : assignment?.shift ||
                                  "-"
                            }
                          </td>
                          <td>
                            {
                              assignment
                                ? formatDate(
                                    assignment.fromDate
                                  )
                                : "-"
                            }
                          </td>
                          <td>
                            {
                              driver.experienceYears ||
                              0
                            } Year(s)
                          </td>
                          <td>
                            <strong>
                              {docs.total}
                            </strong>
                            {docs.expired >
                              0 && (
                              <div>
                                <span className="badge bg-danger">
                                  {
                                    docs.expired
                                  } Expired
                                </span>
                              </div>
                            )}
                            {docs.expiring >
                              0 && (
                              <div>
                                <span className="badge bg-warning text-dark">
                                  {
                                    docs.expiring
                                  } Expiring
                                </span>
                              </div>
                            )}
                          </td>
                          <td>
                            {
                              renderDriverStatus(
                                driver.status
                              )
                            }
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-info btn-sm mr-1"
                              onClick={() =>
                                setViewDriver(
                                  driver
                                )
                              }
                            >
                              View
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                className="btn btn-warning btn-sm mr-1"
                                onClick={() =>
                                  openEditDriver(
                                    driver
                                  )
                                }
                              >
                                Edit
                              </button>
                            )}
                            {canAdd && (
                              <button
                                type="button"
                                className="btn btn-success btn-sm mr-1"
                                onClick={() =>
                                  openAssignment(
                                    driver
                                  )
                                }
                              >
                                Assign Bus
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  deleteDriver(
                                    driver
                                  )
                                }
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    }
                  )}
                  {filteredDrivers.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="12"
                        className="text-center text-muted py-5"
                      >
                        No drivers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
      {/* ===================================================
          ADD / EDIT DRIVER MODAL
      =================================================== */}
      {showDriverModal && (
        <div
          className="modal fade show d-block"
          style={{
            background:
              "#00000080",
            position:
              "fixed",
            inset:
              0,
            zIndex:
              1060,
            overflow:
              "hidden",
            padding:
              "10px 0"
          }}
        >
          <div
            className="modal-dialog modal-xl"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "1200px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto"
            }}
          >
            <form
              className="modal-content"
              onSubmit={
                saveDriver
              }
              style={{
                height:
                  "100%",
                display:
                  "flex",
                flexDirection:
                  "column",
                overflow:
                  "hidden"
              }}
            >
              {/* ================= HEADER ================= */}
              <div className="modal-header">
                <h5 className="modal-title">
                  {
                    editingDriver
                      ? `Edit Driver - ${editingDriver.name}`
                      : "Register Driver"
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowDriverModal(
                      false
                    )
                  }
                  style={{
                    fontSize:
                      "28px",
                    lineHeight:
                      "1",
                    opacity:
                      1,
                    color:
                      "#fff",
                    textShadow:
                      "none"
                  }}
                >
                  &times;
                </button>
              </div>
              {/* ================= BODY ================= */}
              <div
                className="modal-body"
                style={{
                  overflowY:
                    "auto",
                  flex:
                    "1 1 auto",
                  minHeight:
                    0
                }}
              >
                {/* =========================================
                    PERSONAL DETAILS
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Driver Information
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            College *
                          </label>
                          {isSuperAdmin ? (
                            <select
                              className="form-control"
                              name="collegeId"
                              value={
                                driverForm.collegeId
                              }
                              onChange={
                                handleDriverChange
                              }
                              required
                            >
                              <option value="">
                                Select College
                              </option>
                              {colleges.map(
                                college => (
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
                          ) : (
                            <input
                              className="form-control"
                              readOnly
                              value={
                                collegeMap[
                                  currentUserCollegeId
                                ] ||
                                currentERPUser?.collegeName ||
                                ""
                              }
                            />
                          )}
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Driver ID / Code
                          </label>
                          <input
                            className="form-control"
                            name="driverCode"
                            placeholder="DRV-001"
                            value={
                              driverForm.driverCode
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Driver Name *
                          </label>
                          <input
                            className="form-control"
                            name="name"
                            value={
                              driverForm.name
                            }
                            onChange={
                              handleDriverChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Mobile Number *
                          </label>
                          <input
                            className="form-control"
                            name="mobile"
                            value={
                              driverForm.mobile
                            }
                            onChange={
                              handleDriverChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Alternate Mobile
                          </label>
                          <input
                            className="form-control"
                            name="alternateMobile"
                            value={
                              driverForm.alternateMobile
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Email
                          </label>
                          <input
                            type="email"
                            className="form-control"
                            name="email"
                            value={
                              driverForm.email
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Date of Birth
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="dateOfBirth"
                            value={
                              driverForm.dateOfBirth
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Blood Group
                          </label>
                          <select
                            className="form-control"
                            name="bloodGroup"
                            value={
                              driverForm.bloodGroup
                            }
                            onChange={
                              handleDriverChange
                            }
                          >
                            <option value="">
                              Select
                            </option>
                            <option value="A+">
                              A+
                            </option>
                            <option value="A-">
                              A-
                            </option>
                            <option value="B+">
                              B+
                            </option>
                            <option value="B-">
                              B-
                            </option>
                            <option value="AB+">
                              AB+
                            </option>
                            <option value="AB-">
                              AB-
                            </option>
                            <option value="O+">
                              O+
                            </option>
                            <option value="O-">
                              O-
                            </option>
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Aadhaar Number
                          </label>
                          <input
                            className="form-control"
                            name="aadhaarNumber"
                            value={
                              driverForm.aadhaarNumber
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Status
                          </label>
                          <select
                            className="form-control"
                            name="status"
                            value={
                              driverForm.status
                            }
                            onChange={
                              handleDriverChange
                            }
                          >
                            {driverStatuses.map(
                              item => (
                                <option
                                  key={
                                    item.value
                                  }
                                  value={
                                    item.value
                                  }
                                >
                                  {
                                    item.label
                                  }
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    ADDRESS / EMERGENCY
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Address & Emergency Contact
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Address
                          </label>
                          <textarea
                            className="form-control"
                            rows="2"
                            name="address"
                            value={
                              driverForm.address
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-2">
                        <div className="form-group">
                          <label>
                            City
                          </label>
                          <input
                            className="form-control"
                            name="city"
                            value={
                              driverForm.city
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-2">
                        <div className="form-group">
                          <label>
                            State
                          </label>
                          <input
                            className="form-control"
                            name="state"
                            value={
                              driverForm.state
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-2">
                        <div className="form-group">
                          <label>
                            PIN Code
                          </label>
                          <input
                            className="form-control"
                            name="pincode"
                            value={
                              driverForm.pincode
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Emergency Contact Person
                          </label>
                          <input
                            className="form-control"
                            name="emergencyContactName"
                            value={
                              driverForm.emergencyContactName
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Emergency Contact Number
                          </label>
                          <input
                            className="form-control"
                            name="emergencyContact"
                            value={
                              driverForm.emergencyContact
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    EMPLOYMENT
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Employment & Experience
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Joining Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="joiningDate"
                            value={
                              driverForm.joiningDate
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Experience (Years)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            className="form-control"
                            name="experienceYears"
                            value={
                              driverForm.experienceYears
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Previous Employer
                          </label>
                          <input
                            className="form-control"
                            name="previousEmployer"
                            value={
                              driverForm.previousEmployer
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    DRIVING LICENSE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Driving License
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            License Number *
                          </label>
                          <input
                            className="form-control"
                            name="licenseNumber"
                            value={
                              driverForm.licenseNumber
                            }
                            onChange={
                              handleDriverChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            License Type
                          </label>
                          <select
                            className="form-control"
                            name="licenseType"
                            value={
                              driverForm.licenseType
                            }
                            onChange={
                              handleDriverChange
                            }
                          >
                            {licenseTypes.map(
                              type => (
                                <option
                                  key={
                                    type
                                  }
                                  value={
                                    type
                                  }
                                >
                                  {type}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Issue Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="licenseIssueDate"
                            value={
                              driverForm.licenseIssueDate
                            }
                            onChange={
                              handleDriverChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Expiry Date *
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="licenseExpiryDate"
                            value={
                              driverForm.licenseExpiryDate
                            }
                            onChange={
                              handleDriverChange
                            }
                            required
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    DOCUMENTS
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="d-flex justify-content-between align-items-center">
                      <div className="card-title mb-0">
                        Driver Documents
                      </div>
                      <button
                        type="button"
                        className="btn btn-info btn-sm"
                        onClick={
                          addDocument
                        }
                      >
                        + Add Document
                      </button>
                    </div>
                  </div>
                  <div className="card-body">
                    {driverForm.documents.length ===
                      0 && (
                      <div className="alert alert-light border">
                        No documents added.
                      </div>
                    )}
                    {driverForm.documents.map(
                      (
                        item,
                        index
                      ) => (
                        <div
                          className="card mb-3"
                          key={
                            item.id ||
                            index
                          }
                        >
                          <div className="card-body">
                            <div className="row gutters">
                              <div className="col-md-3">
                                <div className="form-group">
                                  <label>
                                    Document Type
                                  </label>
                                  <select
                                    className="form-control"
                                    value={
                                      item.documentType
                                    }
                                    onChange={
                                      e =>
                                        updateDocument(
                                          index,
                                          "documentType",
                                          e.target.value
                                        )
                                    }
                                  >
                                    <option value="">
                                      Select
                                    </option>
                                    {driverDocumentTypes.map(
                                      type => (
                                        <option
                                          key={
                                            type
                                          }
                                          value={
                                            type
                                          }
                                        >
                                          {type}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>
                              </div>
                              <div className="col-md-3">
                                <div className="form-group">
                                  <label>
                                    Document Number
                                  </label>
                                  <input
                                    className="form-control"
                                    value={
                                      item.documentNumber
                                    }
                                    onChange={
                                      e =>
                                        updateDocument(
                                          index,
                                          "documentNumber",
                                          e.target.value
                                        )
                                    }
                                  />
                                </div>
                              </div>
                              <div className="col-md-2">
                                <div className="form-group">
                                  <label>
                                    Issue Date
                                  </label>
                                  <input
                                    type="date"
                                    className="form-control"
                                    value={
                                      item.issueDate
                                    }
                                    onChange={
                                      e =>
                                        updateDocument(
                                          index,
                                          "issueDate",
                                          e.target.value
                                        )
                                    }
                                  />
                                </div>
                              </div>
                              <div className="col-md-2">
                                <div className="form-group">
                                  <label>
                                    Expiry Date
                                  </label>
                                  <input
                                    type="date"
                                    className="form-control"
                                    value={
                                      item.expiryDate
                                    }
                                    onChange={
                                      e =>
                                        updateDocument(
                                          index,
                                          "expiryDate",
                                          e.target.value
                                        )
                                    }
                                  />
                                </div>
                              </div>
                              <div className="col-md-2">
                                <div className="form-group">
                                  <label>
                                    Remove
                                  </label>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-block"
                                    onClick={() =>
                                      removeDocument(
                                        index
                                      )
                                    }
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                              <div className="col-md-6">
                                <div className="form-group">
                                  <label>
                                    Attach File
                                  </label>
                                  <input
                                    type="file"
                                    className="form-control"
                                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                                    onChange={
                                      e =>
                                        handleDocumentFile(
                                          index,
                                          e.target.files?.[0] ||
                                            null
                                        )
                                    }
                                  />
                                  {item.fileName && (
                                    <small className="text-muted">
                                      {
                                        item.fileName
                                      }
                                    </small>
                                  )}
                                </div>
                              </div>
                              <div className="col-md-6">
                                <div className="form-group">
                                  <label>
                                    Remarks
                                  </label>
                                  <input
                                    className="form-control"
                                    value={
                                      item.remarks
                                    }
                                    onChange={
                                      e =>
                                        updateDocument(
                                          index,
                                          "remarks",
                                          e.target.value
                                        )
                                    }
                                  />
                                </div>
                              </div>
                              {item.fileURL && (
                                <div className="col-12">
                                  {canDownload ? (
                                    <a
                                      href={
                                        item.fileURL
                                      }
                                      target="_blank"
                                      rel="noreferrer"
                                      className="btn btn-outline-info btn-sm"
                                    >
                                      View Existing Document
                                    </a>
                                  ) : (
                                    <small className="text-muted">
                                      Download permission required to open this document.
                                    </small>
                                  )}
                                </div>
                              )}
                              {uploadingDocumentIndex ===
                                index && (
                                <div className="col-12 mt-2">
                                  <div className="alert alert-info mb-0">
                                    Uploading document...
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
                {/* =========================================
                    REMARK
                ========================================= */}
                <div className="card">
                  <div className="card-body">
                    <div className="form-group mb-0">
                      <label>
                        Remarks
                      </label>
                      <textarea
                        rows="3"
                        className="form-control"
                        name="remarks"
                        value={
                          driverForm.remarks
                        }
                        onChange={
                          handleDriverChange
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
              {/* ================= FOOTER ================= */}
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={
                    saving
                  }
                  onClick={() =>
                    setShowDriverModal(
                      false
                    )
                  }
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-success"
                  disabled={
                    saving
                  }
                >
                  {
                    saving
                      ? "Saving..."
                      : editingDriver
                        ? "Update Driver"
                        : "Register Driver"
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          ASSIGN BUS MODAL
      =================================================== */}
      {showAssignmentModal &&
        assignmentDriver && (
        <div
          className="modal fade show d-block"
          style={{
            background:
              "#00000080",
            position:
              "fixed",
            inset:
              0,
            zIndex:
              1070,
            overflow:
              "hidden",
            padding:
              "10px 0"
          }}
        >
          <div
            className="modal-dialog modal-lg"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "800px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto"
            }}
          >
            <form
              className="modal-content"
              onSubmit={
                saveAssignment
              }
              style={{
                height:
                  "100%",
                display:
                  "flex",
                flexDirection:
                  "column",
                overflow:
                  "hidden"
              }}
            >
              <div className="modal-header">
                <h5 className="modal-title">
                  {
                    editingAssignment
                      ? "Edit Vehicle Assignment"
                      : "Assign Vehicle"
                  }
                  {" - "}
                  {
                    assignmentDriver.name
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowAssignmentModal(
                      false
                    )
                  }
                  style={{
                    fontSize:
                      "28px",
                    lineHeight:
                      "1",
                    opacity:
                      1,
                    color:
                      "#fff",
                    textShadow:
                      "none"
                  }}
                >
                  &times;
                </button>
              </div>
              <div
                className="modal-body"
                style={{
                  flex:
                    "1 1 auto",
                  minHeight:
                    0,
                  overflowY:
                    "auto",
                  overflowX:
                    "auto",
                  WebkitOverflowScrolling:
                    "touch"
                }}
              >
                <div className="alert alert-info">
                  <strong>
                    Driver:
                  </strong>{" "}
                  {
                    assignmentDriver.name
                  }
                  {" | "}
                  <strong>
                    License:
                  </strong>{" "}
                  {
                    assignmentDriver.licenseNumber
                  }
                  {" | "}
                  {
                    renderLicense(
                      assignmentDriver
                    )
                  }
                </div>
                <div className="row gutters">
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Bus / Vehicle *
                      </label>
                      <select
                        className="form-control"
                        name="vehicleId"
                        value={
                          assignmentForm.vehicleId
                        }
                        onChange={
                          handleAssignmentChange
                        }
                        required
                      >
                        <option value="">
                          Select Vehicle
                        </option>
                        {availableVehiclesForAssignment.map(
                          vehicle => (
                            <option
                              key={
                                vehicle.id
                              }
                              value={
                                vehicle.id
                              }
                            >
                              {
                                vehicle.vehicleNumber
                              }
                              {
                                vehicle.registrationNumber
                                  ? ` | ${vehicle.registrationNumber}`
                                  : ""
                              }
                              {
                                vehicle.status ===
                                  "under_maintenance"
                                  ? " | Under Maintenance"
                                  : ""
                              }
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Shift
                      </label>
                      <select
                        className="form-control"
                        name="shift"
                        value={
                          assignmentForm.shift
                        }
                        onChange={
                          handleAssignmentChange
                        }
                      >
                        <option value="all_day">
                          All Day
                        </option>
                        <option value="morning">
                          Morning
                        </option>
                        <option value="evening">
                          Evening
                        </option>
                        <option value="night">
                          Night
                        </option>
                      </select>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Assignment Type
                      </label>
                      <select
                        className="form-control"
                        name="assignmentType"
                        value={
                          assignmentForm.assignmentType
                        }
                        onChange={
                          handleAssignmentChange
                        }
                      >
                        <option value="regular">
                          Regular
                        </option>
                        <option value="temporary">
                          Temporary
                        </option>
                        <option value="event">
                          Event
                        </option>
                        <option value="replacement">
                          Replacement
                        </option>
                        <option value="special">
                          Special Duty
                        </option>
                      </select>
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        From Date *
                      </label>
                      <input
                        type="date"
                        className="form-control"
                        name="fromDate"
                        value={
                          assignmentForm.fromDate
                        }
                        onChange={
                          handleAssignmentChange
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        To Date
                      </label>
                      <input
                        type="date"
                        className="form-control"
                        name="toDate"
                        value={
                          assignmentForm.toDate
                        }
                        onChange={
                          handleAssignmentChange
                        }
                      />
                      <small className="text-muted">
                        Leave blank for open-ended assignment.
                      </small>
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Status
                      </label>
                      <select
                        className="form-control"
                        name="status"
                        value={
                          assignmentForm.status
                        }
                        onChange={
                          handleAssignmentChange
                        }
                      >
                        <option value="active">
                          Active
                        </option>
                        <option value="inactive">
                          Inactive
                        </option>
                      </select>
                    </div>
                  </div>
                  <div className="col-md-12">
                    <div className="form-group">
                      <label>
                        Remarks
                      </label>
                      <textarea
                        className="form-control"
                        rows="3"
                        name="remarks"
                        value={
                          assignmentForm.remarks
                        }
                        onChange={
                          handleAssignmentChange
                        }
                      />
                    </div>
                  </div>
                </div>
                {assignmentForm.vehicleId &&
                  vehicleMap[
                    assignmentForm.vehicleId
                  ]?.status ===
                    "under_maintenance" && (
                  <div className="alert alert-warning">
                    <strong>
                      Warning:
                    </strong>{" "}
                    Selected vehicle is currently marked as
                    Under Maintenance.
                    Normally a driver should be assigned to
                    the temporary/replacement bus instead.
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowAssignmentModal(
                      false
                    )
                  }
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-success"
                  disabled={
                    saving
                  }
                >
                  {
                    saving
                      ? "Saving..."
                      : editingAssignment
                        ? "Update Assignment"
                        : "Assign Vehicle"
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          VIEW DRIVER
      =================================================== */}
      {viewDriver && (
        <div
          className="modal fade show d-block"
          style={{
            background:
              "#00000080",
            position:
              "fixed",
            inset:
              0,
            zIndex:
              1050,
            overflow:
              "hidden",
            padding:
              "10px 0"
          }}
        >
          <div
            className="modal-dialog modal-xl"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "1150px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto"
            }}
          >
            <div
              className="modal-content"
              style={{
                height:
                  "100%",
                display:
                  "flex",
                flexDirection:
                  "column",
                overflow:
                  "hidden"
              }}
            >
              <div className="modal-header">
                <h5 className="modal-title">
                  Driver Details -{" "}
                  {
                    viewDriver.name
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewDriver(
                      null
                    )
                  }
                  style={{
                    fontSize:
                      "28px",
                    lineHeight:
                      "1",
                    opacity:
                      1,
                    color:
                      "#fff",
                    textShadow:
                      "none"
                  }}
                >
                  &times;
                </button>
              </div>
              <div
                className="modal-body"
                style={{
                  overflowY:
                    "auto",
                  flex:
                    "1 1 auto",
                  minHeight:
                    0
                }}
              >
                {(() => {
                  const currentAssignment =
                    getCurrentAssignment(
                      viewDriver.id
                    );
                  const currentVehicle =
                    vehicleMap[
                      currentAssignment?.vehicleId
                    ];
                  const history =
                    getDriverAssignments(
                      viewDriver.id
                    );
                  return (
                    <>
                      {/* ================= SUMMARY ================= */}
                      <div className="row gutters">
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Driver Status
                              </small>
                              <div className="mt-2">
                                {
                                  renderDriverStatus(
                                    viewDriver.status
                                  )
                                }
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Driving License
                              </small>
                              <div className="mt-2">
                                {
                                  renderLicense(
                                    viewDriver
                                  )
                                }
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Current Vehicle
                              </small>
                              <h6 className="mt-1">
                                {
                                  currentVehicle?.vehicleNumber ||
                                  "Not Assigned"
                                }
                              </h6>
                            </div>
                          </div>
                        </div>
                      </div>
                      {/* ================= DRIVER DETAILS ================= */}
                      <div className="card mb-3">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Driver Information
                          </div>
                        </div>
                        <div className="card-body">
                          <div className="row">
                            <div className="col-md-4 mb-3">
                              <strong>
                                Driver Code
                              </strong>
                              <br />
                              {
                                viewDriver.driverCode ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Mobile
                              </strong>
                              <br />
                              {
                                viewDriver.mobile ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Alternate Mobile
                              </strong>
                              <br />
                              {
                                viewDriver.alternateMobile ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                License Number
                              </strong>
                              <br />
                              {
                                viewDriver.licenseNumber ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                License Type
                              </strong>
                              <br />
                              {
                                viewDriver.licenseType ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                License Expiry
                              </strong>
                              <br />
                              {
                                formatDate(
                                  viewDriver.licenseExpiryDate
                                )
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Joining Date
                              </strong>
                              <br />
                              {
                                formatDate(
                                  viewDriver.joiningDate
                                )
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Experience
                              </strong>
                              <br />
                              {
                                viewDriver.experienceYears ||
                                0
                              } Year(s)
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Blood Group
                              </strong>
                              <br />
                              {
                                viewDriver.bloodGroup ||
                                "-"
                              }
                            </div>
                            <div className="col-md-12">
                              <strong>
                                Address
                              </strong>
                              <br />
                              {
                                [
                                  viewDriver.address,
                                  viewDriver.city,
                                  viewDriver.state,
                                  viewDriver.pincode
                                ]
                                  .filter(Boolean)
                                  .join(", ") ||
                                "-"
                              }
                            </div>
                          </div>
                        </div>
                      </div>
                      {/* ================= DOCUMENTS ================= */}
                      <div className="card mb-3">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Driver Documents
                          </div>
                        </div>
                        <div className="card-body table-responsive">
                          <table className="table table-bordered">
                            <thead>
                              <tr>
                                <th>
                                  Document
                                </th>
                                <th>
                                  Number
                                </th>
                                <th>
                                  Issue
                                </th>
                                <th>
                                  Expiry
                                </th>
                                <th>
                                  Status
                                </th>
                                <th>
                                  File
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(
                                viewDriver.documents ||
                                []
                              ).map(
                                (
                                  item,
                                  index
                                ) => (
                                  <tr
                                    key={
                                      item.id ||
                                      index
                                    }
                                  >
                                    <td>
                                      {
                                        item.documentType ||
                                        "-"
                                      }
                                    </td>
                                    <td>
                                      {
                                        item.documentNumber ||
                                        "-"
                                      }
                                    </td>
                                    <td>
                                      {
                                        formatDate(
                                          item.issueDate
                                        )
                                      }
                                    </td>
                                    <td>
                                      {
                                        formatDate(
                                          item.expiryDate
                                        )
                                      }
                                    </td>
                                    <td>
                                      {
                                        renderDocumentStatus(
                                          item
                                        )
                                      }
                                    </td>
                                    <td>
                                      {item.fileURL ? (
                                        canDownload ? (
                                          <a
                                            href={
                                              item.fileURL
                                            }
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-info btn-sm"
                                          >
                                            View
                                          </a>
                                        ) : (
                                          <span className="text-muted small">
                                            No Download Permission
                                          </span>
                                        )
                                      ) : (
                                        "-"
                                      )}
                                    </td>
                                  </tr>
                                )
                              )}
                              {(
                                viewDriver.documents ||
                                []
                              ).length ===
                                0 && (
                                <tr>
                                  <td
                                    colSpan="6"
                                    className="text-center text-muted"
                                  >
                                    No documents attached.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      {/* ================= ASSIGNMENT HISTORY ================= */}
                      <div className="card">
                        <div className="card-header">
                          <div className="d-flex justify-content-between align-items-center">
                            <div className="card-title mb-0">
                              Vehicle Assignment History
                            </div>
                            {canAdd && (
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() =>
                                  openAssignment(
                                    viewDriver
                                  )
                                }
                              >
                                + Assign Vehicle
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="card-body table-responsive">
                          <table className="table table-bordered">
                            <thead>
                              <tr>
                                <th>
                                  Vehicle
                                </th>
                                <th>
                                  Type
                                </th>
                                <th>
                                  Shift
                                </th>
                                <th>
                                  From
                                </th>
                                <th>
                                  To
                                </th>
                                <th>
                                  Status
                                </th>
                                <th>
                                  Action
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {history.map(
                                assignment => {
                                  const vehicle =
                                    vehicleMap[
                                      assignment.vehicleId
                                    ];
                                  return (
                                    <tr
                                      key={
                                        assignment.id
                                      }
                                    >
                                      <td>
                                        <strong>
                                          {
                                            vehicle?.vehicleNumber ||
                                            assignment.vehicleNumber ||
                                            "-"
                                          }
                                        </strong>
                                        <div className="small text-muted">
                                          {
                                            vehicle?.registrationNumber ||
                                            assignment.registrationNumber ||
                                            ""
                                          }
                                        </div>
                                      </td>
                                      <td>
                                        {
                                          assignment.assignmentType ||
                                          "-"
                                        }
                                      </td>
                                      <td>
                                        {
                                          assignment.shift ===
                                            "all_day"
                                            ? "All Day"
                                            : assignment.shift ||
                                              "-"
                                        }
                                      </td>
                                      <td>
                                        {
                                          formatDate(
                                            assignment.fromDate
                                          )
                                        }
                                      </td>
                                      <td>
                                        {
                                          assignment.toDate
                                            ? formatDate(
                                                assignment.toDate
                                              )
                                            : "Open Ended"
                                        }
                                      </td>
                                      <td>
                                        {assignment.status ===
                                        "active" ? (
                                          <span className="badge bg-success">
                                            Active
                                          </span>
                                        ) : assignment.status ===
                                          "completed" ? (
                                          <span className="badge bg-info">
                                            Completed
                                          </span>
                                        ) : (
                                          <span className="badge bg-secondary">
                                            {
                                              assignment.status ||
                                              "-"
                                            }
                                          </span>
                                        )}
                                      </td>
                                      <td>
                                        {canEdit && (
                                          <button
                                            type="button"
                                            className="btn btn-warning btn-sm mr-1"
                                            onClick={() => {
                                              setViewDriver(
                                                null
                                              );
                                              openEditAssignment(
                                                viewDriver,
                                                assignment
                                              );
                                            }}
                                          >
                                            Edit
                                          </button>
                                        )}
                                        {canEdit &&
                                          assignment.status ===
                                            "active" && (
                                          <button
                                            type="button"
                                            className="btn btn-secondary btn-sm mr-1"
                                            onClick={() =>
                                              endAssignment(
                                                assignment
                                              )
                                            }
                                          >
                                            End
                                          </button>
                                        )}
                                        {canDelete && (
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={() =>
                                              deleteAssignment(
                                                assignment
                                              )
                                            }
                                          >
                                            Delete
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                }
                              )}
                              {history.length ===
                                0 && (
                                <tr>
                                  <td
                                    colSpan="7"
                                    className="text-center text-muted"
                                  >
                                    No vehicle assignment history.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
              <div className="modal-footer">
                {canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const driver =
                        viewDriver;
                      setViewDriver(
                        null
                      );
                      openEditDriver(
                        driver
                      );
                    }}
                  >
                    Edit Driver
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setViewDriver(
                      null
                    )
                  }
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <style>{`
        @media (max-width: 767px) {
          .modal-footer {
            flex-wrap: wrap;
            gap: 8px;
            padding-bottom: max(12px, env(safe-area-inset-bottom));
          }
          .modal-footer .btn {
            flex: 1 1 auto;
          }
          .table-responsive {
            -webkit-overflow-scrolling: touch;
          }
        }
      `}</style>
    </div>
  );
};
export default DriverManagement;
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
import {
  onAuthStateChanged
} from "firebase/auth";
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
const money = value => {
  return Number(
    value || 0
  ).toLocaleString(
    "en-IN"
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
const cleanFileName = value => {
  return String(
    value || "bill"
  ).replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );
};
const isDateActive = (
  fromDate,
  toDate,
  compareDate = todayText()
) => {
  if (
    fromDate &&
    fromDate >
      compareDate
  ) {
    return false;
  }
  if (
    toDate &&
    toDate <
      compareDate
  ) {
    return false;
  }
  return true;
};
/* =========================================================
   OPTIONS
========================================================= */
const faultAreas = [
  "Engine",
  "Brake",
  "Tyre",
  "Battery",
  "Electrical",
  "AC",
  "Body",
  "Suspension",
  "Clutch",
  "Gearbox",
  "Steering",
  "Lights",
  "Fuel System",
  "Cooling System",
  "Transmission",
  "Glass / Mirror",
  "Seat / Interior",
  "Door",
  "GPS",
  "Other"
];
const faultTypes = [
  "Breakdown",
  "Noise",
  "Leakage",
  "Not Working",
  "Damaged",
  "Worn Out",
  "Overheating",
  "Low Performance",
  "Accident Damage",
  "Routine Replacement",
  "Warning Light",
  "Electrical Fault",
  "Other"
];
const serviceTypes = [
  "Repair",
  "Regular Service",
  "Preventive Maintenance",
  "Oil Change",
  "Tyre Replacement",
  "Battery Replacement",
  "Brake Service",
  "Engine Repair",
  "Electrical Repair",
  "AC Service",
  "Accident Repair",
  "Emergency Repair",
  "Other"
];
const maintenanceStatuses = [
  {
    value: "reported",
    label: "Reported"
  },
  {
    value: "approved",
    label: "Approved"
  },
  {
    value: "sent_for_repair",
    label: "Sent for Repair"
  },
  {
    value: "under_maintenance",
    label: "Under Maintenance"
  },
  {
    value: "completed",
    label: "Repair Completed"
  },
  {
    value: "cleared",
    label: "Cleared / Back to Service"
  },
  {
    value: "cancelled",
    label: "Cancelled"
  }
];
const priorityOptions = [
  "Low",
  "Normal",
  "High",
  "Critical"
];
/* =========================================================
   INITIAL FORM
========================================================= */
const initialForm = (
  collegeId = ""
) => ({
  collegeId,
  vehicleId:
    "",
  vehicleNumber:
    "",
  registrationNumber:
    "",
  previousVehicleStatus:
    "",
  routeId:
    "",
  routeName:
    "",
  routeAssignmentId:
    "",
  faultArea:
    "",
  faultType:
    "",
  faultDescription:
    "",
  priority:
    "Normal",
  reportedDate:
    todayText(),
  reportedBy:
    "",
  odometer:
    "",
  serviceRequired:
    "yes",
  serviceType:
    "Repair",
  serviceCenter:
    "",
  mechanicName:
    "",
  mechanicMobile:
    "",
  estimatedCost:
    "",
  actualCost:
    "",
  expectedCompletionDate:
    "",
  completionDate:
    "",
  nextServiceDate:
    "",
  replacementVehicleId:
    "",
  replacementBusNumber:
    "",
  alternateVehicleId:
    "",
  alternateBusNumber:
    "",
  replacementFrom:
    todayText(),
  replacementTo:
    "",
  temporaryAssignmentId:
    "",
  billNumber:
    "",
  billDate:
    "",
  billFileName:
    "",
  billURL:
    "",
  billStoragePath:
    "",
  billFile:
    null,
  status:
    "reported",
  remarks:
    ""
});
/* =========================================================
   COMPONENT
========================================================= */
export const Maintanance = () => {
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
    canDownload,
    canApprove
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
  const isStudentRole =
    activeRoleKey ===
    "student";
  const canManageMaintenance =
    !isStudentRole;
  /* =======================================================
     LOGGED USER
  ======================================================= */
  const [
    currentERPUser,
    setCurrentERPUser
  ] = useState(null);
  const [
    currentUserLoading,
    setCurrentUserLoading
  ] = useState(true);
  const [
    scopeError,
    setScopeError
  ] = useState("");
  const [
    scopedCollegeId,
    setScopedCollegeId
  ] = useState("");
  const [
    collegeScopeLoading,
    setCollegeScopeLoading
  ] = useState(false);
  const currentUserCollegeId =
    scopedCollegeId;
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
  /* =======================================================
     ROLE / COLLEGE HELPERS
  ======================================================= */
  const resolveOwnCollege =
    async profile => {
      const key =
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
      if (!key) {
        return null;
      }
      try {
        const direct =
          await getDoc(
            doc(
              db,
              "colleges",
              String(key)
            )
          );
        if (direct.exists()) {
          return {
            id:
              direct.id,
            ...direct.data()
          };
        }
      } catch (error) {
        console.warn(
          "Direct college resolution warning:",
          error
        );
      }
      for (
        const field of [
          "collegeId",
          "collegeCode",
          "code",
          "name",
          "collegeName"
        ]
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
                  key
                )
              )
            );
          if (!snapshot.empty) {
            return {
              id:
                snapshot.docs[0].id,
              ...snapshot.docs[0].data()
            };
          }
        } catch (error) {
          console.warn(
            `College lookup warning for ${field}:`,
            error
          );
        }
      }
      return null;
    };
  const canAccessCollege =
    collegeId => {
      if (isSuperAdmin) {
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
  const canAccessVehicle =
    vehicle => {
      if (!vehicle) {
        return false;
      }
      return (
        isSuperAdmin ||
        (
          vehicle.collegeId &&
          canAccessCollege(
            vehicle.collegeId
          )
        )
      );
    };
  const canAccessMaintenance =
    record => {
      if (!record) {
        return false;
      }
      if (isStudentRole) {
        return false;
      }
      return (
        isSuperAdmin ||
        (
          record.collegeId &&
          canAccessCollege(
            record.collegeId
          )
        )
      );
    };
  /* =======================================================
     MASTER DATA
  ======================================================= */
  const [
    colleges,
    setColleges
  ] = useState([]);
  const [
    vehicles,
    setVehicles
  ] = useState([]);
  const [
    vehicleAssignments,
    setVehicleAssignments
  ] = useState([]);
  /* =======================================================
     MAINTENANCE DATA
  ======================================================= */
  const [
    maintenanceRecords,
    setMaintenanceRecords
  ] = useState([]);
  /* =======================================================
     FILTERS
  ======================================================= */
  const [
    filters,
    setFilters
  ] = useState({
    collegeId:
      "",
    vehicleId:
      "",
    status:
      "",
    faultArea:
      "",
    priority:
      "",
    search:
      ""
  });
  /* =======================================================
     FORM
  ======================================================= */
  const [
    form,
    setForm
  ] = useState(
    initialForm()
  );
  const [
    editingRecord,
    setEditingRecord
  ] = useState(null);
  const [
    showFormModal,
    setShowFormModal
  ] = useState(false);
  const [
    viewRecord,
    setViewRecord
  ] = useState(null);
  /* =======================================================
     STATE
  ======================================================= */
  const [
    pageLoading,
    setPageLoading
  ] = useState(false);
  const [
    saving,
    setSaving
  ] = useState(false);
  const storage =
    getStorage();
  /* =======================================================
     CURRENT USER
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
          if (!firebaseUser) {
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
            const direct =
              await getDoc(
                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )
              );
            if (direct.exists()) {
              userData = {
                id:
                  direct.id,
                ...direct.data()
              };
            }
            if (
              !userData &&
              firebaseUser.email
            ) {
              const userQuery =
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
              const userSnapshot =
                await getDocs(
                  userQuery
                );
              if (!userSnapshot.empty) {
                userData = {
                  id:
                    userSnapshot.docs[0].id,
                  ...userSnapshot.docs[0].data()
                };
              }
            }
            setCurrentERPUser(
              userData
            );
          } catch (error) {
            console.error(
              "Current ERP User Error:",
              error
            );
            setCurrentERPUser(
              null
            );
            setScopeError(
              "Unable to determine logged-in user's college."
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
     COLLEGE SCOPE / ROLE RESET
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }
    let cancelled =
      false;
    const prepareScope =
      async () => {
        setCollegeScopeLoading(
          true
        );
        setShowFormModal(
          false
        );
        setEditingRecord(
          null
        );
        setViewRecord(
          null
        );
        setVehicles(
          []
        );
        setVehicleAssignments(
          []
        );
        setMaintenanceRecords(
          []
        );
        setScopeError(
          ""
        );
        if (!canView) {
          setScopedCollegeId(
            ""
          );
          setCollegeScopeLoading(
            false
          );
          return;
        }
        if (isSuperAdmin) {
          setScopedCollegeId(
            ""
          );
          setFilters(
            previous => ({
              ...previous,
              collegeId:
                "",
              vehicleId:
                ""
            })
          );
          setForm(
            initialForm()
          );
          setCollegeScopeLoading(
            false
          );
          return;
        }
        const ownCollege =
          await resolveOwnCollege(
            currentERPUser
          );
        if (cancelled) {
          return;
        }
        if (!ownCollege) {
          setScopedCollegeId(
            ""
          );
          setColleges(
            []
          );
          setScopeError(
            "No valid college is assigned to your ERP user account."
          );
          setCollegeScopeLoading(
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
        setFilters(
          previous => ({
            ...previous,
            collegeId:
              ownCollege.id,
            vehicleId:
              ""
          })
        );
        setForm(
          initialForm(
            ownCollege.id
          )
        );
        setCollegeScopeLoading(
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
    currentERPUser?.id,
    currentUserCollegeKey,
    activeRole
  ]);
  useEffect(() => {
    if (!showFormModal) {
      return;
    }
    if (
      !canManageMaintenance ||
      (
        editingRecord
          ? !canEdit
          : !canAdd
      )
    ) {
      setShowFormModal(
        false
      );
      setEditingRecord(
        null
      );
    }
  }, [
    showFormModal,
    editingRecord,
    canAdd,
    canEdit,
    canManageMaintenance,
    activeRole
  ]);
  /* =======================================================
     INITIAL LOAD
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading ||
      collegeScopeLoading ||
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
    loadPageData();
  }, [
    permissionLoading,
    currentUserLoading,
    collegeScopeLoading,
    canView,
    isSuperAdmin,
    currentUserCollegeId,
    activeRole
  ]);
  /* =======================================================
     LOAD PAGE
  ======================================================= */
  const loadPageData =
    async () => {
      try {
        setPageLoading(
          true
        );
        if (isStudentRole) {
          await fetchColleges();
          setVehicles(
            []
          );
          setVehicleAssignments(
            []
          );
          return;
        }
        await Promise.all([
          fetchColleges(),
          fetchVehicles(),
          fetchVehicleAssignments()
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
        if (isSuperAdmin) {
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
        if (!currentUserCollegeId) {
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
        if (direct.exists()) {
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
        if (isSuperAdmin) {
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
     VEHICLE ASSIGNMENTS
  ======================================================= */
  const fetchVehicleAssignments =
    async () => {
      try {
        let snapshot;
        if (isSuperAdmin) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_vehicle_assignments"
              )
            );
        } else {
          if (
            !currentUserCollegeId ||
            isStudentRole
          ) {
            setVehicleAssignments(
              []
            );
            return;
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_vehicle_assignments"
                ),
                where(
                  "collegeId",
                  "==",
                  currentUserCollegeId
                )
              )
            );
        }
        let data =
          snapshot.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          );
        setVehicleAssignments(
          data
        );
      } catch (error) {
        console.error(
          "Vehicle Assignment Error:",
          error
        );
        setVehicleAssignments(
          []
        );
      }
    };
  /* =======================================================
     REAL-TIME MAINTENANCE
  ======================================================= */
  useEffect(() => {
    if (
      !canView ||
      collegeScopeLoading
    ) {
      return;
    }
    if (isStudentRole) {
      setMaintenanceRecords(
        []
      );
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setMaintenanceRecords(
        []
      );
      return;
    }
    const source =
      isSuperAdmin
        ? collection(
            db,
            "transport_maintenance"
          )
        : query(
            collection(
              db,
              "transport_maintenance"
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
          let data =
            snapshot.docs
              .map(
                item => ({
                  id:
                    item.id,
                  ...item.data()
                })
              )
              .filter(
                canAccessMaintenance
              );
          data.sort(
            (
              a,
              b
            ) =>
              String(
                b.reportedDate ||
                ""
              ).localeCompare(
                String(
                  a.reportedDate ||
                  ""
                )
              )
          );
          setMaintenanceRecords(
            data
          );
        },
        error => {
          console.error(
            "Maintenance Listener Error:",
            error
          );
        }
      );
    return () => {
      unsubscribe();
    };
  }, [
    canView,
    isSuperAdmin,
    isStudentRole,
    collegeScopeLoading,
    currentUserCollegeId,
    activeRole
  ]);
  /* =======================================================
     MAPS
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
     ACTIVE ROUTE ASSIGNMENT FOR VEHICLE
  ======================================================= */
  const getActiveRouteAssignment =
    (
      vehicleId,
      compareDate =
        todayText()
    ) => {
      if (!vehicleId) {
        return null;
      }
      const matches =
        vehicleAssignments
          .filter(
            assignment => {
              if (
                assignment.vehicleId !==
                vehicleId
              ) {
                return false;
              }
              const status =
                normalizeText(
                  assignment.status
                );
              if (
                [
                  "cancelled",
                  "inactive",
                  "completed"
                ].includes(
                  status
                )
              ) {
                return false;
              }
              const type =
                normalizeText(
                  assignment.assignmentType
                );
              if (
                type ===
                  "temporary" ||
                type ===
                  "replacement" ||
                type ===
                  "event"
              ) {
                return false;
              }
              return isDateActive(
                assignment.fromDate,
                assignment.toDate,
                compareDate
              );
            }
          )
          .sort(
            (
              a,
              b
            ) =>
              String(
                b.fromDate ||
                ""
              ).localeCompare(
                String(
                  a.fromDate ||
                  ""
                )
              )
          );
      return (
        matches[0] ||
        null
      );
    };
  /* =======================================================
     TEMPORARY ASSIGNMENT FOR MAINTENANCE
  ======================================================= */
  const getTemporaryMaintenanceAssignment =
    maintenanceId => {
      return (
        vehicleAssignments.find(
          item =>
            item.maintenanceId ===
              maintenanceId &&
            (
              normalizeText(
                item.assignmentType
              ) ===
                "temporary" ||
              normalizeText(
                item.assignmentType
              ) ===
                "replacement"
            )
        ) ||
        null
      );
    };
  /* =======================================================
     AVAILABLE REPLACEMENT VEHICLES
  ======================================================= */
  const getReplacementVehicles =
    (
      originalVehicleId,
      collegeId
    ) => {
      return vehicles.filter(
        vehicle => {
          if (
            vehicle.id ===
            originalVehicleId
          ) {
            return false;
          }
          if (
            collegeId &&
            vehicle.collegeId !==
              collegeId
          ) {
            return false;
          }
          if (
            [
              "under_maintenance",
              "out_of_service",
              "inactive"
            ].includes(
              vehicle.status
            )
          ) {
            return false;
          }
          return true;
        }
      );
    };
  /* =======================================================
     FILTERED RECORDS
  ======================================================= */
  const filteredRecords =
    useMemo(() => {
      const search =
        normalizeText(
          filters.search
        );
      return maintenanceRecords.filter(
        item => {
          if (
            !canAccessMaintenance(
              item
            )
          ) {
            return false;
          }
          const collegeMatch =
            !filters.collegeId ||
            item.collegeId ===
              filters.collegeId;
          const vehicleMatch =
            !filters.vehicleId ||
            item.vehicleId ===
              filters.vehicleId;
          const statusMatch =
            !filters.status ||
            item.status ===
              filters.status;
          const faultMatch =
            !filters.faultArea ||
            item.faultArea ===
              filters.faultArea;
          const priorityMatch =
            !filters.priority ||
            item.priority ===
              filters.priority;
          const searchable = [
            item.vehicleNumber,
            item.registrationNumber,
            item.routeName,
            item.faultArea,
            item.faultType,
            item.faultDescription,
            item.serviceCenter,
            item.billNumber,
            item.replacementBusNumber,
            item.alternateBusNumber,
            item.remarks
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
            vehicleMatch &&
            statusMatch &&
            faultMatch &&
            priorityMatch &&
            searchMatch
          );
        }
      );
    }, [
      maintenanceRecords,
      filters,
      activeRole,
      currentUserCollegeId
    ]);
  /* =======================================================
     DASHBOARD
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let reported =
        0;
      let underMaintenance =
        0;
      let completed =
        0;
      let cleared =
        0;
      let estimatedCost =
        0;
      let actualCost =
        0;
      let replacementRunning =
        0;
      filteredRecords.forEach(
        item => {
          if (
            item.status ===
            "reported"
          ) {
            reported +=
              1;
          }
          if (
            [
              "sent_for_repair",
              "under_maintenance"
            ].includes(
              item.status
            )
          ) {
            underMaintenance +=
              1;
          }
          if (
            item.status ===
            "completed"
          ) {
            completed +=
              1;
          }
          if (
            item.status ===
            "cleared"
          ) {
            cleared +=
              1;
          }
          estimatedCost +=
            Number(
              item.estimatedCost ||
              0
            );
          actualCost +=
            Number(
              item.actualCost ||
              0
            );
          if (
            item.replacementVehicleId &&
            [
              "sent_for_repair",
              "under_maintenance"
            ].includes(
              item.status
            )
          ) {
            replacementRunning +=
              1;
          }
        }
      );
      return {
        total:
          filteredRecords.length,
        reported,
        underMaintenance,
        completed,
        cleared,
        estimatedCost,
        actualCost,
        replacementRunning
      };
    }, [
      filteredRecords
    ]);
  /* =======================================================
     OPEN VIEW
  ======================================================= */
  const openViewRecord =
    item => {
      if (
        !canView ||
        !canAccessMaintenance(
          item
        )
      ) {
        alert(
          "You cannot view this maintenance record."
        );
        return;
      }
      setViewRecord(
        item
      );
    };
  /* =======================================================
     OPEN ADD
  ======================================================= */
  const openAddModal = () => {
    if (
      !canManageMaintenance ||
      !canAdd
    ) {
      alert(
        isStudentRole
          ? "Student role has read-only access to Vehicle Maintenance."
          : "You do not have Add permission."
      );
      return;
    }
    setEditingRecord(
      null
    );
    setForm(
      initialForm(
        isSuperAdmin
          ? filters.collegeId ||
            ""
          : currentUserCollegeId
      )
    );
    setShowFormModal(
      true
    );
  };
  /* =======================================================
     OPEN EDIT
  ======================================================= */
  const openEditModal =
    item => {
      if (
        !canManageMaintenance ||
        !canEdit
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Vehicle Maintenance."
            : "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessMaintenance(
          item
        )
      ) {
        alert(
          "You cannot edit a maintenance record outside your permitted scope."
        );
        return;
      }
      setEditingRecord(
        item
      );
      setForm({
        collegeId:
          item.collegeId ||
          "",
        vehicleId:
          item.vehicleId ||
          "",
        vehicleNumber:
          item.vehicleNumber ||
          "",
        registrationNumber:
          item.registrationNumber ||
          "",
        previousVehicleStatus:
          item.previousVehicleStatus ||
          "",
        routeId:
          item.routeId ||
          "",
        routeName:
          item.routeName ||
          "",
        routeAssignmentId:
          item.routeAssignmentId ||
          "",
        faultArea:
          item.faultArea ||
          "",
        faultType:
          item.faultType ||
          "",
        faultDescription:
          item.faultDescription ||
          "",
        priority:
          item.priority ||
          "Normal",
        reportedDate:
          item.reportedDate ||
          todayText(),
        reportedBy:
          item.reportedBy ||
          "",
        odometer:
          item.odometer ||
          "",
        serviceRequired:
          item.serviceRequired ||
          "yes",
        serviceType:
          item.serviceType ||
          "Repair",
        serviceCenter:
          item.serviceCenter ||
          "",
        mechanicName:
          item.mechanicName ||
          "",
        mechanicMobile:
          item.mechanicMobile ||
          "",
        estimatedCost:
          item.estimatedCost ||
          "",
        actualCost:
          item.actualCost ||
          "",
        expectedCompletionDate:
          item.expectedCompletionDate ||
          "",
        completionDate:
          item.completionDate ||
          "",
        nextServiceDate:
          item.nextServiceDate ||
          "",
        replacementVehicleId:
          item.replacementVehicleId ||
          "",
        replacementBusNumber:
          item.replacementBusNumber ||
          "",
        alternateVehicleId:
          item.alternateVehicleId ||
          "",
        alternateBusNumber:
          item.alternateBusNumber ||
          "",
        replacementFrom:
          item.replacementFrom ||
          todayText(),
        replacementTo:
          item.replacementTo ||
          "",
        temporaryAssignmentId:
          item.temporaryAssignmentId ||
          "",
        billNumber:
          item.billNumber ||
          "",
        billDate:
          item.billDate ||
          "",
        billFileName:
          item.billFileName ||
          "",
        billURL:
          item.billURL ||
          "",
        billStoragePath:
          item.billStoragePath ||
          "",
        billFile:
          null,
        status:
          item.status ||
          "reported",
        remarks:
          item.remarks ||
          ""
      });
      setShowFormModal(
        true
      );
    };
  /* =======================================================
     VEHICLE CHANGE
  ======================================================= */
  const handleVehicleChange =
    vehicleId => {
      const vehicle =
        vehicleMap[
          vehicleId
        ];
      if (!vehicle) {
        setForm(
          previous => ({
            ...previous,
            vehicleId:
              "",
            vehicleNumber:
              "",
            registrationNumber:
              "",
            previousVehicleStatus:
              "",
            routeId:
              "",
            routeName:
              "",
            routeAssignmentId:
              ""
          })
        );
        return;
      }
      const routeAssignment =
        getActiveRouteAssignment(
          vehicle.id,
          form.reportedDate ||
            todayText()
        );
      setForm(
        previous => ({
          ...previous,
          vehicleId:
            vehicle.id,
          vehicleNumber:
            vehicle.vehicleNumber ||
            "",
          registrationNumber:
            vehicle.registrationNumber ||
            "",
          previousVehicleStatus:
            editingRecord?.previousVehicleStatus ||
            vehicle.status ||
            "available",
          routeId:
            routeAssignment?.routeId ||
            "",
          routeName:
            routeAssignment?.routeName ||
            "",
          routeAssignmentId:
            routeAssignment?.id ||
            "",
          replacementVehicleId:
            "",
          replacementBusNumber:
            "",
          alternateVehicleId:
            "",
          alternateBusNumber:
            ""
        })
      );
    };
  /* =======================================================
     REPLACEMENT VEHICLE CHANGE
  ======================================================= */
  const handleReplacementChange =
    vehicleId => {
      const vehicle =
        vehicleMap[
          vehicleId
        ];
      setForm(
        previous => ({
          ...previous,
          replacementVehicleId:
            vehicleId,
          replacementBusNumber:
            vehicle?.vehicleNumber ||
            ""
        })
      );
    };
  /* =======================================================
     ALTERNATE VEHICLE CHANGE
  ======================================================= */
  const handleAlternateChange =
    vehicleId => {
      const vehicle =
        vehicleMap[
          vehicleId
        ];
      setForm(
        previous => ({
          ...previous,
          alternateVehicleId:
            vehicleId,
          alternateBusNumber:
            vehicle?.vehicleNumber ||
            ""
        })
      );
    };
  /* =======================================================
     NORMAL FORM CHANGE
  ======================================================= */
  const handleChange =
    e => {
      const {
        name,
        value
      } =
        e.target;
      setForm(
        previous => ({
          ...previous,
          [name]:
            value
        })
      );
    };
  /* =======================================================
     BILL FILE
  ======================================================= */
  const handleBillFile =
    file => {
      if (
        !canManageMaintenance ||
        (
          editingRecord
            ? !canEdit
            : !canAdd
        )
      ) {
        alert(
          "You do not have permission to attach or replace a repair bill."
        );
        return;
      }
      setForm(
        previous => ({
          ...previous,
          billFile:
            file ||
            null,
          billFileName:
            file
              ? file.name
              : previous.billFileName
        })
      );
    };
  /* =======================================================
     UPLOAD BILL
  ======================================================= */
  const uploadBill =
    async (
      maintenanceId,
      formData
    ) => {
      if (!formData.billFile) {
        return {
          billURL:
            formData.billURL ||
            "",
          billStoragePath:
            formData.billStoragePath ||
            "",
          billFileName:
            formData.billFileName ||
            ""
        };
      }
      const safeName =
        cleanFileName(
          formData.billFile.name
        );
      const path =
        `transport/maintenance/${maintenanceId}/bills/${Date.now()}_${safeName}`;
      const reference =
        storageRef(
          storage,
          path
        );
      await uploadBytes(
        reference,
        formData.billFile
      );
      const billURL =
        await getDownloadURL(
          reference
        );
      /* ===============================================
         REMOVE OLD BILL IF REPLACED
      =============================================== */
      if (
        formData.billStoragePath
      ) {
        try {
          await deleteObject(
            storageRef(
              storage,
              formData.billStoragePath
            )
          );
        } catch (error) {
          console.warn(
            "Old bill delete warning:",
            error
          );
        }
      }
      return {
        billURL,
        billStoragePath:
          path,
        billFileName:
          formData.billFile.name
      };
    };
  /* =======================================================
     STATUS REQUIRES MAINTENANCE VEHICLE STATE
  ======================================================= */
  const statusMeansMaintenance =
    status => {
      return [
        "sent_for_repair",
        "under_maintenance"
      ].includes(
        status
      );
    };
  /* =======================================================
     STATUS MEANS BACK TO SERVICE
  ======================================================= */
  const statusMeansReleased =
    status => {
      return [
        "completed",
        "cleared",
        "cancelled"
      ].includes(
        status
      );
    };
  /* =======================================================
     VALIDATE
  ======================================================= */
  const validateForm = () => {
    if (!form.collegeId) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (!form.vehicleId) {
      alert(
        "Please select Bus / Vehicle."
      );
      return false;
    }
    if (!form.faultArea) {
      alert(
        "Please select Fault Area."
      );
      return false;
    }
    if (!form.faultType) {
      alert(
        "Please select Fault Type."
      );
      return false;
    }
    if (
      !form.faultDescription.trim()
    ) {
      alert(
        "Please enter Fault / Problem Description."
      );
      return false;
    }
    if (!form.reportedDate) {
      alert(
        "Please enter Reported Date."
      );
      return false;
    }
    if (
      form.expectedCompletionDate &&
      form.expectedCompletionDate <
        form.reportedDate
    ) {
      alert(
        "Expected Completion Date cannot be before Reported Date."
      );
      return false;
    }
    if (
      form.completionDate &&
      form.completionDate <
        form.reportedDate
    ) {
      alert(
        "Completion Date cannot be before Reported Date."
      );
      return false;
    }
    if (
      form.replacementTo &&
      form.replacementFrom &&
      form.replacementTo <
        form.replacementFrom
    ) {
      alert(
        "Replacement To Date cannot be before From Date."
      );
      return false;
    }
    if (
      form.replacementVehicleId &&
      form.replacementVehicleId ===
        form.vehicleId
    ) {
      alert(
        "Original bus and temporary replacement bus cannot be the same."
      );
      return false;
    }
    if (
      form.alternateVehicleId &&
      form.alternateVehicleId ===
        form.vehicleId
    ) {
      alert(
        "Original bus and alternate bus cannot be the same."
      );
      return false;
    }
    if (
      form.alternateVehicleId &&
      form.alternateVehicleId ===
        form.replacementVehicleId
    ) {
      alert(
        "Replacement Bus and Alternate Bus must be different."
      );
      return false;
    }
    if (
      [
        "completed",
        "cleared"
      ].includes(
        form.status
      ) &&
      !form.completionDate
    ) {
      alert(
        "Please enter Completion Date."
      );
      return false;
    }
    if (
      form.status ===
        "cleared" &&
      Number(
        form.actualCost ||
        0
      ) >
        0 &&
      !form.billNumber.trim() &&
      !form.billURL &&
      !form.billFile
    ) {
      const confirmed =
        window.confirm(
          "Actual maintenance cost has been entered but no Bill Number / Bill attachment is available.\n\nContinue anyway?"
        );
      if (!confirmed) {
        return false;
      }
    }
    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot update maintenance for another college."
      );
      return false;
    }
    const selectedVehicle =
      vehicleMap[
        form.vehicleId
      ];
    if (
      !selectedVehicle ||
      !canAccessVehicle(
        selectedVehicle
      ) ||
      (
        selectedVehicle.collegeId &&
        selectedVehicle.collegeId !==
          form.collegeId
      )
    ) {
      alert(
        "Selected vehicle is outside your permitted college scope."
      );
      return false;
    }
    return true;
  };
  /* =======================================================
     CREATE / UPDATE TEMPORARY BUS ASSIGNMENT
  ======================================================= */
  const syncReplacementAssignment =
    async (
      maintenanceId,
      data
    ) => {
      const routeExists =
        Boolean(
          data.routeId ||
          data.routeName
        );
      /* ===================================================
         NO ACTIVE ROUTE
      =================================================== */
      if (!routeExists) {
        return "";
      }
      /* ===================================================
         MAINTENANCE NOT ACTIVE ANYMORE
      =================================================== */
      if (
        !statusMeansMaintenance(
          data.status
        )
      ) {
        const existingTemporary =
          data.temporaryAssignmentId
            ? {
                id:
                  data.temporaryAssignmentId
              }
            : getTemporaryMaintenanceAssignment(
                maintenanceId
              );
        if (
          existingTemporary?.id
        ) {
          if (
            !canManageMaintenance ||
            !canEdit
          ) {
            throw new Error(
              "Edit permission is required to close an existing temporary vehicle assignment."
            );
          }
          await setDoc(
            doc(
              db,
              "transport_vehicle_assignments",
              existingTemporary.id
            ),
            {
              status:
                "completed",
              toDate:
                data.completionDate ||
                todayText(),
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
          return existingTemporary.id;
        }
        return "";
      }
      /* ===================================================
         MAINTENANCE ACTIVE BUT NO REPLACEMENT
      =================================================== */
      if (
        !data.replacementVehicleId
      ) {
        return "";
      }
      const replacementVehicle =
        vehicleMap[
          data.replacementVehicleId
        ];
      if (!replacementVehicle) {
        throw new Error(
          "Replacement vehicle could not be found."
        );
      }
      if (
        !canAccessVehicle(
          replacementVehicle
        ) ||
        (
          replacementVehicle.collegeId &&
          replacementVehicle.collegeId !==
            data.collegeId
        )
      ) {
        throw new Error(
          "Replacement vehicle is outside your permitted college scope."
        );
      }
      const temporaryData = {
        collegeId:
          data.collegeId,
        assignmentType:
          "temporary",
        purpose:
          "maintenance_replacement",
        maintenanceId,
        routeId:
          data.routeId ||
          "",
        routeName:
          data.routeName ||
          "",
        vehicleId:
          replacementVehicle.id,
        busNumber:
          replacementVehicle.vehicleNumber ||
          "",
        registrationNumber:
          replacementVehicle.registrationNumber ||
          "",
        replacementForVehicleId:
          data.vehicleId,
        replacementForBusNumber:
          data.vehicleNumber,
        alternateVehicleId:
          data.alternateVehicleId ||
          "",
        alternateBusNumber:
          data.alternateBusNumber ||
          "",
        fromDate:
          data.replacementFrom ||
          data.reportedDate ||
          todayText(),
        toDate:
          data.replacementTo ||
          "",
        status:
          "active",
        remarks:
          `Temporary bus assigned because ${data.vehicleNumber} is under maintenance.`,
        updatedAt:
          serverTimestamp(),
        updatedAtText:
          new Date()
            .toISOString()
      };
      let temporaryAssignmentId =
        data.temporaryAssignmentId ||
        getTemporaryMaintenanceAssignment(
          maintenanceId
        )?.id ||
        "";
      if (
        temporaryAssignmentId
      ) {
        if (
          !canManageMaintenance ||
          !canEdit
        ) {
          throw new Error(
            "Edit permission is required to update an existing temporary vehicle assignment."
          );
        }
        await setDoc(
          doc(
            db,
            "transport_vehicle_assignments",
            temporaryAssignmentId
          ),
          temporaryData,
          {
            merge:
              true
          }
        );
      } else {
        if (
          !canManageMaintenance ||
          !canAdd
        ) {
          throw new Error(
            "Add permission is required to create a new temporary vehicle assignment."
          );
        }
        const newAssignment =
          await addDoc(
            collection(
              db,
              "transport_vehicle_assignments"
            ),
            {
              ...temporaryData,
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
        temporaryAssignmentId =
          newAssignment.id;
      }
      return temporaryAssignmentId;
    };
  /* =======================================================
     SYNC ORIGINAL VEHICLE STATUS
  ======================================================= */
  const syncOriginalVehicleStatus =
    async data => {
      const vehicleRef =
        doc(
          db,
          "transport_vehicles",
          data.vehicleId
        );
      if (
        statusMeansMaintenance(
          data.status
        )
      ) {
        await setDoc(
          vehicleRef,
          {
            status:
              "under_maintenance",
            maintenanceStatus:
              "under_maintenance",
            activeMaintenanceId:
              data.id ||
              editingRecord?.id ||
              "",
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
        return;
      }
      if (
        statusMeansReleased(
          data.status
        )
      ) {
        let restoredStatus =
          data.previousVehicleStatus ||
          "available";
        if (
          [
            "under_maintenance",
            "out_of_service"
          ].includes(
            restoredStatus
          )
        ) {
          restoredStatus =
            "available";
        }
        await setDoc(
          vehicleRef,
          {
            status:
              restoredStatus,
            maintenanceStatus:
              data.status,
            activeMaintenanceId:
              "",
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
      }
    };
  /* =======================================================
     SAVE MAINTENANCE
  ======================================================= */
  const saveMaintenance =
    async e => {
      e.preventDefault();
      if (
        !canManageMaintenance ||
        (
          editingRecord
            ? !canEdit
            : !canAdd
        )
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Vehicle Maintenance."
            : "You do not have permission for this operation."
        );
        return;
      }
      if (
        editingRecord &&
        !canAccessMaintenance(
          editingRecord
        )
      ) {
        alert(
          "You cannot update a maintenance record outside your permitted scope."
        );
        return;
      }
      if (
        form.status ===
          "approved" &&
        editingRecord?.status !==
          "approved" &&
        !canApprove
      ) {
        alert(
          "Approve permission is required to move maintenance to Approved status."
        );
        return;
      }
      if (
        !editingRecord &&
        (
          statusMeansMaintenance(
            form.status
          ) ||
          statusMeansReleased(
            form.status
          )
        ) &&
        !canEdit
      ) {
        alert(
          "Edit permission is required when a new maintenance report directly changes the operational vehicle status."
        );
        return;
      }
      if (!validateForm()) {
        return;
      }
      try {
        setSaving(
          true
        );
        const vehicle =
          vehicleMap[
            form.vehicleId
          ];
        if (!vehicle) {
          throw new Error(
            "Selected vehicle record was not found."
          );
        }
        const routeAssignment =
          getActiveRouteAssignment(
            form.vehicleId,
            form.reportedDate ||
              todayText()
          );
        /*
         * If the bus is being sent for repair and it has
         * an active route but no replacement is selected,
         * allow admin to decide deliberately.
         */
        if (
          statusMeansMaintenance(
            form.status
          ) &&
          routeAssignment &&
          !form.replacementVehicleId
        ) {
          const confirmed =
            window.confirm(
              `${vehicle.vehicleNumber} is currently assigned to route "${routeAssignment.routeName || "-"}".\n\nNo temporary replacement bus has been selected.\n\nContinue without a replacement bus?`
            );
          if (!confirmed) {
            setSaving(
              false
            );
            return;
          }
        }
        let maintenanceId =
          editingRecord?.id ||
          "";
        const baseData = {
          collegeId:
            form.collegeId,
          vehicleId:
            vehicle.id,
          vehicleNumber:
            vehicle.vehicleNumber ||
            "",
          registrationNumber:
            vehicle.registrationNumber ||
            "",
          previousVehicleStatus:
            editingRecord?.previousVehicleStatus ||
            form.previousVehicleStatus ||
            vehicle.status ||
            "available",
          routeId:
            routeAssignment?.routeId ||
            form.routeId ||
            "",
          routeName:
            routeAssignment?.routeName ||
            form.routeName ||
            "",
          routeAssignmentId:
            routeAssignment?.id ||
            form.routeAssignmentId ||
            "",
          faultArea:
            form.faultArea,
          faultType:
            form.faultType,
          faultDescription:
            form.faultDescription.trim(),
          priority:
            form.priority,
          reportedDate:
            form.reportedDate,
          reportedBy:
            form.reportedBy.trim(),
          odometer:
            Number(
              form.odometer ||
              0
            ),
          serviceRequired:
            form.serviceRequired,
          serviceType:
            form.serviceType,
          serviceCenter:
            form.serviceCenter.trim(),
          mechanicName:
            form.mechanicName.trim(),
          mechanicMobile:
            form.mechanicMobile.trim(),
          estimatedCost:
            Number(
              form.estimatedCost ||
              0
            ),
          actualCost:
            Number(
              form.actualCost ||
              0
            ),
          expectedCompletionDate:
            form.expectedCompletionDate,
          completionDate:
            form.completionDate,
          nextServiceDate:
            form.nextServiceDate,
          replacementVehicleId:
            form.replacementVehicleId,
          replacementBusNumber:
            form.replacementBusNumber,
          alternateVehicleId:
            form.alternateVehicleId,
          alternateBusNumber:
            form.alternateBusNumber,
          replacementFrom:
            form.replacementFrom,
          replacementTo:
            form.replacementTo,
          temporaryAssignmentId:
            form.temporaryAssignmentId,
          billNumber:
            form.billNumber.trim(),
          billDate:
            form.billDate,
          billFileName:
            form.billFileName,
          billURL:
            form.billURL,
          billStoragePath:
            form.billStoragePath,
          status:
            form.status,
          remarks:
            form.remarks.trim(),
          updatedAt:
            serverTimestamp(),
          updatedAtText:
            new Date()
              .toISOString()
        };
        /* =================================================
           CREATE MAINTENANCE FIRST
        ================================================= */
        if (!maintenanceId) {
          const newRecord =
            await addDoc(
              collection(
                db,
                "transport_maintenance"
              ),
              {
                ...baseData,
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
          maintenanceId =
            newRecord.id;
        } else {
          await setDoc(
            doc(
              db,
              "transport_maintenance",
              maintenanceId
            ),
            baseData,
            {
              merge:
                true
            }
          );
        }
        /* =================================================
           BILL UPLOAD
        ================================================= */
        const billData =
          await uploadBill(
            maintenanceId,
            form
          );
        /* =================================================
           TEMPORARY BUS ASSIGNMENT
        ================================================= */
        const savedData = {
          ...baseData,
          ...billData,
          id:
            maintenanceId
        };
        const temporaryAssignmentId =
          await syncReplacementAssignment(
            maintenanceId,
            savedData
          );
        /* =================================================
           UPDATE MAINTENANCE WITH FINAL REFERENCES
        ================================================= */
        await setDoc(
          doc(
            db,
            "transport_maintenance",
            maintenanceId
          ),
          {
            ...billData,
            temporaryAssignmentId:
              temporaryAssignmentId ||
              form.temporaryAssignmentId ||
              "",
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
        /* =================================================
           ORIGINAL VEHICLE STATUS
        ================================================= */
        await syncOriginalVehicleStatus({
          ...savedData,
          temporaryAssignmentId,
          id:
            maintenanceId
        });
        /*
         * Refresh local master data because vehicle status
         * and assignments may have changed.
         */
        await Promise.all([
          fetchVehicles(),
          fetchVehicleAssignments()
        ]);
        alert(
          editingRecord
            ? "Maintenance record updated successfully."
            : "Maintenance record created successfully."
        );
        setShowFormModal(
          false
        );
        setEditingRecord(
          null
        );
      } catch (error) {
        console.error(
          "Maintenance Save Error:",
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
     QUICK MARK UNDER MAINTENANCE
  ======================================================= */
  const markUnderMaintenance =
    async item => {
      if (
        !canManageMaintenance ||
        !canEdit
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Vehicle Maintenance."
            : "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessMaintenance(
          item
        )
      ) {
        alert(
          "You cannot update this maintenance record."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Mark ${item.vehicleNumber} as Under Maintenance?`
        );
      if (!confirmed) {
        return;
      }
      try {
        await setDoc(
          doc(
            db,
            "transport_maintenance",
            item.id
          ),
          {
            status:
              "under_maintenance",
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
        await setDoc(
          doc(
            db,
            "transport_vehicles",
            item.vehicleId
          ),
          {
            status:
              "under_maintenance",
            activeMaintenanceId:
              item.id,
            updatedAt:
              serverTimestamp()
          },
          {
            merge:
              true
          }
        );
        await fetchVehicles();
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE MAINTENANCE
  ======================================================= */
  const deleteMaintenance =
    async item => {
      if (
        !canManageMaintenance ||
        !canDelete
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Vehicle Maintenance."
            : "You do not have Delete permission."
        );
        return;
      }
      if (
        !canAccessMaintenance(
          item
        )
      ) {
        alert(
          "You cannot delete this maintenance record."
        );
        return;
      }
      if (
        [
          "sent_for_repair",
          "under_maintenance",
          "completed",
          "cleared"
        ].includes(
          item.status
        )
      ) {
        alert(
          "This maintenance record has already entered the operational / financial workflow. For audit safety, it should not be deleted."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete maintenance report for ${item.vehicleNumber}?`
        );
      if (!confirmed) {
        return;
      }
      try {
        if (
          item.billStoragePath
        ) {
          try {
            await deleteObject(
              storageRef(
                storage,
                item.billStoragePath
              )
            );
          } catch (error) {
            console.warn(
              "Bill delete warning:",
              error
            );
          }
        }
        await deleteDoc(
          doc(
            db,
            "transport_maintenance",
            item.id
          )
        );
        setViewRecord(
          null
        );
        alert(
          "Maintenance report deleted successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     OPEN BILL
  ======================================================= */
  const openBill =
    item => {
      if (!canDownload) {
        alert(
          "You do not have Download permission."
        );
        return;
      }
      if (
        !item?.billURL ||
        !canAccessMaintenance(
          item
        )
      ) {
        alert(
          "This bill is not available in your permitted scope."
        );
        return;
      }
      window.open(
        item.billURL,
        "_blank",
        "noopener,noreferrer"
      );
    };
  /* =======================================================
     STATUS BADGE
  ======================================================= */
  const renderStatus =
    status => {
      switch (status) {
        case "reported":
          return (
            <span className="badge bg-secondary">
              Reported
            </span>
          );
        case "approved":
          return (
            <span className="badge bg-info">
              Approved
            </span>
          );
        case "sent_for_repair":
          return (
            <span className="badge bg-warning text-dark">
              Sent for Repair
            </span>
          );
        case "under_maintenance":
          return (
            <span className="badge bg-danger">
              Under Maintenance
            </span>
          );
        case "completed":
          return (
            <span className="badge bg-primary">
              Repair Completed
            </span>
          );
        case "cleared":
          return (
            <span className="badge bg-success">
              Cleared
            </span>
          );
        case "cancelled":
          return (
            <span className="badge bg-dark">
              Cancelled
            </span>
          );
        default:
          return (
            <span className="badge bg-secondary">
              {status || "-"}
            </span>
          );
      }
    };
  /* =======================================================
     PRIORITY
  ======================================================= */
  const renderPriority =
    priority => {
      switch (priority) {
        case "Critical":
          return (
            <span className="badge bg-danger">
              Critical
            </span>
          );
        case "High":
          return (
            <span className="badge bg-warning text-dark">
              High
            </span>
          );
        case "Low":
          return (
            <span className="badge bg-info">
              Low
            </span>
          );
        default:
          return (
            <span className="badge bg-secondary">
              Normal
            </span>
          );
      }
    };
  /* =======================================================
     EXPORT
  ======================================================= */
  const exportExcel = () => {
    if (!canExport) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    if (
      filteredRecords.length ===
      0
    ) {
      alert(
        "No maintenance records available."
      );
      return;
    }
    const rows =
      filteredRecords.map(
        (
          item,
          index
        ) => ({
          "S.No.":
            index + 1,
          "College":
            collegeMap[
              item.collegeId
            ] ||
            "",
          "Bus Number":
            item.vehicleNumber ||
            "",
          "Registration":
            item.registrationNumber ||
            "",
          "Route":
            item.routeName ||
            "",
          "Fault Area":
            item.faultArea ||
            "",
          "Fault Type":
            item.faultType ||
            "",
          "Problem":
            item.faultDescription ||
            "",
          "Priority":
            item.priority ||
            "",
          "Reported Date":
            item.reportedDate ||
            "",
          "Service Type":
            item.serviceType ||
            "",
          "Service Centre":
            item.serviceCenter ||
            "",
          "Estimated Cost":
            item.estimatedCost ||
            0,
          "Actual Cost":
            item.actualCost ||
            0,
          "Replacement Bus":
            item.replacementBusNumber ||
            "",
          "Alternate Bus":
            item.alternateBusNumber ||
            "",
          "Replacement From":
            item.replacementFrom ||
            "",
          "Replacement To":
            item.replacementTo ||
            "",
          "Completion Date":
            item.completionDate ||
            "",
          "Bill Number":
            item.billNumber ||
            "",
          "Next Service":
            item.nextServiceDate ||
            "",
          "Status":
            item.status ||
            ""
        })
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
      "Maintenance"
    );
    XLSX.writeFile(
      workbook,
      `Vehicle_Maintenance_${todayText()}.xlsx`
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
      vehicleId:
        "",
      status:
        "",
      faultArea:
        "",
      priority:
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
    collegeScopeLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Maintenance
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
                Loading Vehicle Maintenance...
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
  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Maintenance
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Maintenance.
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
          HEADER
      =================================================== */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Transportation
          </li>
          <li className="breadcrumb-item active">
            Maintenance
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        {isStudentRole && (
          <div className="alert alert-info">
            Student role has read-only access to this administrative maintenance module.
            Maintenance records and management actions are not exposed in Student mode.
          </div>
        )}
        {/* =================================================
            INFO
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Vehicle Maintenance:
          </strong>{" "}
          Report faults, record servicing, estimate costs,
          mark buses under maintenance, assign temporary
          replacement buses and attach final repair bills.
        </div>
        {/* =================================================
            DASHBOARD
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Maintenance Records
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
                  Reported
                </small>
                <h4 className="mb-0">
                  {dashboard.reported}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Under Maintenance
                </small>
                <h4 className="mb-0 text-danger">
                  {
                    dashboard.underMaintenance
                  }
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Replacement Running
                </small>
                <h4 className="mb-0 text-warning">
                  {
                    dashboard.replacementRunning
                  }
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Estimated Expense
                </small>
                <h5 className="mb-0">
                  ₹
                  {
                    money(
                      dashboard.estimatedCost
                    )
                  }
                </h5>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Actual Expense
                </small>
                <h5 className="mb-0 text-success">
                  ₹
                  {
                    money(
                      dashboard.actualCost
                    )
                  }
                </h5>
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
                  Maintenance Search & Filter
                </u>
              </div>
              <div className="d-flex flex-wrap">
                {canManageMaintenance && canAdd && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={
                      openAddModal
                    }
                  >
                    + Report Maintenance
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
              {/* ================= VEHICLE ================= */}
              <div className="col-xl-3 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Bus / Vehicle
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
              {/* ================= FAULT ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Fault Area
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.faultArea
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            faultArea:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    {faultAreas.map(
                      item => (
                        <option
                          key={
                            item
                          }
                          value={
                            item
                          }
                        >
                          {item}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              {/* ================= STATUS ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Status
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
                    {maintenanceStatuses.map(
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
              {/* ================= SEARCH ================= */}
              <div className="col-xl-2 col-lg-12 col-md-12">
                <div className="form-group">
                  <label>
                    Search
                  </label>
                  <input
                    className="form-control"
                    placeholder="Bus, fault, route..."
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
            TABLE
        ================================================= */}
        <div className="card">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center">
              <div className="card-title mb-0">
                <u>
                  Vehicle Maintenance Records
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredRecords.length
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
                    "1800px"
                }}
              >
                <thead>
                  <tr>
                    <th>#</th>
                    <th>
                      Bus Number
                    </th>
                    <th>
                      Route
                    </th>
                    <th>
                      Fault
                    </th>
                    <th>
                      Priority
                    </th>
                    <th>
                      Reported
                    </th>
                    <th>
                      Estimated Cost
                    </th>
                    <th>
                      Actual Cost
                    </th>
                    <th>
                      Replacement Bus
                    </th>
                    <th>
                      Alternate Bus
                    </th>
                    <th>
                      Completion
                    </th>
                    <th>
                      Bill
                    </th>
                    <th>
                      Status
                    </th>
                    <th
                      style={{
                        minWidth:
                          "260px"
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map(
                    (
                      item,
                      index
                    ) => (
                      <tr
                        key={
                          item.id
                        }
                      >
                        <td>
                          {index + 1}
                        </td>
                        <td>
                          <strong>
                            {
                              item.vehicleNumber ||
                              "-"
                            }
                          </strong>
                          <div className="small text-muted">
                            {
                              item.registrationNumber ||
                              ""
                            }
                          </div>
                        </td>
                        <td>
                          {
                            item.routeName ||
                            "No Active Route"
                          }
                        </td>
                        <td>
                          <strong>
                            {
                              item.faultArea ||
                              "-"
                            }
                          </strong>
                          <br />
                          <small className="text-muted">
                            {
                              item.faultType ||
                              "-"
                            }
                          </small>
                        </td>
                        <td>
                          {
                            renderPriority(
                              item.priority
                            )
                          }
                        </td>
                        <td>
                          {
                            formatDate(
                              item.reportedDate
                            )
                          }
                        </td>
                        <td>
                          ₹
                          {
                            money(
                              item.estimatedCost
                            )
                          }
                        </td>
                        <td className="text-success">
                          ₹
                          {
                            money(
                              item.actualCost
                            )
                          }
                        </td>
                        <td>
                          {item.replacementBusNumber ? (
                            <>
                              <strong>
                                {
                                  item.replacementBusNumber
                                }
                              </strong>
                              <div className="small text-muted">
                                {
                                  formatDate(
                                    item.replacementFrom
                                  )
                                }
                                {" → "}
                                {
                                  item.replacementTo
                                    ? formatDate(
                                        item.replacementTo
                                      )
                                    : "Open"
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
                            item.alternateBusNumber ||
                            "-"
                          }
                        </td>
                        <td>
                          {
                            item.completionDate
                              ? formatDate(
                                  item.completionDate
                                )
                              : "-"
                          }
                        </td>
                        <td>
                          {item.billURL ? (
                            canDownload ? (
                              <button
                                type="button"
                                className="btn btn-info btn-sm"
                                onClick={() =>
                                  openBill(
                                    item
                                  )
                                }
                              >
                                View Bill
                              </button>
                            ) : (
                              <span className="text-muted small">
                                Download permission required
                              </span>
                            )
                          ) : (
                            <span className="text-muted">
                              -
                            </span>
                          )}
                        </td>
                        <td>
                          {
                            renderStatus(
                              item.status
                            )
                          }
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-info btn-sm mr-1"
                            onClick={() =>
                              openViewRecord(
                                item
                              )
                            }
                          >
                            View
                          </button>
                          {canManageMaintenance && canEdit && (
                            <button
                              type="button"
                              className="btn btn-warning btn-sm mr-1"
                              onClick={() =>
                                openEditModal(
                                  item
                                )
                              }
                            >
                              Edit
                            </button>
                          )}
                          {canManageMaintenance && canEdit &&
                            [
                              "reported",
                              "approved"
                            ].includes(
                              item.status
                            ) && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm mr-1"
                              onClick={() =>
                                markUnderMaintenance(
                                  item
                                )
                              }
                            >
                              Start Repair
                            </button>
                          )}
                          {canManageMaintenance && canDelete && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              onClick={() =>
                                deleteMaintenance(
                                  item
                                )
                              }
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  )}
                  {filteredRecords.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="14"
                        className="text-center text-muted py-5"
                      >
                        No maintenance records found.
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
          ADD / EDIT MODAL
      =================================================== */}
      {showFormModal && (
        <div
          className="modal fade show d-block"
          style={{
            background:
              "#00000080",
            position:
              "fixed",
            inset:
              0,
            overflow:
              "hidden",
            padding:
              "10px 0",
            zIndex:
              1060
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
                saveMaintenance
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
                    editingRecord
                      ? `Maintenance - ${editingRecord.vehicleNumber}`
                      : "Report Vehicle Maintenance"
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowFormModal(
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
                    VEHICLE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Vehicle & Route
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
                                form.collegeId
                              }
                              onChange={
                                handleChange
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
                            Bus / Vehicle *
                          </label>
                          <select
                            className="form-control"
                            value={
                              form.vehicleId
                            }
                            onChange={
                              e =>
                                handleVehicleChange(
                                  e.target.value
                                )
                            }
                            required
                          >
                            <option value="">
                              Select Vehicle
                            </option>
                            {vehicles
                              .filter(
                                vehicle =>
                                  !form.collegeId ||
                                  vehicle.collegeId ===
                                    form.collegeId
                              )
                              .map(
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
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Current Route
                          </label>
                          <input
                            className="form-control"
                            readOnly
                            value={
                              form.routeName ||
                              "No Active Route"
                            }
                          />
                        </div>
                      </div>
                      {form.vehicleId && (
                        <div className="col-12">
                          <div className="alert alert-light border">
                            <strong>
                              Bus:
                            </strong>{" "}
                            {
                              form.vehicleNumber
                            }
                            {" | "}
                            <strong>
                              Registration:
                            </strong>{" "}
                            {
                              form.registrationNumber ||
                              "-"
                            }
                            {" | "}
                            <strong>
                              Current Status:
                            </strong>{" "}
                            {
                              vehicleMap[
                                form.vehicleId
                              ]?.status ||
                              "-"
                            }
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* =========================================
                    FAULT INFORMATION
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Fault Information
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Fault Area *
                          </label>
                          <select
                            className="form-control"
                            name="faultArea"
                            value={
                              form.faultArea
                            }
                            onChange={
                              handleChange
                            }
                            required
                          >
                            <option value="">
                              Select
                            </option>
                            {faultAreas.map(
                              item => (
                                <option
                                  key={
                                    item
                                  }
                                  value={
                                    item
                                  }
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Fault Type *
                          </label>
                          <select
                            className="form-control"
                            name="faultType"
                            value={
                              form.faultType
                            }
                            onChange={
                              handleChange
                            }
                            required
                          >
                            <option value="">
                              Select
                            </option>
                            {faultTypes.map(
                              item => (
                                <option
                                  key={
                                    item
                                  }
                                  value={
                                    item
                                  }
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Priority
                          </label>
                          <select
                            className="form-control"
                            name="priority"
                            value={
                              form.priority
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {priorityOptions.map(
                              item => (
                                <option
                                  key={
                                    item
                                  }
                                  value={
                                    item
                                  }
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Reported Date *
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="reportedDate"
                            value={
                              form.reportedDate
                            }
                            onChange={
                              handleChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Reported By
                          </label>
                          <input
                            className="form-control"
                            name="reportedBy"
                            placeholder="Driver / Transport Admin / Faculty..."
                            value={
                              form.reportedBy
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Odometer Reading
                          </label>
                          <div className="input-group">
                            <input
                              type="number"
                              className="form-control"
                              name="odometer"
                              value={
                                form.odometer
                              }
                              onChange={
                                handleChange
                              }
                            />
                            <div className="input-group-append">
                              <span className="input-group-text">
                                KM
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Maintenance Status
                          </label>
                          <select
                            className="form-control"
                            name="status"
                            value={
                              form.status
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {maintenanceStatuses.map(
                              item => (
                                <option
                                  key={
                                    item.value
                                  }
                                  value={
                                    item.value
                                  }
                                  disabled={
                                    item.value ===
                                      "approved" &&
                                    editingRecord?.status !==
                                      "approved" &&
                                    !canApprove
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
                      <div className="col-12">
                        <div className="form-group">
                          <label>
                            Problem / Fault Description *
                          </label>
                          <textarea
                            className="form-control"
                            rows="3"
                            name="faultDescription"
                            value={
                              form.faultDescription
                            }
                            onChange={
                              handleChange
                            }
                            required
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    SERVICE DETAILS
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Service / Repair Details
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Service Required
                          </label>
                          <select
                            className="form-control"
                            name="serviceRequired"
                            value={
                              form.serviceRequired
                            }
                            onChange={
                              handleChange
                            }
                          >
                            <option value="yes">
                              Yes
                            </option>
                            <option value="no">
                              No
                            </option>
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Service Type
                          </label>
                          <select
                            className="form-control"
                            name="serviceType"
                            value={
                              form.serviceType
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {serviceTypes.map(
                              item => (
                                <option
                                  key={
                                    item
                                  }
                                  value={
                                    item
                                  }
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Estimated Cost
                          </label>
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
                              name="estimatedCost"
                              value={
                                form.estimatedCost
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Expected Completion
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="expectedCompletionDate"
                            value={
                              form.expectedCompletionDate
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Garage / Service Centre
                          </label>
                          <input
                            className="form-control"
                            name="serviceCenter"
                            value={
                              form.serviceCenter
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Mechanic / Contact Person
                          </label>
                          <input
                            className="form-control"
                            name="mechanicName"
                            value={
                              form.mechanicName
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Mechanic Mobile
                          </label>
                          <input
                            className="form-control"
                            name="mechanicMobile"
                            value={
                              form.mechanicMobile
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    REPLACEMENT BUS
                ========================================= */}
                {form.routeName && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Route Continuity / Replacement Bus
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="alert alert-warning">
                        <strong>
                          Route:
                        </strong>{" "}
                        {
                          form.routeName
                        }
                        <br />
                        <strong>
                          Original Bus:
                        </strong>{" "}
                        {
                          form.vehicleNumber
                        }
                        <br />
                        If this bus goes under maintenance,
                        select a temporary replacement bus below.
                      </div>
                      <div className="row gutters">
                        <div className="col-md-4">
                          <div className="form-group">
                            <label>
                              Temporary / Replacement Bus
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.replacementVehicleId
                              }
                              onChange={
                                e =>
                                  handleReplacementChange(
                                    e.target.value
                                  )
                              }
                            >
                              <option value="">
                                Select Replacement Bus
                              </option>
                              {getReplacementVehicles(
                                form.vehicleId,
                                form.collegeId
                              ).map(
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
                        <div className="col-md-4">
                          <div className="form-group">
                            <label>
                              Alternate / Standby Bus
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.alternateVehicleId
                              }
                              onChange={
                                e =>
                                  handleAlternateChange(
                                    e.target.value
                                  )
                              }
                            >
                              <option value="">
                                Optional Alternate Bus
                              </option>
                              {getReplacementVehicles(
                                form.vehicleId,
                                form.collegeId
                              )
                                .filter(
                                  vehicle =>
                                    vehicle.id !==
                                    form.replacementVehicleId
                                )
                                .map(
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
                        <div className="col-md-2">
                          <div className="form-group">
                            <label>
                              From Date
                            </label>
                            <input
                              type="date"
                              className="form-control"
                              name="replacementFrom"
                              value={
                                form.replacementFrom
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                        </div>
                        <div className="col-md-2">
                          <div className="form-group">
                            <label>
                              To Date
                            </label>
                            <input
                              type="date"
                              className="form-control"
                              name="replacementTo"
                              value={
                                form.replacementTo
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                        </div>
                      </div>
                      {form.replacementVehicleId && (
                        <div className="alert alert-info mb-0">
                          <strong>
                            Temporary Route Arrangement:
                          </strong>
                          <br />
                          {
                            form.vehicleNumber
                          }
                          {" → Under Maintenance"}
                          <br />
                          <strong>
                            Route:
                          </strong>{" "}
                          {
                            form.routeName
                          }
                          <br />
                          <strong>
                            Currently Running Bus:
                          </strong>{" "}
                          {
                            form.replacementBusNumber
                          }
                          {form.alternateBusNumber && (
                            <>
                              <br />
                              <strong>
                                Alternate:
                              </strong>{" "}
                              {
                                form.alternateBusNumber
                              }
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {/* =========================================
                    COMPLETION & BILL
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Completion & Final Bill
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Completion Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="completionDate"
                            value={
                              form.completionDate
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Actual Cost
                          </label>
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
                              name="actualCost"
                              value={
                                form.actualCost
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Next Service Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="nextServiceDate"
                            value={
                              form.nextServiceDate
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Bill Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="billDate"
                            value={
                              form.billDate
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Bill / Invoice Number
                          </label>
                          <input
                            className="form-control"
                            name="billNumber"
                            value={
                              form.billNumber
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-8">
                        <div className="form-group">
                          <label>
                            Attach Repair Bill
                          </label>
                          <input
                            type="file"
                            className="form-control"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            onChange={
                              e =>
                                handleBillFile(
                                  e.target.files?.[0] ||
                                  null
                                )
                            }
                          />
                          {form.billFileName && (
                            <small className="text-muted">
                              Current:{" "}
                              {
                                form.billFileName
                              }
                            </small>
                          )}
                        </div>
                      </div>
                      {form.billURL && (
                        <div className="col-12">
                          {canDownload ? (
                            <button
                              type="button"
                              className="btn btn-info btn-sm"
                              onClick={() =>
                                openBill(
                                  editingRecord || {
                                    ...form,
                                    collegeId:
                                      form.collegeId
                                  }
                                )
                              }
                            >
                              View Existing Bill
                            </button>
                          ) : (
                            <small className="text-muted">
                              Download permission is required to open the existing bill.
                            </small>
                          )}
                        </div>
                      )}
                    </div>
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
                        className="form-control"
                        rows="3"
                        name="remarks"
                        value={
                          form.remarks
                        }
                        onChange={
                          handleChange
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
                    setShowFormModal(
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
                      : editingRecord
                        ? "Update Maintenance"
                        : "Save Maintenance"
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          VIEW MODAL
      =================================================== */}
      {viewRecord && (
        <div
          className="modal fade show d-block"
          style={{
            background:
              "#00000080",
            position:
              "fixed",
            inset:
              0,
            overflow:
              "hidden",
            padding:
              "10px 0",
            zIndex:
              1050
          }}
        >
          <div
            className="modal-dialog modal-xl"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "1100px",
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
                  Maintenance Details -{" "}
                  {
                    viewRecord.vehicleNumber
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewRecord(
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
                <div className="row gutters">
                  <div className="col-md-3">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Original Bus
                        </small>
                        <h6>
                          {
                            viewRecord.vehicleNumber
                          }
                        </h6>
                      </div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Route
                        </small>
                        <h6>
                          {
                            viewRecord.routeName ||
                            "-"
                          }
                        </h6>
                      </div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Replacement Bus
                        </small>
                        <h6>
                          {
                            viewRecord.replacementBusNumber ||
                            "-"
                          }
                        </h6>
                      </div>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Status
                        </small>
                        <div className="mt-2">
                          {
                            renderStatus(
                              viewRecord.status
                            )
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    FAULT
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Fault Details
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <strong>
                          Fault Area
                        </strong>
                        <br />
                        {
                          viewRecord.faultArea ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Fault Type
                        </strong>
                        <br />
                        {
                          viewRecord.faultType ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Priority
                        </strong>
                        <br />
                        {
                          renderPriority(
                            viewRecord.priority
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Reported Date
                        </strong>
                        <br />
                        {
                          formatDate(
                            viewRecord.reportedDate
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Reported By
                        </strong>
                        <br />
                        {
                          viewRecord.reportedBy ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Odometer
                        </strong>
                        <br />
                        {
                          viewRecord.odometer ||
                          0
                        } KM
                      </div>
                      <div className="col-12">
                        <strong>
                          Problem
                        </strong>
                        <br />
                        {
                          viewRecord.faultDescription ||
                          "-"
                        }
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    SERVICE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Service Details
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <strong>
                          Service Type
                        </strong>
                        <br />
                        {
                          viewRecord.serviceType ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Service Centre
                        </strong>
                        <br />
                        {
                          viewRecord.serviceCenter ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Mechanic
                        </strong>
                        <br />
                        {
                          viewRecord.mechanicName ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Estimated Cost
                        </strong>
                        <br />
                        ₹
                        {
                          money(
                            viewRecord.estimatedCost
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Actual Cost
                        </strong>
                        <br />
                        ₹
                        {
                          money(
                            viewRecord.actualCost
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Completion Date
                        </strong>
                        <br />
                        {
                          formatDate(
                            viewRecord.completionDate
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Next Service
                        </strong>
                        <br />
                        {
                          formatDate(
                            viewRecord.nextServiceDate
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Bill Number
                        </strong>
                        <br />
                        {
                          viewRecord.billNumber ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Bill
                        </strong>
                        <br />
                        {viewRecord.billURL ? (
                          canDownload ? (
                            <button
                              type="button"
                              className="btn btn-info btn-sm"
                              onClick={() =>
                                openBill(
                                  viewRecord
                                )
                              }
                            >
                              View Bill
                            </button>
                          ) : (
                            <span className="text-muted small">
                              Download permission required
                            </span>
                          )
                        ) : (
                          "-"
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    REPLACEMENT
                ========================================= */}
                {viewRecord.routeName && (
                  <div className="card">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Replacement Vehicle Arrangement
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row">
                        <div className="col-md-4 mb-3">
                          <strong>
                            Route
                          </strong>
                          <br />
                          {
                            viewRecord.routeName
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Original Bus
                          </strong>
                          <br />
                          {
                            viewRecord.vehicleNumber
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Temporary Bus
                          </strong>
                          <br />
                          {
                            viewRecord.replacementBusNumber ||
                            "Not Assigned"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Alternate Bus
                          </strong>
                          <br />
                          {
                            viewRecord.alternateBusNumber ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Replacement From
                          </strong>
                          <br />
                          {
                            formatDate(
                              viewRecord.replacementFrom
                            )
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Replacement To
                          </strong>
                          <br />
                          {
                            viewRecord.replacementTo
                              ? formatDate(
                                  viewRecord.replacementTo
                                )
                              : "Open"
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                {canManageMaintenance && canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const item =
                        viewRecord;
                      setViewRecord(
                        null
                      );
                      openEditModal(
                        item
                      );
                    }}
                  >
                    Edit Maintenance
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setViewRecord(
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
    </div>
  );
};
export default Maintanance;
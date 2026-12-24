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
  const roleValue =
    typeof value === "object"
      ? value?.value ||
        value?.name ||
        value?.label ||
        ""
      : value;
  return String(roleValue || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
};
const normalizeText = value => {
  return String(value || "")
    .trim()
    .toLowerCase();
};
const unique = values =>
  Array.from(
    new Set(
      (values || [])
        .filter(Boolean)
        .map(value =>
          String(value).trim()
        )
        .filter(Boolean)
    )
  );
const todayText = () => {
  return new Date()
    .toISOString()
    .split("T")[0];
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
const isDateActive = (
  fromDate,
  toDate,
  compareDate = todayText()
) => {
  if (
    fromDate &&
    fromDate > compareDate
  ) {
    return false;
  }
  if (
    toDate &&
    toDate < compareDate
  ) {
    return false;
  }
  return true;
};
const dateRangesOverlap = (
  startA,
  endA,
  startB,
  endB
) => {
  const aStart =
    startA || "0000-01-01";
  const aEnd =
    endA || "9999-12-31";
  const bStart =
    startB || "0000-01-01";
  const bEnd =
    endB || "9999-12-31";
  return (
    aStart <= bEnd &&
    bStart <= aEnd
  );
};
/* =========================================================
   OPTIONS
========================================================= */
const assignmentTypes = [
  {
    value: "regular",
    label: "Regular Route"
  },
  {
    value: "temporary",
    label: "Temporary / Replacement"
  },
  {
    value: "event",
    label: "Event"
  },
  {
    value: "special",
    label: "Special Duty / Other"
  }
];
const assignmentStatuses = [
  {
    value: "active",
    label: "Active"
  },
  {
    value: "scheduled",
    label: "Scheduled"
  },
  {
    value: "completed",
    label: "Completed"
  },
  {
    value: "inactive",
    label: "Inactive"
  },
  {
    value: "cancelled",
    label: "Cancelled"
  }
];
/* =========================================================
   INITIAL ASSIGNMENT
========================================================= */
const initialAssignmentForm = (
  collegeId = ""
) => ({
  collegeId,
  assignmentType:
    "regular",
  vehicleId:
    "",
  busNumber:
    "",
  registrationNumber:
    "",
  alternateVehicleId:
    "",
  alternateBusNumber:
    "",
  routeId:
    "",
  routeName:
    "",
  routeCode:
    "",
  startArea:
    "",
  endArea:
    "",
  distanceKm:
    "",
  pickupTime:
    "",
  collegeArrivalTime:
    "",
  eveningDepartureTime:
    "",
  dropTime:
    "",
  replacementForVehicleId:
    "",
  replacementForBusNumber:
    "",
  maintenanceId:
    "",
  eventName:
    "",
  eventLocation:
    "",
  eventDate:
    todayText(),
  eventStartTime:
    "",
  eventEndTime:
    "",
  eventContact:
    "",
  eventPurpose:
    "",
  specialPurpose:
    "",
  specialDestination:
    "",
  fromDate:
    todayText(),
  toDate:
    "",
  status:
    "active",
  remarks:
    ""
});
/* =========================================================
   INITIAL ROUTE
========================================================= */
const initialRouteForm = (
  collegeId = ""
) => ({
  collegeId,
  routeCode:
    "",
  routeName:
    "",
  startArea:
    "",
  endArea:
    "",
  distanceKm:
    "",
  pickupTime:
    "",
  collegeArrivalTime:
    "",
  eveningDepartureTime:
    "",
  dropTime:
    "",
  stopsText:
    "",
  status:
    "active",
  remarks:
    ""
});
/* =========================================================
   COMPONENT
========================================================= */
export const AssignVehicle = () => {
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
    canExport
  } = permissionData;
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
  const isFacultyRole =
    activeRoleKey ===
      "faculty" ||
    activeRoleKey ===
      "teacher" ||
    activeRoleKey ===
      "assistantprofessor" ||
    activeRoleKey ===
      "professor";
  const isSelfServiceRole =
    isStudentRole ||
    isFacultyRole;
  /*
   * Assign Vehicle is an administrative transport module.
   * Student / Faculty selected roles are read-only and, when
   * View is permitted, receive only assignments linked to
   * their own transport allotment.
   */
  const canManageAssignments =
    !isSelfServiceRole;
  /* =======================================================
     CURRENT USER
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
    routes,
    setRoutes
  ] = useState([]);
  const [
    drivers,
    setDrivers
  ] = useState([]);
  const [
    driverAssignments,
    setDriverAssignments
  ] = useState([]);
  const [
    maintenanceRecords,
    setMaintenanceRecords
  ] = useState([]);
  /* =======================================================
     VEHICLE ASSIGNMENTS
  ======================================================= */
  const [
    assignments,
    setAssignments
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
    assignmentType:
      "",
    vehicleId:
      "",
    routeId:
      "",
    status:
      "",
    search:
      ""
  });
  /* =======================================================
     ASSIGNMENT MODAL
  ======================================================= */
  const [
    showFormModal,
    setShowFormModal
  ] = useState(false);
  const [
    editingAssignment,
    setEditingAssignment
  ] = useState(null);
  const [
    form,
    setForm
  ] = useState(
    initialAssignmentForm()
  );
  /* =======================================================
     ROUTE MODAL
  ======================================================= */
  const [
    showRouteModal,
    setShowRouteModal
  ] = useState(false);
  const [
    routeForm,
    setRouteForm
  ] = useState(
    initialRouteForm()
  );
  /* =======================================================
     VIEW
  ======================================================= */
  const [
    viewAssignment,
    setViewAssignment
  ] = useState(null);
  /* =======================================================
     PAGE STATE
  ======================================================= */
  const [
    pageLoading,
    setPageLoading
  ] = useState(false);
  const [
    saving,
    setSaving
  ] = useState(false);
  /* =======================================================
     CURRENT ERP USER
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
              if (!snapshot.empty) {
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
            setScopeError(
              "Unable to determine logged-in ERP user's college."
            );
            setCurrentERPUser(
              null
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
     ROLE / COLLEGE SCOPE
  ======================================================= */
  const clearRoleScopedState = () => {
    setScopedCollegeId("");
    setColleges([]);
    setVehicles([]);
    setRoutes([]);
    setDrivers([]);
    setDriverAssignments([]);
    setMaintenanceRecords([]);
    setAssignments([]);
    setFilters({
      collegeId:
        "",
      assignmentType:
        "",
      vehicleId:
        "",
      routeId:
        "",
      status:
        "",
      search:
        ""
    });
    setForm(
      initialAssignmentForm()
    );
    setRouteForm(
      initialRouteForm()
    );
    setEditingAssignment(null);
    setViewAssignment(null);
    setShowFormModal(false);
    setShowRouteModal(false);
  };
  const resolveOwnCollege =
    async () => {
      const key =
        currentUserCollegeKey;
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
          "Direct college lookup warning:",
          error
        );
      }
      for (const field of [
        "collegeId",
        "collegeCode",
        "code",
        "name",
        "collegeName"
      ]) {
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
        collegeId &&
        String(collegeId) ===
          String(currentUserCollegeId)
      );
    };
  const canAccessAssignment =
    item => {
      if (!item) {
        return false;
      }
      if (isSuperAdmin) {
        return true;
      }
      return canAccessCollege(
        item.collegeId
      );
    };
  const initializeRoleScope =
    async () => {
      clearRoleScopedState();
      if (!canView) {
        return;
      }
      if (!currentERPUser) {
        setScopeError(
          "ERP user profile not found for the logged-in account."
        );
        return;
      }
      setScopeError("");
      try {
        setPageLoading(true);
        if (isSuperAdmin) {
          setScopedCollegeId("");
          await loadMasterData(
            ""
          );
          return;
        }
        const ownCollege =
          await resolveOwnCollege();
        if (!ownCollege) {
          setScopedCollegeId("");
          setColleges([]);
          setScopeError(
            "No valid college is assigned to your ERP user account."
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
              ownCollege.id
          })
        );
        setForm(
          initialAssignmentForm(
            ownCollege.id
          )
        );
        setRouteForm(
          initialRouteForm(
            ownCollege.id
          )
        );
        await loadMasterData(
          ownCollege.id,
          ownCollege
        );
      } catch (error) {
        console.error(
          "Assign Vehicle role scope error:",
          error
        );
        setScopeError(
          error.message ||
          "Unable to prepare Assign Vehicle access."
        );
      } finally {
        setPageLoading(false);
      }
    };
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }
    initializeRoleScope();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    currentERPUser?.id
  ]);
  useEffect(() => {
    if (
      showFormModal &&
      (
        !canManageAssignments ||
        (
          editingAssignment
            ? !canEdit
            : !canAdd
        )
      )
    ) {
      setShowFormModal(false);
      setEditingAssignment(null);
    }
    if (
      showRouteModal &&
      (
        !canManageAssignments ||
        !canAdd
      )
    ) {
      setShowRouteModal(false);
    }
  }, [
    canAdd,
    canEdit,
    canManageAssignments,
    showFormModal,
    showRouteModal,
    editingAssignment
  ]);
  /* =======================================================
     LOAD MASTER DATA
  ======================================================= */
  const loadMasterData =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId,
      resolvedCollege =
        null
    ) => {
      try {
        setPageLoading(
          true
        );
        await Promise.all([
          fetchColleges(
            collegeIdOverride,
            resolvedCollege
          ),
          fetchVehicles(
            collegeIdOverride
          ),
          fetchRoutes(
            collegeIdOverride
          ),
          fetchDrivers(
            collegeIdOverride
          ),
          fetchDriverAssignments(
            collegeIdOverride
          ),
          fetchMaintenance(
            collegeIdOverride
          )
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
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId,
      resolvedCollege =
        null
    ) => {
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
            (a, b) =>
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
          return data;
        }
        if (!collegeIdOverride) {
          setColleges([]);
          return [];
        }
        if (
          resolvedCollege &&
          resolvedCollege.id ===
            collegeIdOverride
        ) {
          setColleges([
            resolvedCollege
          ]);
          return [
            resolvedCollege
          ];
        }
        const direct =
          await getDoc(
            doc(
              db,
              "colleges",
              collegeIdOverride
            )
          );
        if (direct.exists()) {
          const data = {
            id:
              direct.id,
            ...direct.data()
          };
          setColleges([data]);
          return [data];
        }
        setColleges([]);
        return [];
      } catch (error) {
        console.error(
          "College Error:",
          error
        );
        setColleges([]);
        return [];
      }
    };
  /* =======================================================
     VEHICLES
  ======================================================= */
  const fetchVehicles =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId
    ) => {
      try {
        if (isSelfServiceRole) {
          setVehicles([]);
          return [];
        }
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
          if (!collegeIdOverride) {
            setVehicles([]);
            return [];
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_vehicles"
                ),
                where(
                  "collegeId",
                  "==",
                  collegeIdOverride
                )
              )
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
          (a, b) =>
            String(
              a.vehicleNumber || ""
            ).localeCompare(
              String(
                b.vehicleNumber || ""
              ),
              undefined,
              { numeric: true }
            )
        );
        setVehicles(data);
        return data;
      } catch (error) {
        console.error(
          "VEHICLES Error:",
          error
        );
        setVehicles([]);
        return [];
      }
    };
  /* =======================================================
     ROUTES
  ======================================================= */
  const fetchRoutes =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId
    ) => {
      try {
        if (isSelfServiceRole) {
          setRoutes([]);
          return [];
        }
        let snapshot;
        if (isSuperAdmin) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_routes"
              )
            );
        } else {
          if (!collegeIdOverride) {
            setRoutes([]);
            return [];
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_routes"
                ),
                where(
                  "collegeId",
                  "==",
                  collegeIdOverride
                )
              )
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
          (a, b) =>
            String(
              a.routeName || ""
            ).localeCompare(
              String(
                b.routeName || ""
              )
            )
        );
        setRoutes(data);
        return data;
      } catch (error) {
        console.error(
          "ROUTES Error:",
          error
        );
        setRoutes([]);
        return [];
      }
    };
  /* =======================================================
     DRIVERS
  ======================================================= */
  const fetchDrivers =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId
    ) => {
      try {
        if (isSelfServiceRole) {
          setDrivers([]);
          return [];
        }
        let snapshot;
        if (isSuperAdmin) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_drivers"
              )
            );
        } else {
          if (!collegeIdOverride) {
            setDrivers([]);
            return [];
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_drivers"
                ),
                where(
                  "collegeId",
                  "==",
                  collegeIdOverride
                )
              )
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
        setDrivers(data);
        return data;
      } catch (error) {
        console.error(
          "DRIVERS Error:",
          error
        );
        setDrivers([]);
        return [];
      }
    };
  /* =======================================================
     DRIVER ASSIGNMENTS
  ======================================================= */
  const fetchDriverAssignments =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId
    ) => {
      try {
        if (isSelfServiceRole) {
          setDriverAssignments([]);
          return [];
        }
        let snapshot;
        if (isSuperAdmin) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_driver_assignments"
              )
            );
        } else {
          if (!collegeIdOverride) {
            setDriverAssignments([]);
            return [];
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_driver_assignments"
                ),
                where(
                  "collegeId",
                  "==",
                  collegeIdOverride
                )
              )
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
        setDriverAssignments(data);
        return data;
      } catch (error) {
        console.error(
          "DRIVER ASSIGNMENTS Error:",
          error
        );
        setDriverAssignments([]);
        return [];
      }
    };
  /* =======================================================
     MAINTENANCE
  ======================================================= */
  const fetchMaintenance =
    async (
      collegeIdOverride =
        isSuperAdmin
          ? ""
          : currentUserCollegeId
    ) => {
      try {
        if (isSelfServiceRole) {
          setMaintenanceRecords([]);
          return [];
        }
        let snapshot;
        if (isSuperAdmin) {
          snapshot =
            await getDocs(
              collection(
                db,
                "transport_maintenance"
              )
            );
        } else {
          if (!collegeIdOverride) {
            setMaintenanceRecords([]);
            return [];
          }
          snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_maintenance"
                ),
                where(
                  "collegeId",
                  "==",
                  collegeIdOverride
                )
              )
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
        setMaintenanceRecords(data);
        return data;
      } catch (error) {
        console.error(
          "MAINTENANCE Error:",
          error
        );
        setMaintenanceRecords([]);
        return [];
      }
    };
  /* =======================================================
     SELF-SERVICE ASSIGNMENT CONTEXT
  ======================================================= */
  const loadSelfServiceAssignments =
    async ownAllotments => {
      if (!isSelfServiceRole) {
        return;
      }
      const assignmentIds =
        unique(
          ownAllotments.map(
            item =>
              item.vehicleAssignmentId
          )
        );
      const routeIds =
        unique(
          ownAllotments.map(
            item =>
              item.routeId
          )
        );
      try {
        const directSnapshots =
          await Promise.all(
            assignmentIds.map(
              id =>
                getDoc(
                  doc(
                    db,
                    "transport_vehicle_assignments",
                    id
                  )
                )
            )
          );
        let data =
          directSnapshots
            .filter(
              snapshot =>
                snapshot.exists()
            )
            .map(
              snapshot => ({
                id:
                  snapshot.id,
                ...snapshot.data()
              })
            )
            .filter(
              canAccessAssignment
            );
        /*
         * Include route-level regular / temporary assignments so
         * a Student / Faculty sees the bus currently running on
         * their own allotted route when a replacement is active.
         */
        for (const routeId of routeIds) {
          try {
            const snapshot =
              await getDocs(
                query(
                  collection(
                    db,
                    "transport_vehicle_assignments"
                  ),
                  where(
                    "routeId",
                    "==",
                    routeId
                  ),
                  where(
                    "collegeId",
                    "==",
                    currentUserCollegeId
                  )
                )
              );
            snapshot.docs.forEach(
              item => {
                const record = {
                  id:
                    item.id,
                  ...item.data()
                };
                if (
                  canAccessAssignment(
                    record
                  ) &&
                  [
                    "regular",
                    "temporary",
                    "replacement"
                  ].includes(
                    normalizeText(
                      record.assignmentType
                    )
                  ) &&
                  !data.some(
                    existing =>
                      existing.id ===
                      record.id
                  )
                ) {
                  data.push(record);
                }
              }
            );
          } catch (error) {
            console.warn(
              "Self-service route assignment warning:",
              error
            );
          }
        }
        data.sort(
          (a, b) =>
            String(
              b.fromDate || ""
            ).localeCompare(
              String(
                a.fromDate || ""
              )
            )
        );
        setAssignments(data);
        const vehicleIds =
          unique(
            data.flatMap(
              item => [
                item.vehicleId,
                item.alternateVehicleId,
                item.replacementForVehicleId
              ]
            )
          );
        const [
          vehicleSnapshots,
          routeSnapshots
        ] = await Promise.all([
          Promise.all(
            vehicleIds.map(
              id =>
                getDoc(
                  doc(
                    db,
                    "transport_vehicles",
                    id
                  )
                )
            )
          ),
          Promise.all(
            routeIds.map(
              id =>
                getDoc(
                  doc(
                    db,
                    "transport_routes",
                    id
                  )
                )
            )
          )
        ]);
        setVehicles(
          vehicleSnapshots
            .filter(
              snapshot =>
                snapshot.exists()
            )
            .map(
              snapshot => ({
                id:
                  snapshot.id,
                ...snapshot.data()
              })
            )
            .filter(
              item =>
                canAccessCollege(
                  item.collegeId
                )
            )
        );
        setRoutes(
          routeSnapshots
            .filter(
              snapshot =>
                snapshot.exists()
            )
            .map(
              snapshot => ({
                id:
                  snapshot.id,
                ...snapshot.data()
              })
            )
            .filter(
              item =>
                canAccessCollege(
                  item.collegeId
                )
            )
        );
      } catch (error) {
        console.warn(
          "Self-service assignment context warning:",
          error
        );
        setAssignments([]);
        setVehicles([]);
        setRoutes([]);
      }
    };
  /* =======================================================
     REALTIME VEHICLE ASSIGNMENTS
  ======================================================= */
  useEffect(() => {
    if (
      !canView ||
      currentUserLoading
    ) {
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setAssignments([]);
      return;
    }
    let source;
    if (isSuperAdmin) {
      source =
        collection(
          db,
          "transport_vehicle_assignments"
        );
    } else if (isSelfServiceRole) {
      if (!currentERPUser?.id) {
        setAssignments([]);
        return;
      }
      source =
        query(
          collection(
            db,
            "transport_allotments"
          ),
          where(
            "userId",
            "==",
            currentERPUser.id
          ),
          where(
            "collegeId",
            "==",
            currentUserCollegeId
          )
        );
    } else {
      source =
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
        );
    }
    const unsubscribe =
      onSnapshot(
        source,
        snapshot => {
          if (isSelfServiceRole) {
            const ownAllotments =
              snapshot.docs.map(
                item => ({
                  id:
                    item.id,
                  ...item.data()
                })
              );
            loadSelfServiceAssignments(
              ownAllotments
            );
            return;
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
                canAccessAssignment
              )
              .sort(
                (a, b) =>
                  String(
                    b.fromDate || ""
                  ).localeCompare(
                    String(
                      a.fromDate || ""
                    )
                  )
              );
          setAssignments(data);
        },
        error => {
          console.error(
            "Assignment Listener Error:",
            error
          );
          setAssignments([]);
        }
      );
    return () => {
      unsubscribe();
    };
  }, [
    canView,
    isSuperAdmin,
    isSelfServiceRole,
    currentUserCollegeId,
    currentERPUser?.id,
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
  const routeMap =
    useMemo(
      () =>
        Object.fromEntries(
          routes.map(
            item => [
              item.id,
              item
            ]
          )
        ),
      [
        routes
      ]
    );
  const driverMap =
    useMemo(
      () =>
        Object.fromEntries(
          drivers.map(
            item => [
              item.id,
              item
            ]
          )
        ),
      [
        drivers
      ]
    );
  /* =======================================================
     DRIVER FOR VEHICLE
  ======================================================= */
  const getDriverForVehicle =
    (
      vehicleId,
      compareDate = todayText()
    ) => {
      if (!vehicleId) {
        return null;
      }
      const assignment =
        driverAssignments
          .filter(
            item => {
              if (
                item.vehicleId !==
                vehicleId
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
              return isDateActive(
                item.fromDate,
                item.toDate,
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
                b.fromDate || ""
              ).localeCompare(
                String(
                  a.fromDate || ""
                )
              )
          )[0];
      if (!assignment) {
        return null;
      }
      return {
        assignment,
        driver:
          driverMap[
            assignment.driverId
          ] ||
          null
      };
    };
  /* =======================================================
     REGULAR ROUTE ASSIGNMENT
  ======================================================= */
  const getRegularRouteAssignment =
    (
      routeId,
      compareDate = todayText(),
      excludeId = ""
    ) => {
      if (!routeId) {
        return null;
      }
      return (
        assignments.find(
          item => {
            if (
              item.id ===
              excludeId
            ) {
              return false;
            }
            if (
              item.routeId !==
              routeId
            ) {
              return false;
            }
            const type =
              normalizeText(
                item.assignmentType
              );
            if (
              ![
                "regular",
                "route",
                "permanent"
              ].includes(
                type
              )
            ) {
              return false;
            }
            if (
              [
                "cancelled",
                "inactive",
                "completed"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return isDateActive(
              item.fromDate,
              item.toDate,
              compareDate
            );
          }
        ) ||
        null
      );
    };
  /* =======================================================
     CURRENT TEMPORARY ASSIGNMENT
  ======================================================= */
  const getTemporaryRouteAssignment =
    (
      routeId,
      compareDate = todayText(),
      excludeId = ""
    ) => {
      return (
        assignments.find(
          item => {
            if (
              item.id ===
              excludeId
            ) {
              return false;
            }
            if (
              item.routeId !==
              routeId
            ) {
              return false;
            }
            const type =
              normalizeText(
                item.assignmentType
              );
            if (
              ![
                "temporary",
                "replacement"
              ].includes(
                type
              )
            ) {
              return false;
            }
            if (
              [
                "cancelled",
                "inactive",
                "completed"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return isDateActive(
              item.fromDate,
              item.toDate,
              compareDate
            );
          }
        ) ||
        null
      );
    };
  /* =======================================================
     RESOLVE CURRENT BUS FOR ROUTE
  ======================================================= */
  const getRunningVehicleForRoute =
    (
      routeId,
      compareDate = todayText()
    ) => {
      const temporary =
        getTemporaryRouteAssignment(
          routeId,
          compareDate
        );
      if (temporary) {
        return {
          type:
            "temporary",
          assignment:
            temporary,
          vehicle:
            vehicleMap[
              temporary.vehicleId
            ] ||
            null
        };
      }
      const regular =
        getRegularRouteAssignment(
          routeId,
          compareDate
        );
      if (regular) {
        return {
          type:
            "regular",
          assignment:
            regular,
          vehicle:
            vehicleMap[
              regular.vehicleId
            ] ||
            null
        };
      }
      return null;
    };
  /* =======================================================
     ACTIVE MAINTENANCE RECORDS
  ======================================================= */
  const activeMaintenance =
    useMemo(
      () =>
        maintenanceRecords.filter(
          item =>
            [
              "sent_for_repair",
              "under_maintenance"
            ].includes(
              item.status
            )
        ),
      [
        maintenanceRecords
      ]
    );
  /* =======================================================
     SELECTABLE VEHICLES
  ======================================================= */
  const collegeVehicles =
    useMemo(
      () =>
        vehicles.filter(
          vehicle =>
            !form.collegeId ||
            vehicle.collegeId ===
              form.collegeId
        ),
      [
        vehicles,
        form.collegeId
      ]
    );
  /* =======================================================
     ROUTES FOR COLLEGE
  ======================================================= */
  const collegeRoutes =
    useMemo(
      () =>
        routes.filter(
          route =>
            !form.collegeId ||
            !route.collegeId ||
            route.collegeId ===
              form.collegeId
        ),
      [
        routes,
        form.collegeId
      ]
    );
  /* =======================================================
     VEHICLE AVAILABILITY
  ======================================================= */
  const vehicleIsOperational =
    vehicle => {
      if (!vehicle) {
        return false;
      }
      return ![
        "under_maintenance",
        "out_of_service",
        "inactive"
      ].includes(
        vehicle.status
      );
    };
  /* =======================================================
     VEHICLE CONFLICT
  ======================================================= */
  const getVehicleConflict =
    (
      vehicleId,
      fromDate,
      toDate,
      excludeAssignmentId = ""
    ) => {
      if (!vehicleId) {
        return null;
      }
      return (
        assignments.find(
          item => {
            if (
              item.id ===
              excludeAssignmentId
            ) {
              return false;
            }
            if (
              item.vehicleId !==
              vehicleId
            ) {
              return false;
            }
            if (
              [
                "inactive",
                "cancelled",
                "completed"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return dateRangesOverlap(
              item.fromDate,
              item.toDate,
              fromDate,
              toDate
            );
          }
        ) ||
        null
      );
    };
  /* =======================================================
     ALTERNATE CONFLICT
  ======================================================= */
  const getAlternateConflict =
    (
      vehicleId,
      fromDate,
      toDate,
      excludeAssignmentId = ""
    ) => {
      if (!vehicleId) {
        return null;
      }
      const primaryConflict =
        getVehicleConflict(
          vehicleId,
          fromDate,
          toDate,
          excludeAssignmentId
        );
      if (primaryConflict) {
        return primaryConflict;
      }
      return (
        assignments.find(
          item => {
            if (
              item.id ===
              excludeAssignmentId
            ) {
              return false;
            }
            if (
              item.alternateVehicleId !==
              vehicleId
            ) {
              return false;
            }
            if (
              [
                "inactive",
                "cancelled",
                "completed"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return dateRangesOverlap(
              item.fromDate,
              item.toDate,
              fromDate,
              toDate
            );
          }
        ) ||
        null
      );
    };
  /* =======================================================
     FILTERED ASSIGNMENTS
  ======================================================= */
  const filteredAssignments =
    useMemo(() => {
      const search =
        normalizeText(
          filters.search
        );
      return assignments.filter(
        item => {
          if (!canAccessAssignment(item)) {
            return false;
          }
          const collegeMatch =
            !filters.collegeId ||
            item.collegeId ===
              filters.collegeId;
          const typeMatch =
            !filters.assignmentType ||
            item.assignmentType ===
              filters.assignmentType;
          const vehicleMatch =
            !filters.vehicleId ||
            item.vehicleId ===
              filters.vehicleId;
          const routeMatch =
            !filters.routeId ||
            item.routeId ===
              filters.routeId;
          const statusMatch =
            !filters.status ||
            item.status ===
              filters.status;
          const searchable =
            [
              item.busNumber,
              item.registrationNumber,
              item.alternateBusNumber,
              item.routeName,
              item.startArea,
              item.endArea,
              item.eventName,
              item.eventLocation,
              item.eventPurpose,
              item.specialPurpose,
              item.specialDestination,
              item.replacementForBusNumber,
              item.driverName,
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
            typeMatch &&
            vehicleMatch &&
            routeMatch &&
            statusMatch &&
            searchMatch
          );
        }
      );
    }, [
      assignments,
      filters
    ]);
  /* =======================================================
     DASHBOARD
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let regular =
        0;
      let temporary =
        0;
      let events =
        0;
      let special =
        0;
      let active =
        0;
      let alternate =
        0;
      filteredAssignments.forEach(
        item => {
          if (
            item.assignmentType ===
            "regular"
          ) {
            regular +=
              1;
          }
          if (
            item.assignmentType ===
            "temporary"
          ) {
            temporary +=
              1;
          }
          if (
            item.assignmentType ===
            "event"
          ) {
            events +=
              1;
          }
          if (
            item.assignmentType ===
            "special"
          ) {
            special +=
              1;
          }
          if (
            item.status ===
            "active"
          ) {
            active +=
              1;
          }
          if (
            item.alternateVehicleId
          ) {
            alternate +=
              1;
          }
        }
      );
      return {
        total:
          filteredAssignments.length,
        regular,
        temporary,
        events,
        special,
        active,
        alternate
      };
    }, [
      filteredAssignments
    ]);
  /* =======================================================
     RESET TYPE FIELDS
  ======================================================= */
  const resetTypeSpecificFields =
    (
      previous,
      assignmentType
    ) => {
      return {
        ...previous,
        assignmentType,
        routeId:
          "",
        routeName:
          "",
        routeCode:
          "",
        startArea:
          "",
        endArea:
          "",
        distanceKm:
          "",
        pickupTime:
          "",
        collegeArrivalTime:
          "",
        eveningDepartureTime:
          "",
        dropTime:
          "",
        replacementForVehicleId:
          "",
        replacementForBusNumber:
          "",
        maintenanceId:
          "",
        eventName:
          "",
        eventLocation:
          "",
        eventDate:
          todayText(),
        eventStartTime:
          "",
        eventEndTime:
          "",
        eventContact:
          "",
        eventPurpose:
          "",
        specialPurpose:
          "",
        specialDestination:
          ""
      };
    };
  /* =======================================================
     HANDLE FORM CHANGE
  ======================================================= */
  const handleChange =
    e => {
      const {
        name,
        value
      } =
        e.target;
      if (
        name ===
        "collegeId"
      ) {
        if (!isSuperAdmin) {
          return;
        }
        setForm(
          previous => ({
            ...initialAssignmentForm(
              value
            ),
            assignmentType:
              previous.assignmentType
          })
        );
        return;
      }
      if (
        name ===
        "assignmentType"
      ) {
        setForm(
          previous =>
            resetTypeSpecificFields(
              previous,
              value
            )
        );
        return;
      }
      setForm(
        previous => ({
          ...previous,
          [name]:
            value
        })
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
      setForm(
        previous => ({
          ...previous,
          vehicleId,
          busNumber:
            vehicle?.vehicleNumber ||
            "",
          registrationNumber:
            vehicle?.registrationNumber ||
            ""
        })
      );
    };
  /* =======================================================
     ALTERNATE CHANGE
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
     ROUTE CHANGE
  ======================================================= */
  const handleRouteChange =
    routeId => {
      const route =
        routeMap[
          routeId
        ];
      if (!route) {
        setForm(
          previous => ({
            ...previous,
            routeId:
              "",
            routeName:
              "",
            routeCode:
              "",
            startArea:
              "",
            endArea:
              "",
            distanceKm:
              "",
            pickupTime:
              "",
            collegeArrivalTime:
              "",
            eveningDepartureTime:
              "",
            dropTime:
              "",
            replacementForVehicleId:
              "",
            replacementForBusNumber:
              ""
          })
        );
        return;
      }
      const regularAssignment =
        getRegularRouteAssignment(
          route.id,
          form.fromDate ||
            todayText(),
          editingAssignment?.id ||
            ""
        );
      const regularVehicle =
        vehicleMap[
          regularAssignment?.vehicleId
        ];
      setForm(
        previous => ({
          ...previous,
          routeId:
            route.id,
          routeName:
            route.routeName ||
            route.name ||
            "",
          routeCode:
            route.routeCode ||
            "",
          startArea:
            route.startArea ||
            "",
          endArea:
            route.endArea ||
            "",
          distanceKm:
            route.distanceKm ||
            "",
          pickupTime:
            route.pickupTime ||
            "",
          collegeArrivalTime:
            route.collegeArrivalTime ||
            "",
          eveningDepartureTime:
            route.eveningDepartureTime ||
            "",
          dropTime:
            route.dropTime ||
            "",
          replacementForVehicleId:
            previous.assignmentType ===
              "temporary"
              ? regularAssignment?.vehicleId ||
                ""
              : previous.replacementForVehicleId,
          replacementForBusNumber:
            previous.assignmentType ===
              "temporary"
              ? regularVehicle?.vehicleNumber ||
                regularAssignment?.busNumber ||
                ""
              : previous.replacementForBusNumber
        })
      );
    };
  /* =======================================================
     MAINTENANCE CHANGE
  ======================================================= */
  const handleMaintenanceChange =
    maintenanceId => {
      const maintenance =
        activeMaintenance.find(
          item =>
            item.id ===
            maintenanceId
        );
      if (!maintenance) {
        setForm(
          previous => ({
            ...previous,
            maintenanceId:
              "",
            replacementForVehicleId:
              "",
            replacementForBusNumber:
              ""
          })
        );
        return;
      }
      const route =
        routeMap[
          maintenance.routeId
        ];
      setForm(
        previous => ({
          ...previous,
          maintenanceId:
            maintenance.id,
          routeId:
            maintenance.routeId ||
            "",
          routeName:
            maintenance.routeName ||
            route?.routeName ||
            "",
          routeCode:
            route?.routeCode ||
            "",
          startArea:
            route?.startArea ||
            "",
          endArea:
            route?.endArea ||
            "",
          distanceKm:
            route?.distanceKm ||
            "",
          pickupTime:
            route?.pickupTime ||
            "",
          collegeArrivalTime:
            route?.collegeArrivalTime ||
            "",
          eveningDepartureTime:
            route?.eveningDepartureTime ||
            "",
          dropTime:
            route?.dropTime ||
            "",
          replacementForVehicleId:
            maintenance.vehicleId ||
            "",
          replacementForBusNumber:
            maintenance.vehicleNumber ||
            "",
          fromDate:
            maintenance.replacementFrom ||
            maintenance.reportedDate ||
            previous.fromDate,
          toDate:
            maintenance.replacementTo ||
            previous.toDate
        })
      );
    };
  /* =======================================================
     OPEN ADD
  ======================================================= */
  const openAddModal =
    type => {
      if (
        !canManageAssignments ||
        !canAdd
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to its own vehicle assignment."
            : "You do not have Add permission."
        );
        return;
      }
      const collegeId =
        isSuperAdmin
          ? filters.collegeId ||
            ""
          : currentUserCollegeId;
      const fresh =
        initialAssignmentForm(
          collegeId
        );
      if (type) {
        fresh.assignmentType =
          type;
      }
      setEditingAssignment(
        null
      );
      setForm(
        fresh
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
        !canManageAssignments ||
        !canEdit
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to its own vehicle assignment."
            : "You do not have Edit permission."
        );
        return;
      }
      if (!canAccessAssignment(item)) {
        alert(
          "You cannot edit a vehicle assignment outside your permitted college."
        );
        return;
      }
      setEditingAssignment(
        item
      );
      setForm({
        collegeId:
          item.collegeId ||
          "",
        assignmentType:
          item.assignmentType ||
          "regular",
        vehicleId:
          item.vehicleId ||
          "",
        busNumber:
          item.busNumber ||
          "",
        registrationNumber:
          item.registrationNumber ||
          "",
        alternateVehicleId:
          item.alternateVehicleId ||
          "",
        alternateBusNumber:
          item.alternateBusNumber ||
          "",
        routeId:
          item.routeId ||
          "",
        routeName:
          item.routeName ||
          "",
        routeCode:
          item.routeCode ||
          "",
        startArea:
          item.startArea ||
          "",
        endArea:
          item.endArea ||
          "",
        distanceKm:
          item.distanceKm ||
          "",
        pickupTime:
          item.pickupTime ||
          "",
        collegeArrivalTime:
          item.collegeArrivalTime ||
          "",
        eveningDepartureTime:
          item.eveningDepartureTime ||
          "",
        dropTime:
          item.dropTime ||
          "",
        replacementForVehicleId:
          item.replacementForVehicleId ||
          "",
        replacementForBusNumber:
          item.replacementForBusNumber ||
          "",
        maintenanceId:
          item.maintenanceId ||
          "",
        eventName:
          item.eventName ||
          "",
        eventLocation:
          item.eventLocation ||
          "",
        eventDate:
          item.eventDate ||
          item.fromDate ||
          todayText(),
        eventStartTime:
          item.eventStartTime ||
          "",
        eventEndTime:
          item.eventEndTime ||
          "",
        eventContact:
          item.eventContact ||
          "",
        eventPurpose:
          item.eventPurpose ||
          "",
        specialPurpose:
          item.specialPurpose ||
          "",
        specialDestination:
          item.specialDestination ||
          "",
        fromDate:
          item.fromDate ||
          todayText(),
        toDate:
          item.toDate ||
          "",
        status:
          item.status ||
          "active",
        remarks:
          item.remarks ||
          ""
      });
      setShowFormModal(
        true
      );
    };
  /* =======================================================
     OPEN ROUTE MODAL
  ======================================================= */
  const openRouteModal = () => {
    if (
      !canManageAssignments ||
      !canAdd
    ) {
      alert(
        isSelfServiceRole
          ? "Student / Faculty role has read-only access to vehicle assignments."
          : "You do not have Add permission."
      );
      return;
    }
    const collegeId =
      form.collegeId ||
      (
        isSuperAdmin
          ? filters.collegeId ||
            ""
          : currentUserCollegeId
      );
    setRouteForm(
      initialRouteForm(
        collegeId
      )
    );
    setShowRouteModal(
      true
    );
  };
  /* =======================================================
     ROUTE FIELD CHANGE
  ======================================================= */
  const handleRouteFormChange =
    e => {
      const {
        name,
        value
      } =
        e.target;
      if (
        name ===
          "collegeId" &&
        !isSuperAdmin
      ) {
        return;
      }
      setRouteForm(
        previous => ({
          ...previous,
          [name]:
            value
        })
      );
    };
  /* =======================================================
     SAVE ROUTE
  ======================================================= */
  const saveRoute =
    async e => {
      e.preventDefault();
      if (
        !canManageAssignments ||
        !canAdd
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to vehicle assignments."
            : "You do not have Add permission."
        );
        return;
      }
      if (!routeForm.collegeId) {
        alert(
          "Please select College."
        );
        return;
      }
      if (
        !isSuperAdmin &&
        !canAccessCollege(
          routeForm.collegeId
        )
      ) {
        alert(
          "You cannot create a route outside your permitted college."
        );
        return;
      }
      if (!routeForm.routeName.trim()) {
        alert(
          "Please enter Route Name."
        );
        return;
      }
      if (!routeForm.startArea.trim()) {
        alert(
          "Please enter Starting Area."
        );
        return;
      }
      if (!routeForm.endArea.trim()) {
        alert(
          "Please enter Destination / College."
        );
        return;
      }
      if (
        Number(
          routeForm.distanceKm ||
          0
        ) <=
        0
      ) {
        alert(
          "Please enter valid route distance."
        );
        return;
      }
      const duplicate =
        routes.find(
          route =>
            route.collegeId ===
              routeForm.collegeId &&
            normalizeText(
              route.routeName
            ) ===
              normalizeText(
                routeForm.routeName
              )
        );
      if (duplicate) {
        alert(
          "A route with this name already exists."
        );
        return;
      }
      try {
        setSaving(
          true
        );
        const stops =
          String(
            routeForm.stopsText ||
            ""
          )
            .split(/[\n,]/)
            .map(
              item =>
                item.trim()
            )
            .filter(Boolean);
        const newRoute =
          await addDoc(
            collection(
              db,
              "transport_routes"
            ),
            {
              collegeId:
                routeForm.collegeId,
              routeCode:
                routeForm.routeCode.trim(),
              routeName:
                routeForm.routeName.trim(),
              startArea:
                routeForm.startArea.trim(),
              endArea:
                routeForm.endArea.trim(),
              distanceKm:
                Number(
                  routeForm.distanceKm
                ),
              pickupTime:
                routeForm.pickupTime,
              collegeArrivalTime:
                routeForm.collegeArrivalTime,
              eveningDepartureTime:
                routeForm.eveningDepartureTime,
              dropTime:
                routeForm.dropTime,
              stops,
              status:
                routeForm.status,
              remarks:
                routeForm.remarks.trim(),
              createdBy:
                currentERPUser?.id ||
                auth.currentUser?.uid ||
                "",
              createdAt:
                serverTimestamp(),
              updatedAt:
                serverTimestamp(),
              createdAtText:
                new Date()
                  .toISOString(),
              updatedAtText:
                new Date()
                  .toISOString()
            }
          );
        const createdRoute = {
          id:
            newRoute.id,
          collegeId:
            routeForm.collegeId,
          routeCode:
            routeForm.routeCode.trim(),
          routeName:
            routeForm.routeName.trim(),
          startArea:
            routeForm.startArea.trim(),
          endArea:
            routeForm.endArea.trim(),
          distanceKm:
            Number(
              routeForm.distanceKm
            ),
          pickupTime:
            routeForm.pickupTime,
          collegeArrivalTime:
            routeForm.collegeArrivalTime,
          eveningDepartureTime:
            routeForm.eveningDepartureTime,
          dropTime:
            routeForm.dropTime,
          stops,
          status:
            routeForm.status
        };
        setRoutes(
          previous => [
            ...previous,
            createdRoute
          ]
        );
        setForm(
          previous => ({
            ...previous,
            routeId:
              createdRoute.id,
            routeName:
              createdRoute.routeName,
            routeCode:
              createdRoute.routeCode,
            startArea:
              createdRoute.startArea,
            endArea:
              createdRoute.endArea,
            distanceKm:
              createdRoute.distanceKm,
            pickupTime:
              createdRoute.pickupTime,
            collegeArrivalTime:
              createdRoute.collegeArrivalTime,
            eveningDepartureTime:
              createdRoute.eveningDepartureTime,
            dropTime:
              createdRoute.dropTime
          })
        );
        setShowRouteModal(
          false
        );
        alert(
          "Route created successfully."
        );
      } catch (error) {
        console.error(
          "Route Save Error:",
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
     VALIDATE
  ======================================================= */
  const validateAssignment = () => {
    if (!form.collegeId) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (!form.vehicleId) {
      alert(
        "Please select Primary Vehicle."
      );
      return false;
    }
    const primaryVehicle =
      vehicleMap[
        form.vehicleId
      ];
    if (!primaryVehicle) {
      alert(
        "Selected vehicle could not be found."
      );
      return false;
    }
    if (
      primaryVehicle.collegeId &&
      String(
        primaryVehicle.collegeId
      ) !==
        String(form.collegeId)
    ) {
      alert(
        "Selected vehicle does not belong to the selected college."
      );
      return false;
    }
    if (
      !vehicleIsOperational(
        primaryVehicle
      )
    ) {
      alert(
        `${primaryVehicle.vehicleNumber} is currently ${primaryVehicle.status}. Please select an operational vehicle.`
      );
      return false;
    }
    if (!form.fromDate) {
      alert(
        "Please select From Date."
      );
      return false;
    }
    if (
      form.toDate &&
      form.toDate <
        form.fromDate
    ) {
      alert(
        "To Date cannot be before From Date."
      );
      return false;
    }
    if (
      form.alternateVehicleId &&
      form.alternateVehicleId ===
        form.vehicleId
    ) {
      alert(
        "Primary Vehicle and Alternate Vehicle cannot be the same."
      );
      return false;
    }
    if (
      form.replacementForVehicleId &&
      form.replacementForVehicleId ===
        form.vehicleId
    ) {
      alert(
        "Replacement vehicle cannot be the same as the vehicle being replaced."
      );
      return false;
    }
    /* =====================================================
       REGULAR ROUTE
    ===================================================== */
    if (
      form.assignmentType ===
      "regular"
    ) {
      if (!form.routeId) {
        alert(
          "Please select Route."
        );
        return false;
      }
      const routeConflict =
        assignments.find(
          item => {
            if (
              item.id ===
              editingAssignment?.id
            ) {
              return false;
            }
            if (
              item.routeId !==
              form.routeId
            ) {
              return false;
            }
            if (
              normalizeText(
                item.assignmentType
              ) !==
              "regular"
            ) {
              return false;
            }
            if (
              [
                "completed",
                "cancelled",
                "inactive"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return dateRangesOverlap(
              item.fromDate,
              item.toDate,
              form.fromDate,
              form.toDate
            );
          }
        );
      if (routeConflict) {
        alert(
          `This route already has a regular vehicle assignment.\n\nBus: ${routeConflict.busNumber || "-"}\nFrom: ${routeConflict.fromDate || "-"}\nTo: ${routeConflict.toDate || "Open Ended"}`
        );
        return false;
      }
    }
    /* =====================================================
       TEMPORARY
    ===================================================== */
    if (
      form.assignmentType ===
      "temporary"
    ) {
      if (!form.routeId) {
        alert(
          "Please select Route."
        );
        return false;
      }
      if (
        !form.replacementForVehicleId
      ) {
        alert(
          "Please select or identify the Original Vehicle being replaced."
        );
        return false;
      }
      const tempConflict =
        assignments.find(
          item => {
            if (
              item.id ===
              editingAssignment?.id
            ) {
              return false;
            }
            if (
              item.routeId !==
              form.routeId
            ) {
              return false;
            }
            if (
              normalizeText(
                item.assignmentType
              ) !==
              "temporary"
            ) {
              return false;
            }
            if (
              [
                "completed",
                "cancelled",
                "inactive"
              ].includes(
                normalizeText(
                  item.status
                )
              )
            ) {
              return false;
            }
            return dateRangesOverlap(
              item.fromDate,
              item.toDate,
              form.fromDate,
              form.toDate
            );
          }
        );
      if (tempConflict) {
        alert(
          `A temporary bus is already assigned to this route for the selected period.\n\nBus: ${tempConflict.busNumber || "-"}`
        );
        return false;
      }
    }
    /* =====================================================
       EVENT
    ===================================================== */
    if (
      form.assignmentType ===
      "event"
    ) {
      if (
        !form.eventName.trim()
      ) {
        alert(
          "Please enter Event Name."
        );
        return false;
      }
      if (!form.eventDate) {
        alert(
          "Please select Event Date."
        );
        return false;
      }
    }
    /* =====================================================
       SPECIAL DUTY
    ===================================================== */
    if (
      form.assignmentType ===
        "special" &&
      !form.specialPurpose.trim()
    ) {
      alert(
        "Please enter Special Duty Purpose."
      );
      return false;
    }
    if (form.routeId) {
      const selectedRoute =
        routeMap[
          form.routeId
        ];
      if (
        !selectedRoute ||
        (
          selectedRoute.collegeId &&
          String(
            selectedRoute.collegeId
          ) !==
            String(form.collegeId)
        )
      ) {
        alert(
          "Selected route is outside the selected college."
        );
        return false;
      }
    }
    if (form.alternateVehicleId) {
      const selectedAlternate =
        vehicleMap[
          form.alternateVehicleId
        ];
      if (
        !selectedAlternate ||
        (
          selectedAlternate.collegeId &&
          String(
            selectedAlternate.collegeId
          ) !==
            String(form.collegeId)
        )
      ) {
        alert(
          "Selected alternate vehicle is outside the selected college."
        );
        return false;
      }
    }
    if (form.maintenanceId) {
      const selectedMaintenance =
        maintenanceRecords.find(
          item =>
            item.id ===
            form.maintenanceId
        );
      if (
        !selectedMaintenance ||
        (
          selectedMaintenance.collegeId &&
          String(
            selectedMaintenance.collegeId
          ) !==
            String(form.collegeId)
        )
      ) {
        alert(
          "Selected maintenance record is outside the selected college."
        );
        return false;
      }
    }
    /* =====================================================
       PRIMARY VEHICLE CONFLICT
    ===================================================== */
    const vehicleConflict =
      getVehicleConflict(
        form.vehicleId,
        form.fromDate,
        form.toDate,
        editingAssignment?.id ||
          ""
      );
    if (vehicleConflict) {
      alert(
        `Selected vehicle is already assigned during this date range.\n\nAssignment: ${vehicleConflict.routeName || vehicleConflict.eventName || vehicleConflict.specialPurpose || vehicleConflict.assignmentType}\nFrom: ${vehicleConflict.fromDate || "-"}\nTo: ${vehicleConflict.toDate || "Open Ended"}`
      );
      return false;
    }
    /* =====================================================
       ALTERNATE VEHICLE
    ===================================================== */
    if (
      form.alternateVehicleId
    ) {
      const alternate =
        vehicleMap[
          form.alternateVehicleId
        ];
      if (
        !vehicleIsOperational(
          alternate
        )
      ) {
        alert(
          `${alternate?.vehicleNumber || "Alternate vehicle"} is not currently operational.`
        );
        return false;
      }
      const alternateConflict =
        getAlternateConflict(
          form.alternateVehicleId,
          form.fromDate,
          form.toDate,
          editingAssignment?.id ||
            ""
        );
      if (alternateConflict) {
        alert(
          `Alternate vehicle ${alternate?.vehicleNumber || ""} is already committed during the selected period.`
        );
        return false;
      }
    }
    if (
      !isSuperAdmin &&
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot assign vehicles outside your assigned college."
      );
      return false;
    }
    return true;
  };
  /* =======================================================
     SAVE
  ======================================================= */
  const saveAssignment =
    async e => {
      e.preventDefault();
      if (
        !canManageAssignments ||
        (
          editingAssignment
            ? !canEdit
            : !canAdd
        )
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to its own vehicle assignment."
            : "You do not have permission for this operation."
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
          "You cannot update a vehicle assignment outside your permitted college."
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
            form.vehicleId
          ];
        const alternateVehicle =
          vehicleMap[
            form.alternateVehicleId
          ];
        const driverInfo =
          getDriverForVehicle(
            form.vehicleId,
            form.fromDate
          );
        const alternateDriverInfo =
          getDriverForVehicle(
            form.alternateVehicleId,
            form.fromDate
          );
        const route =
          routeMap[
            form.routeId
          ];
        let fromDate =
          form.fromDate;
        let toDate =
          form.toDate;
        if (
          form.assignmentType ===
          "event"
        ) {
          fromDate =
            form.eventDate;
          if (!toDate) {
            toDate =
              form.eventDate;
          }
        }
        const data = {
          collegeId:
            form.collegeId,
          assignmentType:
            form.assignmentType,
          purpose:
            form.assignmentType ===
              "temporary"
              ? "replacement"
              : form.assignmentType,
          vehicleId:
            vehicle.id,
          busNumber:
            vehicle.vehicleNumber ||
            "",
          registrationNumber:
            vehicle.registrationNumber ||
            "",
          vehicleType:
            vehicle.vehicleType ||
            "",
          seatingCapacity:
            Number(
              vehicle.seatingCapacity ||
              0
            ),
          alternateVehicleId:
            alternateVehicle?.id ||
            "",
          alternateBusNumber:
            alternateVehicle?.vehicleNumber ||
            "",
          alternateRegistrationNumber:
            alternateVehicle?.registrationNumber ||
            "",
          driverId:
            driverInfo?.driver?.id ||
            driverInfo?.assignment?.driverId ||
            "",
          driverName:
            driverInfo?.driver?.name ||
            driverInfo?.assignment?.driverName ||
            "",
          driverMobile:
            driverInfo?.driver?.mobile ||
            "",
          alternateDriverId:
            alternateDriverInfo?.driver?.id ||
            alternateDriverInfo?.assignment?.driverId ||
            "",
          alternateDriverName:
            alternateDriverInfo?.driver?.name ||
            alternateDriverInfo?.assignment?.driverName ||
            "",
          routeId:
            form.routeId,
          routeName:
            form.routeName ||
            route?.routeName ||
            "",
          routeCode:
            form.routeCode ||
            route?.routeCode ||
            "",
          startArea:
            form.startArea ||
            route?.startArea ||
            "",
          endArea:
            form.endArea ||
            route?.endArea ||
            "",
          distanceKm:
            Number(
              form.distanceKm ||
              route?.distanceKm ||
              0
            ),
          pickupTime:
            form.pickupTime ||
            route?.pickupTime ||
            "",
          collegeArrivalTime:
            form.collegeArrivalTime ||
            route?.collegeArrivalTime ||
            "",
          eveningDepartureTime:
            form.eveningDepartureTime ||
            route?.eveningDepartureTime ||
            "",
          dropTime:
            form.dropTime ||
            route?.dropTime ||
            "",
          replacementForVehicleId:
            form.replacementForVehicleId,
          replacementForBusNumber:
            form.replacementForBusNumber,
          maintenanceId:
            form.maintenanceId,
          eventName:
            form.eventName.trim(),
          eventLocation:
            form.eventLocation.trim(),
          eventDate:
            form.eventDate,
          eventStartTime:
            form.eventStartTime,
          eventEndTime:
            form.eventEndTime,
          eventContact:
            form.eventContact.trim(),
          eventPurpose:
            form.eventPurpose.trim(),
          specialPurpose:
            form.specialPurpose.trim(),
          specialDestination:
            form.specialDestination.trim(),
          fromDate,
          toDate,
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
        let assignmentId;
        if (editingAssignment) {
          assignmentId =
            editingAssignment.id;
          await setDoc(
            doc(
              db,
              "transport_vehicle_assignments",
              assignmentId
            ),
            data,
            {
              merge:
                true
            }
          );
        } else {
          const created =
            await addDoc(
              collection(
                db,
                "transport_vehicle_assignments"
              ),
              {
                ...data,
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
          assignmentId =
            created.id;
        }
        /* =================================================
           LINK MAINTENANCE RECORD
        ================================================= */
        if (
          form.assignmentType ===
            "temporary" &&
          form.maintenanceId
        ) {
          await setDoc(
            doc(
              db,
              "transport_maintenance",
              form.maintenanceId
            ),
            {
              replacementVehicleId:
                vehicle.id,
              replacementBusNumber:
                vehicle.vehicleNumber ||
                "",
              alternateVehicleId:
                alternateVehicle?.id ||
                "",
              alternateBusNumber:
                alternateVehicle?.vehicleNumber ||
                "",
              replacementFrom:
                fromDate,
              replacementTo:
                toDate,
              temporaryAssignmentId:
                assignmentId,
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
        alert(
          editingAssignment
            ? "Vehicle assignment updated successfully."
            : "Vehicle assigned successfully."
        );
        setShowFormModal(
          false
        );
        setEditingAssignment(
          null
        );
        await Promise.all([
          fetchVehicles(),
          fetchRoutes(),
          fetchMaintenance()
        ]);
      } catch (error) {
        console.error(
          "Assignment Save Error:",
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
     COMPLETE / END ASSIGNMENT
  ======================================================= */
  const completeAssignment =
    async item => {
      if (
        !canManageAssignments ||
        !canEdit
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to its own vehicle assignment."
            : "You do not have Edit permission."
        );
        return;
      }
      if (!canAccessAssignment(item)) {
        alert(
          "You cannot complete a vehicle assignment outside your permitted college."
        );
        return;
      }
      if (item.maintenanceId) {
        const linkedMaintenance =
          maintenanceRecords.find(
            record =>
              record.id ===
              item.maintenanceId
          );
        if (
          !linkedMaintenance ||
          (
            !isSuperAdmin &&
            !canAccessCollege(
              linkedMaintenance.collegeId
            )
          )
        ) {
          alert(
            "The linked maintenance record is outside your permitted scope."
          );
          return;
        }
      }
      const confirmed =
        window.confirm(
          `Complete vehicle assignment for ${item.busNumber}?`
        );
      if (!confirmed) {
        return;
      }
      try {
        const endDate =
          todayText();
        await setDoc(
          doc(
            db,
            "transport_vehicle_assignments",
            item.id
          ),
          {
            status:
              "completed",
            toDate:
              item.toDate ||
              endDate,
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
        if (
          item.maintenanceId
        ) {
          await setDoc(
            doc(
              db,
              "transport_maintenance",
              item.maintenanceId
            ),
            {
              replacementTo:
                item.toDate ||
                endDate,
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
        alert(
          "Assignment completed successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE
  ======================================================= */
  const deleteAssignment =
    async item => {
      if (
        !canManageAssignments ||
        !canDelete
      ) {
        alert(
          isSelfServiceRole
            ? "Student / Faculty role has read-only access to its own vehicle assignment."
            : "You do not have Delete permission."
        );
        return;
      }
      if (!canAccessAssignment(item)) {
        alert(
          "You cannot delete a vehicle assignment outside your permitted college."
        );
        return;
      }
      if (
        item.maintenanceId
      ) {
        alert(
          "This assignment is linked with a maintenance record. Complete or update it instead of deleting it."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete assignment for ${item.busNumber}?`
        );
      if (!confirmed) {
        return;
      }
      try {
        await deleteDoc(
          doc(
            db,
            "transport_vehicle_assignments",
            item.id
          )
        );
        setViewAssignment(
          null
        );
        alert(
          "Assignment deleted successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  const openViewAssignment =
    item => {
      if (
        !canView ||
        !item ||
        !assignments.some(
          record =>
            record.id ===
            item.id
        ) ||
        !canAccessAssignment(item)
      ) {
        alert(
          "You cannot view this vehicle assignment."
        );
        return;
      }
      setViewAssignment(item);
    };
  /* =======================================================
     STATUS BADGE
  ======================================================= */
  const renderStatus =
    status => {
      switch (status) {
        case "active":
          return (
            <span className="badge bg-success">
              Active
            </span>
          );
        case "scheduled":
          return (
            <span className="badge bg-info">
              Scheduled
            </span>
          );
        case "completed":
          return (
            <span className="badge bg-primary">
              Completed
            </span>
          );
        case "cancelled":
          return (
            <span className="badge bg-danger">
              Cancelled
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
     TYPE BADGE
  ======================================================= */
  const renderType =
    type => {
      switch (type) {
        case "regular":
          return (
            <span className="badge bg-success">
              Regular Route
            </span>
          );
        case "temporary":
          return (
            <span className="badge bg-warning text-dark">
              Temporary
            </span>
          );
        case "event":
          return (
            <span className="badge bg-info">
              Event
            </span>
          );
        case "special":
          return (
            <span className="badge bg-secondary">
              Special Duty
            </span>
          );
        default:
          return (
            <span className="badge bg-secondary">
              {type}
            </span>
          );
      }
    };
  /* =======================================================
     ASSIGNMENT PURPOSE LABEL
  ======================================================= */
  const getAssignmentPurpose =
    item => {
      if (
        item.assignmentType ===
        "regular"
      ) {
        return (
          item.routeName ||
          "Regular Route"
        );
      }
      if (
        item.assignmentType ===
        "temporary"
      ) {
        return (
          item.routeName ||
          "Replacement"
        );
      }
      if (
        item.assignmentType ===
        "event"
      ) {
        return (
          item.eventName ||
          "Event"
        );
      }
      if (
        item.assignmentType ===
        "special"
      ) {
        return (
          item.specialPurpose ||
          "Special Duty"
        );
      }
      return "-";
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
      filteredAssignments.length ===
      0
    ) {
      alert(
        "No assignments available."
      );
      return;
    }
    const rows =
      filteredAssignments.map(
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
          "Assignment Type":
            item.assignmentType ||
            "",
          "Primary Bus":
            item.busNumber ||
            "",
          "Registration":
            item.registrationNumber ||
            "",
          "Alternate Bus":
            item.alternateBusNumber ||
            "",
          "Driver":
            item.driverName ||
            "",
          "Route":
            item.routeName ||
            "",
          "Replaces Bus":
            item.replacementForBusNumber ||
            "",
          "Event":
            item.eventName ||
            "",
          "Event Location":
            item.eventLocation ||
            "",
          "Special Purpose":
            item.specialPurpose ||
            "",
          "From":
            item.fromDate ||
            "",
          "To":
            item.toDate ||
            "",
          "Distance KM":
            item.distanceKm ||
            0,
          "Pickup":
            item.pickupTime ||
            "",
          "Arrival":
            item.collegeArrivalTime ||
            "",
          "Departure":
            item.eveningDepartureTime ||
            "",
          "Drop":
            item.dropTime ||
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
      "Vehicle Assignments"
    );
    XLSX.writeFile(
      workbook,
      `Vehicle_Assignments_${todayText()}.xlsx`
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
      assignmentType:
        "",
      vehicleId:
        "",
      routeId:
        "",
      status:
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
    currentUserLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Assign Vehicle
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
                Loading Vehicle Assignments...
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
              Assign Vehicle
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Assign Vehicle.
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
            Assign Vehicle
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        {isSelfServiceRole && (
          <div className="alert alert-secondary">
            Student / Faculty mode is read-only. Only vehicle assignments linked to your own transport allotment are shown.
          </div>
        )}
        {/* =================================================
            INFO
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Assign Vehicle:
          </strong>{" "}
          Assign registered vehicles to regular routes,
          temporary replacements, college events and special
          duties.
          Alternate / standby vehicles can also be assigned
          for continuity.
        </div>
        {/* =================================================
            SUMMARY
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Assignments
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
                  Regular Routes
                </small>
                <h4 className="mb-0 text-success">
                  {dashboard.regular}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Temporary
                </small>
                <h4 className="mb-0 text-warning">
                  {dashboard.temporary}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Event Vehicles
                </small>
                <h4 className="mb-0 text-info">
                  {dashboard.events}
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
                <h4 className="mb-0">
                  {dashboard.active}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  With Alternate
                </small>
                <h4 className="mb-0">
                  {dashboard.alternate}
                </h4>
              </div>
            </div>
          </div>
        </div>
        {/* =================================================
            QUICK ACTIONS
        ================================================= */}
        {canManageAssignments && canAdd && (
          <div className="card mb-3">
            <div className="card-body">
              <div className="d-flex flex-wrap">
                <button
                  type="button"
                  className="btn btn-success mr-2 mb-2"
                  onClick={() =>
                    openAddModal(
                      "regular"
                    )
                  }
                >
                  + Regular Route
                </button>
                <button
                  type="button"
                  className="btn btn-warning mr-2 mb-2"
                  onClick={() =>
                    openAddModal(
                      "temporary"
                    )
                  }
                >
                  + Temporary / Replacement
                </button>
                <button
                  type="button"
                  className="btn btn-info mr-2 mb-2"
                  onClick={() =>
                    openAddModal(
                      "event"
                    )
                  }
                >
                  + Event Vehicle
                </button>
                <button
                  type="button"
                  className="btn btn-secondary mr-2 mb-2"
                  onClick={() =>
                    openAddModal(
                      "special"
                    )
                  }
                >
                  + Special Duty
                </button>
                <button
                  type="button"
                  className="btn btn-outline-primary mb-2"
                  onClick={
                    openRouteModal
                  }
                >
                  + Create Route
                </button>
              </div>
            </div>
          </div>
        )}
        {/* =================================================
            FILTER
        ================================================= */}
        <div className="card mb-3">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center flex-wrap">
              <div className="card-title mb-0">
                <u>
                  Assignment Search & Filter
                </u>
              </div>
              <div>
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
              <div className="col-xl-3 col-lg-4 col-md-6">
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
                            {college.name}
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
              <div className="col-xl-2 col-lg-4 col-md-6">
                <div className="form-group">
                  <label>
                    Assignment Type
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.assignmentType
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            assignmentType:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All Types
                    </option>
                    {assignmentTypes.map(
                      item => (
                        <option
                          key={
                            item.value
                          }
                          value={
                            item.value
                          }
                        >
                          {item.label}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              <div className="col-xl-2 col-lg-4 col-md-6">
                <div className="form-group">
                  <label>
                    Vehicle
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
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              <div className="col-xl-2 col-lg-4 col-md-6">
                <div className="form-group">
                  <label>
                    Route
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.routeId
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            routeId:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All Routes
                    </option>
                    {routes.map(
                      route => (
                        <option
                          key={
                            route.id
                          }
                          value={
                            route.id
                          }
                        >
                          {
                            route.routeName
                          }
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              <div className="col-xl-1 col-lg-4 col-md-6">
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
                    {assignmentStatuses.map(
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
              <div className="col-xl-2 col-lg-8 col-md-6">
                <div className="form-group">
                  <label>
                    Search
                  </label>
                  <input
                    className="form-control"
                    placeholder="Bus, route, event..."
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
                  Vehicle Assignments
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredAssignments.length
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
                    "1700px"
                }}
              >
                <thead>
                  <tr>
                    <th>#</th>
                    <th>
                      Type
                    </th>
                    <th>
                      Primary Bus
                    </th>
                    <th>
                      Alternate
                    </th>
                    <th>
                      Driver
                    </th>
                    <th>
                      Purpose / Route
                    </th>
                    <th>
                      Replacing
                    </th>
                    <th>
                      From
                    </th>
                    <th>
                      To
                    </th>
                    <th>
                      Distance
                    </th>
                    <th>
                      Timing
                    </th>
                    <th>
                      Status
                    </th>
                    <th
                      style={{
                        minWidth:
                          "230px"
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssignments.map(
                    (
                      item,
                      index
                    ) => {
                      const liveDriver =
                        getDriverForVehicle(
                          item.vehicleId,
                          todayText()
                        );
                      return (
                        <tr
                          key={
                            item.id
                          }
                        >
                          <td>
                            {index + 1}
                          </td>
                          <td>
                            {
                              renderType(
                                item.assignmentType
                              )
                            }
                          </td>
                          <td>
                            <strong>
                              {
                                item.busNumber ||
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
                              item.alternateBusNumber ||
                              "-"
                            }
                          </td>
                          <td>
                            {
                              liveDriver?.driver?.name ||
                              item.driverName ||
                              "Not Assigned"
                            }
                          </td>
                          <td>
                            <strong>
                              {
                                getAssignmentPurpose(
                                  item
                                )
                              }
                            </strong>
                            {item.assignmentType ===
                              "event" &&
                              item.eventLocation && (
                              <div className="small text-muted">
                                {
                                  item.eventLocation
                                }
                              </div>
                            )}
                            {item.assignmentType ===
                              "regular" &&
                              item.startArea && (
                              <div className="small text-muted">
                                {
                                  item.startArea
                                }
                                {" → "}
                                {
                                  item.endArea
                                }
                              </div>
                            )}
                          </td>
                          <td>
                            {
                              item.replacementForBusNumber ||
                              "-"
                            }
                          </td>
                          <td>
                            {
                              formatDate(
                                item.fromDate
                              )
                            }
                          </td>
                          <td>
                            {
                              item.toDate
                                ? formatDate(
                                    item.toDate
                                  )
                                : "Open"
                            }
                          </td>
                          <td>
                            {
                              item.distanceKm
                                ? `${item.distanceKm} KM`
                                : "-"
                            }
                          </td>
                          <td>
                            {item.assignmentType ===
                            "event" ? (
                              <>
                                {
                                  item.eventStartTime ||
                                  "-"
                                }
                                {" - "}
                                {
                                  item.eventEndTime ||
                                  "-"
                                }
                              </>
                            ) : (
                              <>
                                {
                                  item.pickupTime ||
                                  "-"
                                }
                                {" / "}
                                {
                                  item.eveningDepartureTime ||
                                  "-"
                                }
                              </>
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
                                openViewAssignment(
                                  item
                                )
                              }
                            >
                              View
                            </button>
                            {canManageAssignments && canEdit && (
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
                            {canManageAssignments &&
                              canEdit &&
                              ![
                                "completed",
                                "cancelled"
                              ].includes(
                                item.status
                              ) && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm mr-1"
                                onClick={() =>
                                  completeAssignment(
                                    item
                                  )
                                }
                              >
                                Complete
                              </button>
                            )}
                            {canManageAssignments && canDelete && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  deleteAssignment(
                                    item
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
                  {filteredAssignments.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="13"
                        className="text-center text-muted py-5"
                      >
                        No vehicle assignments found.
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
          ASSIGNMENT MODAL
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
            padding:
              "10px 0",
            zIndex:
              1060,
            overflow:
              "hidden"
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
                {/* =========================================
                    ASSIGNMENT TYPE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Assignment Information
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
                            Assignment Type *
                          </label>
                          <select
                            className="form-control"
                            name="assignmentType"
                            value={
                              form.assignmentType
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {assignmentTypes.map(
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
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Status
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
                            {assignmentStatuses.map(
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
                    TEMPORARY / MAINTENANCE
                ========================================= */}
                {form.assignmentType ===
                  "temporary" && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Replacement Details
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row gutters">
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Maintenance Case
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.maintenanceId
                              }
                              onChange={
                                e =>
                                  handleMaintenanceChange(
                                    e.target.value
                                  )
                              }
                            >
                              <option value="">
                                Select Maintenance Case / Manual
                              </option>
                              {activeMaintenance
                                .filter(
                                  item =>
                                    !form.collegeId ||
                                    item.collegeId ===
                                      form.collegeId
                                )
                                .map(
                                  item => (
                                    <option
                                      key={
                                        item.id
                                      }
                                      value={
                                        item.id
                                      }
                                    >
                                      {
                                        item.vehicleNumber
                                      }
                                      {" | "}
                                      {
                                        item.routeName ||
                                        "No Route"
                                      }
                                      {" | "}
                                      {
                                        item.faultArea
                                      }
                                    </option>
                                  )
                                )}
                            </select>
                          </div>
                        </div>
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Vehicle Being Replaced
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.replacementForVehicleId
                              }
                              onChange={
                                e => {
                                  const vehicle =
                                    vehicleMap[
                                      e.target.value
                                    ];
                                  setForm(
                                    previous => ({
                                      ...previous,
                                      replacementForVehicleId:
                                        e.target.value,
                                      replacementForBusNumber:
                                        vehicle?.vehicleNumber ||
                                        ""
                                    })
                                  );
                                }
                              }
                            >
                              <option value="">
                                Select Original Bus
                              </option>
                              {collegeVehicles.map(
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
                                      vehicle.status
                                        ? ` | ${vehicle.status}`
                                        : ""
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
                )}
                {/* =========================================
                    ROUTE
                ========================================= */}
                {[
                  "regular",
                  "temporary"
                ].includes(
                  form.assignmentType
                ) && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="d-flex justify-content-between align-items-center">
                        <div className="card-title mb-0">
                          Route
                        </div>
                        {canManageAssignments && canAdd && (
                          <button
                            type="button"
                            className="btn btn-info btn-sm"
                            onClick={
                              openRouteModal
                            }
                          >
                            + New Route
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row gutters">
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Route *
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.routeId
                              }
                              onChange={
                                e =>
                                  handleRouteChange(
                                    e.target.value
                                  )
                              }
                              required
                            >
                              <option value="">
                                Select Route
                              </option>
                              {collegeRoutes.map(
                                route => (
                                  <option
                                    key={
                                      route.id
                                    }
                                    value={
                                      route.id
                                    }
                                  >
                                    {
                                      route.routeName
                                    }
                                    {
                                      route.routeCode
                                        ? ` | ${route.routeCode}`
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
                              Distance
                            </label>
                            <div className="input-group">
                              <input
                                className="form-control"
                                readOnly
                                value={
                                  form.distanceKm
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
                        <div className="col-md-3">
                          <div className="form-group">
                            <label>
                              Route Code
                            </label>
                            <input
                              className="form-control"
                              readOnly
                              value={
                                form.routeCode
                              }
                            />
                          </div>
                        </div>
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Route Path
                            </label>
                            <input
                              className="form-control"
                              readOnly
                              value={
                                form.routeId
                                  ? `${form.startArea} → ${form.endArea}`
                                  : ""
                              }
                            />
                          </div>
                        </div>
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Timing
                            </label>
                            <input
                              className="form-control"
                              readOnly
                              value={
                                form.routeId
                                  ? `Pickup ${form.pickupTime || "-"} | Arrival ${form.collegeArrivalTime || "-"} | Departure ${form.eveningDepartureTime || "-"} | Drop ${form.dropTime || "-"}`
                                  : ""
                              }
                            />
                          </div>
                        </div>
                        {form.assignmentType ===
                          "temporary" &&
                          form.replacementForBusNumber && (
                          <div className="col-12">
                            <div className="alert alert-warning mb-0">
                              <strong>
                                Original Bus:
                              </strong>{" "}
                              {
                                form.replacementForBusNumber
                              }
                              {" | "}
                              <strong>
                                Route:
                              </strong>{" "}
                              {
                                form.routeName ||
                                "-"
                              }
                              <br />
                              The replacement vehicle selected below
                              will temporarily run this route without
                              changing student transport allotments.
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {/* =========================================
                    EVENT
                ========================================= */}
                {form.assignmentType ===
                  "event" && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Event Details
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row gutters">
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Event Name *
                            </label>
                            <input
                              className="form-control"
                              name="eventName"
                              value={
                                form.eventName
                              }
                              onChange={
                                handleChange
                              }
                              required
                            />
                          </div>
                        </div>
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Event Location
                            </label>
                            <input
                              className="form-control"
                              name="eventLocation"
                              value={
                                form.eventLocation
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
                              Event Date *
                            </label>
                            <input
                              type="date"
                              className="form-control"
                              name="eventDate"
                              value={
                                form.eventDate
                              }
                              onChange={
                                e =>
                                  setForm(
                                    previous => ({
                                      ...previous,
                                      eventDate:
                                        e.target.value,
                                      fromDate:
                                        e.target.value
                                    })
                                  )
                              }
                              required
                            />
                          </div>
                        </div>
                        <div className="col-md-3">
                          <div className="form-group">
                            <label>
                              Reporting Time
                            </label>
                            <input
                              type="time"
                              className="form-control"
                              name="eventStartTime"
                              value={
                                form.eventStartTime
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
                              Expected Return
                            </label>
                            <input
                              type="time"
                              className="form-control"
                              name="eventEndTime"
                              value={
                                form.eventEndTime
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
                              Contact Person
                            </label>
                            <input
                              className="form-control"
                              name="eventContact"
                              value={
                                form.eventContact
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                        </div>
                        <div className="col-12">
                          <div className="form-group">
                            <label>
                              Event Purpose / Details
                            </label>
                            <textarea
                              className="form-control"
                              rows="2"
                              name="eventPurpose"
                              value={
                                form.eventPurpose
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
                )}
                {/* =========================================
                    SPECIAL DUTY
                ========================================= */}
                {form.assignmentType ===
                  "special" && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Special Duty
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row gutters">
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Purpose *
                            </label>
                            <input
                              className="form-control"
                              name="specialPurpose"
                              placeholder="Official Visit / Guest Pickup / Tour..."
                              value={
                                form.specialPurpose
                              }
                              onChange={
                                handleChange
                              }
                              required
                            />
                          </div>
                        </div>
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Destination
                            </label>
                            <input
                              className="form-control"
                              name="specialDestination"
                              value={
                                form.specialDestination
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
                )}
                {/* =========================================
                    VEHICLE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Vehicle Selection
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Primary Vehicle *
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
                            {collegeVehicles.map(
                              vehicle => (
                                <option
                                  key={
                                    vehicle.id
                                  }
                                  value={
                                    vehicle.id
                                  }
                                  disabled={
                                    !vehicleIsOperational(
                                      vehicle
                                    )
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
                                    !vehicleIsOperational(
                                      vehicle
                                    )
                                      ? ` | ${vehicle.status}`
                                      : ""
                                  }
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Alternate / Standby Vehicle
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
                              No Alternate Vehicle
                            </option>
                            {collegeVehicles
                              .filter(
                                vehicle =>
                                  vehicle.id !==
                                  form.vehicleId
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
                                    disabled={
                                      !vehicleIsOperational(
                                        vehicle
                                      )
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
                      {form.vehicleId && (
                        <div className="col-md-6">
                          <div className="alert alert-light border">
                            <strong>
                              Bus:
                            </strong>{" "}
                            {
                              form.busNumber
                            }
                            <br />
                            <strong>
                              Driver:
                            </strong>{" "}
                            {
                              getDriverForVehicle(
                                form.vehicleId,
                                form.fromDate
                              )?.driver?.name ||
                              "Driver not assigned"
                            }
                            <br />
                            <strong>
                              Seats:
                            </strong>{" "}
                            {
                              vehicleMap[
                                form.vehicleId
                              ]?.seatingCapacity ||
                              0
                            }
                          </div>
                        </div>
                      )}
                      {form.alternateVehicleId && (
                        <div className="col-md-6">
                          <div className="alert alert-light border">
                            <strong>
                              Alternate:
                            </strong>{" "}
                            {
                              form.alternateBusNumber
                            }
                            <br />
                            <strong>
                              Driver:
                            </strong>{" "}
                            {
                              getDriverForVehicle(
                                form.alternateVehicleId,
                                form.fromDate
                              )?.driver?.name ||
                              "Driver not assigned"
                            }
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* =========================================
                    DATES
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Assignment Period
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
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
                              form.fromDate
                            }
                            onChange={
                              handleChange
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
                              form.toDate
                            }
                            onChange={
                              handleChange
                            }
                          />
                          <small className="text-muted">
                            Leave blank for an open-ended regular assignment.
                          </small>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    REMARKS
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
          CREATE ROUTE MODAL
      =================================================== */}
      {showRouteModal && (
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
              1080,
            overflow:
              "auto"
          }}
        >
          <div
            className="modal-dialog modal-lg"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "900px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "10px auto"
            }}
          >
            <form
              className="modal-content"
              onSubmit={
                saveRoute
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
                  Create Transport Route
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowRouteModal(
                      false
                    )
                  }
                  style={{
                    fontSize:
                      "28px",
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
                <div className="row gutters">
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        College *
                      </label>
                      <select
                        className="form-control"
                        name="collegeId"
                        value={
                          routeForm.collegeId
                        }
                        onChange={
                          handleRouteFormChange
                        }
                        disabled={
                          !isSuperAdmin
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
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Route Code
                      </label>
                      <input
                        className="form-control"
                        name="routeCode"
                        placeholder="R-01"
                        value={
                          routeForm.routeCode
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-12">
                    <div className="form-group">
                      <label>
                        Route Name *
                      </label>
                      <input
                        className="form-control"
                        name="routeName"
                        placeholder="Sarnath - College"
                        value={
                          routeForm.routeName
                        }
                        onChange={
                          handleRouteFormChange
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="form-group">
                      <label>
                        Starting Area *
                      </label>
                      <input
                        className="form-control"
                        name="startArea"
                        value={
                          routeForm.startArea
                        }
                        onChange={
                          handleRouteFormChange
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="form-group">
                      <label>
                        Destination / College *
                      </label>
                      <input
                        className="form-control"
                        name="endArea"
                        value={
                          routeForm.endArea
                        }
                        onChange={
                          handleRouteFormChange
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="form-group">
                      <label>
                        Distance (KM) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        className="form-control"
                        name="distanceKm"
                        value={
                          routeForm.distanceKm
                        }
                        onChange={
                          handleRouteFormChange
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Morning Pickup
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        name="pickupTime"
                        value={
                          routeForm.pickupTime
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        College Arrival
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        name="collegeArrivalTime"
                        value={
                          routeForm.collegeArrivalTime
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Evening Departure
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        name="eveningDepartureTime"
                        value={
                          routeForm.eveningDepartureTime
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Expected Drop
                      </label>
                      <input
                        type="time"
                        className="form-control"
                        name="dropTime"
                        value={
                          routeForm.dropTime
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-12">
                    <div className="form-group">
                      <label>
                        Stops
                      </label>
                      <textarea
                        className="form-control"
                        rows="3"
                        name="stopsText"
                        placeholder="Pandeypur, Ashapur, Sarnath, etc."
                        value={
                          routeForm.stopsText
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                      <small className="text-muted">
                        Enter stops separated by commas or new lines.
                      </small>
                    </div>
                  </div>
                  <div className="col-md-12">
                    <div className="form-group">
                      <label>
                        Remarks
                      </label>
                      <textarea
                        className="form-control"
                        rows="2"
                        name="remarks"
                        value={
                          routeForm.remarks
                        }
                        onChange={
                          handleRouteFormChange
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowRouteModal(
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
                  Save Route
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          VIEW ASSIGNMENT
      =================================================== */}
      {viewAssignment && (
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
                "1050px",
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
                  Vehicle Assignment Details
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewAssignment(
                      null
                    )
                  }
                  style={{
                    fontSize:
                      "28px",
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
                  <div className="col-md-4">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Assignment
                        </small>
                        <div className="mt-2">
                          {
                            renderType(
                              viewAssignment.assignmentType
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
                          Primary Bus
                        </small>
                        <h5 className="mb-0">
                          {
                            viewAssignment.busNumber ||
                            "-"
                          }
                        </h5>
                      </div>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Alternate Bus
                        </small>
                        <h5 className="mb-0">
                          {
                            viewAssignment.alternateBusNumber ||
                            "Not Assigned"
                          }
                        </h5>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Assignment Information
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <strong>
                          Purpose
                        </strong>
                        <br />
                        {
                          getAssignmentPurpose(
                            viewAssignment
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Driver
                        </strong>
                        <br />
                        {
                          getDriverForVehicle(
                            viewAssignment.vehicleId
                          )?.driver?.name ||
                          viewAssignment.driverName ||
                          "-"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          Status
                        </strong>
                        <br />
                        {
                          renderStatus(
                            viewAssignment.status
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          From
                        </strong>
                        <br />
                        {
                          formatDate(
                            viewAssignment.fromDate
                          )
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          To
                        </strong>
                        <br />
                        {
                          viewAssignment.toDate
                            ? formatDate(
                                viewAssignment.toDate
                              )
                            : "Open Ended"
                        }
                      </div>
                      <div className="col-md-4 mb-3">
                        <strong>
                          College
                        </strong>
                        <br />
                        {
                          collegeMap[
                            viewAssignment.collegeId
                          ] ||
                          "-"
                        }
                      </div>
                    </div>
                  </div>
                </div>
                {[
                  "regular",
                  "temporary"
                ].includes(
                  viewAssignment.assignmentType
                ) && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Route Details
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
                            viewAssignment.routeName ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Route Path
                          </strong>
                          <br />
                          {
                            viewAssignment.startArea ||
                            "-"
                          }
                          {" → "}
                          {
                            viewAssignment.endArea ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Distance
                          </strong>
                          <br />
                          {
                            viewAssignment.distanceKm ||
                            0
                          } KM
                        </div>
                        <div className="col-md-3 mb-3">
                          <strong>
                            Pickup
                          </strong>
                          <br />
                          {
                            viewAssignment.pickupTime ||
                            "-"
                          }
                        </div>
                        <div className="col-md-3 mb-3">
                          <strong>
                            Arrival
                          </strong>
                          <br />
                          {
                            viewAssignment.collegeArrivalTime ||
                            "-"
                          }
                        </div>
                        <div className="col-md-3 mb-3">
                          <strong>
                            Departure
                          </strong>
                          <br />
                          {
                            viewAssignment.eveningDepartureTime ||
                            "-"
                          }
                        </div>
                        <div className="col-md-3 mb-3">
                          <strong>
                            Drop
                          </strong>
                          <br />
                          {
                            viewAssignment.dropTime ||
                            "-"
                          }
                        </div>
                        {viewAssignment.assignmentType ===
                          "temporary" && (
                          <div className="col-12">
                            <div className="alert alert-warning mb-0">
                              <strong>
                                Replacing:
                              </strong>{" "}
                              {
                                viewAssignment.replacementForBusNumber ||
                                "-"
                              }
                              {" | "}
                              <strong>
                                Temporary Bus:
                              </strong>{" "}
                              {
                                viewAssignment.busNumber
                              }
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {viewAssignment.assignmentType ===
                  "event" && (
                  <div className="card">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Event Details
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row">
                        <div className="col-md-4 mb-3">
                          <strong>
                            Event
                          </strong>
                          <br />
                          {
                            viewAssignment.eventName ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Location
                          </strong>
                          <br />
                          {
                            viewAssignment.eventLocation ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Date
                          </strong>
                          <br />
                          {
                            formatDate(
                              viewAssignment.eventDate
                            )
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Reporting Time
                          </strong>
                          <br />
                          {
                            viewAssignment.eventStartTime ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Return
                          </strong>
                          <br />
                          {
                            viewAssignment.eventEndTime ||
                            "-"
                          }
                        </div>
                        <div className="col-md-4 mb-3">
                          <strong>
                            Contact
                          </strong>
                          <br />
                          {
                            viewAssignment.eventContact ||
                            "-"
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                {canManageAssignments && canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const item =
                        viewAssignment;
                      setViewAssignment(
                        null
                      );
                      openEditModal(
                        item
                      );
                    }}
                  >
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setViewAssignment(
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
export default AssignVehicle;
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
import { auth, db } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
/* =========================================================
   HELPERS
========================================================= */
const clean = value =>
  String(value ?? "").trim();
const normalizeRole = value => {
  const roleValue =
    typeof value === "object"
      ? value?.value ||
        value?.name ||
        value?.label ||
        ""
      : value;
  return clean(roleValue)
    .toLowerCase()
    .replace(/[\s_-]/g, "");
};
const normalizeText = value => {
  return clean(value).toLowerCase();
};
const getProfileCollegeKey = profile =>
  profile?.collegeId ||
  profile?.college?.id ||
  profile?.college?.value ||
  profile?.collegeCode ||
  (
    typeof profile?.college === "string"
      ? profile.college
      : ""
  ) ||
  profile?.collegeName ||
  "";
const resolveProfileCollege = async profile => {
  const collegeKey =
    getProfileCollegeKey(profile);
  if (!collegeKey) {
    return null;
  }
  try {
    const directSnapshot =
      await getDoc(
        doc(
          db,
          "colleges",
          String(collegeKey)
        )
      );
    if (directSnapshot.exists()) {
      return {
        id: directSnapshot.id,
        ...directSnapshot.data()
      };
    }
  } catch (error) {
    console.warn(
      "Direct college resolution failed:",
      error
    );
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
      const snap =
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
      if (!snap.empty) {
        return {
          id: snap.docs[0].id,
          ...snap.docs[0].data()
        };
      }
    } catch (error) {
      console.warn(
        `College resolution failed for ${field}:`,
        error
      );
    }
  }
  return null;
};
const chunkValues =
  (
    values,
    size = 30
  ) => {
    const chunks = [];
    for (
      let index = 0;
      index < values.length;
      index += size
    ) {
      chunks.push(
        values.slice(
          index,
          index + size
        )
      );
    }
    return chunks;
  };
const cleanFileName = value => {
  return String(value || "document")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
};
const todayText = () => {
  return new Date().toISOString().split("T")[0];
};
const isDateActive = (fromDate, toDate) => {
  const today = todayText();
  if (fromDate && fromDate > today) {
    return false;
  }
  if (toDate && toDate < today) {
    return false;
  }
  return true;
};
const daysUntil = dateString => {
  if (!dateString) {
    return null;
  }
  const target = new Date(`${dateString}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const difference =
    target.getTime() -
    now.getTime();
  return Math.ceil(
    difference /
    (1000 * 60 * 60 * 24)
  );
};
/* =========================================================
   MASTER OPTIONS
========================================================= */
const vehicleTypes = [
  "Bus",
  "Mini Bus",
  "Van",
  "Car",
  "SUV",
  "Tempo Traveller",
  "Other"
];
const fuelTypes = [
  "Diesel",
  "Petrol",
  "CNG",
  "Electric",
  "Hybrid",
  "Other"
];
const ownershipTypes = [
  "Owned",
  "Leased",
  "Contracted",
  "Rented"
];
const vehicleStatuses = [
  {
    value: "active",
    label: "Active"
  },
  {
    value: "available",
    label: "Available"
  },
  {
    value: "inactive",
    label: "Inactive"
  },
  {
    value: "under_maintenance",
    label: "Under Maintenance"
  },
  {
    value: "out_of_service",
    label: "Out of Service"
  }
];
const documentTypes = [
  "Registration Certificate (RC)",
  "Insurance",
  "PUC",
  "Fitness Certificate",
  "Permit",
  "Road Tax",
  "Pollution Certificate",
  "Purchase Invoice",
  "Lease / Contract Document",
  "Other"
];
/* =========================================================
   EMPTY DOCUMENT
========================================================= */
const makeEmptyDocument = () => ({
  id: `${Date.now()}_${Math.random()}`,
  documentType: "",
  documentNumber: "",
  issueDate: "",
  expiryDate: "",
  remarks: "",
  fileName: "",
  fileURL: "",
  storagePath: "",
  file: null
});
/* =========================================================
   EMPTY FORM
========================================================= */
const getInitialForm = () => ({
  collegeId: "",
  vehicleNumber: "",
  registrationNumber: "",
  vehicleName: "",
  vehicleType: "Bus",
  manufacturer: "",
  model: "",
  modelYear: "",
  fuelType: "Diesel",
  seatingCapacity: "",
  chassisNumber: "",
  engineNumber: "",
  ownershipType: "Owned",
  purchaseDate: "",
  gpsDeviceId: "",
  contactNumber: "",
  status: "available",
  remarks: "",
  documents: []
});
/* =========================================================
   COMPONENT
========================================================= */
export const VehicleManagement = () => {
  /* =======================================================
     PERMISSIONS
  ======================================================= */
  const permissionData =
    usePagePermissions();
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
  } = permissionData;
  const isSuperAdmin =
    normalizeRole(activeRole) ===
    "superadmin";
  /* =======================================================
     CURRENT ERP USER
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
    resolvedCollege,
    setResolvedCollege
  ] = useState(null);
  const currentUserCollegeId =
    resolvedCollege?.id ||
    "";
  const isStudentRole =
    normalizeRole(activeRole) ===
    "student";
  const canManageVehicles =
    !isStudentRole;
  /* =======================================================
     MASTER DATA
  ======================================================= */
  const [
    colleges,
    setColleges
  ] = useState([]);
  /* =======================================================
     VEHICLES
  ======================================================= */
  const [
    vehicles,
    setVehicles
  ] = useState([]);
  const [
    assignments,
    setAssignments
  ] = useState([]);
  const [
    occupiedSeats,
    setOccupiedSeats
  ] = useState({});
  /* =======================================================
     FILTERS
  ======================================================= */
  const [
    selectedCollege,
    setSelectedCollege
  ] = useState("");
  const [
    searchText,
    setSearchText
  ] = useState("");
  const [
    statusFilter,
    setStatusFilter
  ] = useState("");
  const [
    typeFilter,
    setTypeFilter
  ] = useState("");
  /* =======================================================
     ADD / EDIT
  ======================================================= */
  const [
    showFormModal,
    setShowFormModal
  ] = useState(false);
  const [
    editingVehicle,
    setEditingVehicle
  ] = useState(null);
  const [
    vehicleForm,
    setVehicleForm
  ] = useState(
    getInitialForm()
  );
  /* =======================================================
     VIEW MODAL
  ======================================================= */
  const [
    viewVehicle,
    setViewVehicle
  ] = useState(null);
  /* =======================================================
     LOADING
  ======================================================= */
  const [
    pageLoading,
    setPageLoading
  ] = useState(false);
  const [
    saving,
    setSaving
  ] = useState(false);
  const [
    uploadingDocumentIndex,
    setUploadingDocumentIndex
  ] = useState(null);
  /* =======================================================
     FIREBASE STORAGE
  ======================================================= */
  const storage =
    getStorage();
  const canAccessCollege =
    collegeId => {
      if (isSuperAdmin) {
        return true;
      }
      return Boolean(
        currentUserCollegeId &&
        clean(collegeId) ===
          clean(currentUserCollegeId)
      );
    };
  const canAccessVehicle =
    vehicle => {
      if (
        !canView ||
        !canManageVehicles ||
        !vehicle
      ) {
        return false;
      }
      return canAccessCollege(
        vehicle.collegeId
      );
    };
  const canMutateVehicleForm = () => {
    if (!canManageVehicles) {
      return false;
    }
    return editingVehicle
      ? canEdit
      : canAdd;
  };
  /* =======================================================
     CURRENT LOGGED-IN USER
  ======================================================= */
  useEffect(() => {
    const unsubscribe =
      onAuthStateChanged(
        auth,
        async firebaseUser => {
          setCurrentUserLoading(true);
          setScopeError("");
          if (!firebaseUser) {
            setCurrentERPUser(null);
            setResolvedCollege(null);
            setScopeError(
              "Please login to ERP to access Vehicle Management."
            );
            setCurrentUserLoading(false);
            return;
          }
          try {
            let userData = null;
            /* ================= UID DOCUMENT ================= */
            const directSnapshot =
              await getDoc(
                doc(
                  db,
                  "users",
                  firebaseUser.uid
                )
              );
            if (directSnapshot.exists()) {
              userData = {
                id: directSnapshot.id,
                ...directSnapshot.data()
              };
            }
            /* ================= EMAIL FALLBACK ================= */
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
            if (!userData) {
              setResolvedCollege(null);
              setScopeError(
                "ERP user profile not found for the logged-in account."
              );
            } else {
              const college =
                await resolveProfileCollege(
                  userData
                );
              setResolvedCollege(
                college
              );
              if (!college) {
                setScopeError(
                  "No valid college is assigned to your ERP user account."
                );
              }
            }
          } catch (error) {
            console.error(
              "Current ERP User Error:",
              error
            );
            setCurrentERPUser(null);
            setResolvedCollege(null);
            setScopeError(
              "Unable to determine the logged-in user's college."
            );
          } finally {
            setCurrentUserLoading(false);
          }
        }
      );
    return () => {
      unsubscribe();
    };
  }, []);
  /* =======================================================
     LOCK COLLEGE / CLEAR STALE ROLE STATE
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }
    setShowFormModal(false);
    setEditingVehicle(null);
    setViewVehicle(null);
    setVehicleForm(
      getInitialForm()
    );
    setSearchText("");
    setStatusFilter("");
    setTypeFilter("");
    if (!canView) {
      setSelectedCollege("");
      setVehicles([]);
      setAssignments([]);
      setOccupiedSeats({});
      return;
    }
    if (isSuperAdmin) {
      setScopeError("");
      setSelectedCollege("");
      return;
    }
    if (!currentUserCollegeId) {
      setScopeError(
        "No valid college is assigned to your ERP user account."
      );
      setSelectedCollege("");
      return;
    }
    setSelectedCollege(
      currentUserCollegeId
    );
    if (isStudentRole) {
      setScopeError(
        "Student role has read-only access. Vehicle Master records are not exposed from this administrative management page."
      );
    } else {
      setScopeError("");
    }
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    isStudentRole,
    currentUserCollegeId
  ]);
  /* =======================================================
     CLOSE EDIT STATE IF PERMISSION DISAPPEARS
  ======================================================= */
  useEffect(() => {
    if (!showFormModal) {
      return;
    }
    if (
      !canManageVehicles ||
      (
        editingVehicle
          ? !canEdit
          : !canAdd
      )
    ) {
      setShowFormModal(false);
      setEditingVehicle(null);
      setVehicleForm(
        getInitialForm()
      );
    }
  }, [
    showFormModal,
    editingVehicle,
    canAdd,
    canEdit,
    canManageVehicles
  ]);
  /* =======================================================
     INITIAL LOAD
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }
    if (!canView) {
      setVehicles([]);
      setAssignments([]);
      setOccupiedSeats({});
      return;
    }
    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setVehicles([]);
      setAssignments([]);
      setOccupiedSeats({});
      return;
    }
    loadPageData();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    currentUserCollegeId,
    isSuperAdmin,
    isStudentRole
  ]);
  /* =======================================================
     LOAD PAGE DATA
  ======================================================= */
  const loadPageData = async () => {
    try {
      setPageLoading(true);
      await fetchColleges();
      const loadedVehicles =
        await fetchVehicles();
      await Promise.all([
        fetchAssignments(
          loadedVehicles
        ),
        fetchOccupiedSeats(
          loadedVehicles
        )
      ]);
    } finally {
      setPageLoading(false);
    }
  };
  /* =======================================================
     FETCH COLLEGES
  ======================================================= */
  const fetchColleges = async () => {
    try {
      if (isSuperAdmin) {
        const snap =
          await getDocs(
            collection(
              db,
              "colleges"
            )
          );
        const data =
          snap.docs.map(
            item => ({
              id: item.id,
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
      if (
        !currentUserCollegeId ||
        !resolvedCollege
      ) {
        setColleges([]);
        return [];
      }
      setColleges([
        resolvedCollege
      ]);
      return [
        resolvedCollege
      ];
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
     FETCH VEHICLES
  ======================================================= */
  const fetchVehicles = async () => {
    try {
      if (isStudentRole) {
        setVehicles([]);
        return [];
      }
      let snap;
      if (isSuperAdmin) {
        snap =
          await getDocs(
            collection(
              db,
              "transport_vehicles"
            )
          );
      } else {
        if (!currentUserCollegeId) {
          setVehicles([]);
          return [];
        }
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
        snap =
          await getDocs(q);
      }
      const data =
        snap.docs
          .map(
            item => ({
              id: item.id,
              ...item.data()
            })
          )
          .filter(
            vehicle =>
              isSuperAdmin ||
              canAccessVehicle(
                vehicle
              )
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
            {
              numeric: true,
              sensitivity: "base"
            }
          )
      );
      setVehicles(data);
      return data;
    } catch (error) {
      console.error(
        "Vehicle Fetch Error:",
        error
      );
      setVehicles([]);
      return [];
    }
  };
  /* =======================================================
     FETCH VEHICLE ASSIGNMENTS
     This page only DISPLAYS current assignment.
     Assignment editing will be done from Assign Vehicle.
  ======================================================= */
  const fetchAssignments =
    async (
      allowedVehicles =
        vehicles
    ) => {
      try {
        if (isStudentRole) {
          setAssignments([]);
          return [];
        }
        const allowedVehicleIds =
          new Set(
            (allowedVehicles || [])
              .filter(
                vehicle =>
                  isSuperAdmin ||
                  canAccessVehicle(
                    vehicle
                  )
              )
              .map(
                vehicle =>
                  vehicle.id
              )
          );
        if (
          !isSuperAdmin &&
          allowedVehicleIds.size === 0
        ) {
          setAssignments([]);
          return [];
        }
        const vehicleIdList =
          Array.from(
            allowedVehicleIds
          );
        if (
          vehicleIdList.length === 0
        ) {
          setAssignments([]);
          return [];
        }
        const assignmentSnapshots =
          await Promise.all(
            chunkValues(
              vehicleIdList
            ).map(
              ids =>
                getDocs(
                  query(
                    collection(
                      db,
                      "transport_vehicle_assignments"
                    ),
                    where(
                      "vehicleId",
                      "in",
                      ids
                    )
                  )
                )
            )
          );
        const data =
          assignmentSnapshots.flatMap(
            snap =>
              snap.docs.map(
                item => ({
                  id: item.id,
                  ...item.data()
                })
              )
          );
        setAssignments(data);
        return data;
      } catch (error) {
        /*
         * Assignment module may not have been created yet.
         * Vehicle Management must continue working.
         */
        console.warn(
          "Assignment collection not available yet:",
          error
        );
        setAssignments([]);
        return [];
      }
    };
  /* =======================================================
     FETCH ACTIVE TRANSPORT ALLOTMENTS FOR OCCUPIED SEATS
  ======================================================= */
  const fetchOccupiedSeats =
    async (
      allowedVehicles =
        vehicles
    ) => {
      try {
        if (isStudentRole) {
          setOccupiedSeats({});
          return {};
        }
        const allowedVehicleIds =
          new Set(
            (allowedVehicles || [])
              .filter(
                vehicle =>
                  isSuperAdmin ||
                  canAccessVehicle(
                    vehicle
                  )
              )
              .map(
                vehicle =>
                  vehicle.id
              )
          );
        if (
          !isSuperAdmin &&
          allowedVehicleIds.size === 0
        ) {
          setOccupiedSeats({});
          return {};
        }
        const vehicleIdList =
          Array.from(
            allowedVehicleIds
          );
        if (
          vehicleIdList.length === 0
        ) {
          setOccupiedSeats({});
          return {};
        }
        const allotmentSnapshots =
          await Promise.all(
            chunkValues(
              vehicleIdList
            ).map(
              ids =>
                getDocs(
                  query(
                    collection(
                      db,
                      "transport_allotments"
                    ),
                    where(
                      "vehicleId",
                      "in",
                      ids
                    )
                  )
                )
            )
          );
        const seatMap = {};
        allotmentSnapshots
          .flatMap(
            snap => snap.docs
          )
          .forEach(item => {
          const data =
            item.data();
          if (
            !data.vehicleId ||
            !allowedVehicleIds.has(
              data.vehicleId
            )
          ) {
            return;
          }
          if (
            data.status &&
            normalizeText(
              data.status
            ) !== "active"
          ) {
            return;
          }
          if (
            data.serviceEndDate &&
            data.serviceEndDate <
              todayText()
          ) {
            return;
          }
          seatMap[
            data.vehicleId
          ] =
            (
              seatMap[
                data.vehicleId
              ] || 0
            ) + 1;
        });
        setOccupiedSeats(
          seatMap
        );
        return seatMap;
      } catch (error) {
        /*
         * Allotment module may not exist yet.
         */
        console.warn(
          "Transport allotments not available yet:",
          error
        );
        setOccupiedSeats({});
        return {};
      }
    };
  /* =======================================================
     COLLEGE MAP
  ======================================================= */
  const collegeMap =
    useMemo(
      () =>
        Object.fromEntries(
          colleges.map(
            college => [
              college.id,
              college.name ||
              college.collegeName ||
              ""
            ]
          )
        ),
      [colleges]
    );
  /* =======================================================
     CURRENT ASSIGNMENT
  ======================================================= */
  const getCurrentAssignment =
    vehicleId => {
      const vehicleAssignments =
        assignments.filter(
          item => {
            if (
              item.vehicleId !==
              vehicleId
            ) {
              return false;
            }
            const status =
              normalizeText(
                item.status
              );
            if (
              status ===
              "cancelled" ||
              status ===
              "completed" ||
              status ===
              "inactive"
            ) {
              return false;
            }
            return isDateActive(
              item.fromDate,
              item.toDate
            );
          }
        );
      if (
        vehicleAssignments.length ===
        0
      ) {
        return null;
      }
      /*
       * Temporary replacement gets priority
       * over ordinary route assignment.
       */
      const temporary =
        vehicleAssignments.find(
          item =>
            normalizeText(
              item.assignmentType
            ) === "temporary"
        );
      if (temporary) {
        return temporary;
      }
      const event =
        vehicleAssignments.find(
          item =>
            normalizeText(
              item.assignmentType
            ) === "event"
        );
      if (event) {
        return event;
      }
      return vehicleAssignments[0];
    };
  /* =======================================================
     ASSIGNMENT LABEL
  ======================================================= */
  const getAssignmentLabel =
    vehicle => {
      const assignment =
        getCurrentAssignment(
          vehicle.id
        );
      if (!assignment) {
        return {
          title: "Not Assigned",
          subtitle: "",
          type: "none"
        };
      }
      const type =
        normalizeText(
          assignment.assignmentType
        );
      if (
        type === "temporary"
      ) {
        return {
          title:
            assignment.routeName ||
            "Temporary Assignment",
          subtitle:
            `${
              assignment.fromDate ||
              "-"
            } to ${
              assignment.toDate ||
              "-"
            }`,
          type: "temporary"
        };
      }
      if (
        type === "event"
      ) {
        return {
          title:
            assignment.eventName ||
            "Event Vehicle",
          subtitle:
            `${
              assignment.fromDate ||
              ""
            } ${
              assignment.toDate
                ? `to ${assignment.toDate}`
                : ""
            }`,
          type: "event"
        };
      }
      return {
        title:
          assignment.routeName ||
          assignment.assignmentName ||
          "Assigned",
        subtitle:
          assignment.shift ||
          "",
        type: "route"
      };
    };
  /* =======================================================
     SEAT SUMMARY
  ======================================================= */
  const getSeatSummary =
    vehicle => {
      const total =
        Number(
          vehicle.seatingCapacity ||
          0
        );
      const occupied =
        Number(
          occupiedSeats[
            vehicle.id
          ] || 0
        );
      const available =
        Math.max(
          total - occupied,
          0
        );
      return {
        total,
        occupied,
        available
      };
    };
  /* =======================================================
     DOCUMENT WARNING SUMMARY
  ======================================================= */
  const getDocumentSummary =
    vehicle => {
      const documents =
        Array.isArray(
          vehicle.documents
        )
          ? vehicle.documents
          : [];
      let expired = 0;
      let expiringSoon = 0;
      let valid = 0;
      documents.forEach(item => {
        if (!item.expiryDate) {
          valid += 1;
          return;
        }
        const remaining =
          daysUntil(
            item.expiryDate
          );
        if (
          remaining !== null &&
          remaining < 0
        ) {
          expired += 1;
        } else if (
          remaining !== null &&
          remaining <= 30
        ) {
          expiringSoon += 1;
        } else {
          valid += 1;
        }
      });
      return {
        total:
          documents.length,
        expired,
        expiringSoon,
        valid
      };
    };
  /* =======================================================
     FILTERED VEHICLES
  ======================================================= */
  const filteredVehicles =
    useMemo(() => {
      const search =
        normalizeText(
          searchText
        );
      return vehicles.filter(
        vehicle => {
          const collegeMatch =
            !selectedCollege ||
            vehicle.collegeId ===
              selectedCollege;
          const statusMatch =
            !statusFilter ||
            vehicle.status ===
              statusFilter;
          const typeMatch =
            !typeFilter ||
            vehicle.vehicleType ===
              typeFilter;
          const searchableText = [
            vehicle.vehicleNumber,
            vehicle.registrationNumber,
            vehicle.vehicleName,
            vehicle.vehicleType,
            vehicle.manufacturer,
            vehicle.model,
            vehicle.modelYear,
            vehicle.fuelType,
            vehicle.chassisNumber,
            vehicle.engineNumber,
            vehicle.gpsDeviceId,
            collegeMap[
              vehicle.collegeId
            ]
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          const searchMatch =
            !search ||
            searchableText.includes(
              search
            );
          return (
            collegeMatch &&
            statusMatch &&
            typeMatch &&
            searchMatch
          );
        }
      );
    }, [
      vehicles,
      selectedCollege,
      statusFilter,
      typeFilter,
      searchText,
      collegeMap
    ]);
  /* =======================================================
     DASHBOARD COUNTS
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let totalSeats = 0;
      let occupied = 0;
      let available = 0;
      let active = 0;
      let maintenance = 0;
      let documentAlerts = 0;
      filteredVehicles.forEach(
        vehicle => {
          const seat =
            getSeatSummary(
              vehicle
            );
          totalSeats +=
            seat.total;
          occupied +=
            seat.occupied;
          available +=
            seat.available;
          if (
            vehicle.status ===
              "active" ||
            vehicle.status ===
              "available"
          ) {
            active += 1;
          }
          if (
            vehicle.status ===
            "under_maintenance"
          ) {
            maintenance += 1;
          }
          const docs =
            getDocumentSummary(
              vehicle
            );
          documentAlerts +=
            docs.expired +
            docs.expiringSoon;
        }
      );
      return {
        totalVehicles:
          filteredVehicles.length,
        active,
        maintenance,
        totalSeats,
        occupied,
        available,
        documentAlerts
      };
    }, [
      filteredVehicles,
      occupiedSeats
    ]);
  /* =======================================================
     OPEN ADD MODAL
  ======================================================= */
  const openAddModal = () => {
    if (!canManageVehicles) {
      alert(
        "Student role cannot manage Vehicle Master records."
      );
      return;
    }
    if (!canAdd) {
      alert(
        "You do not have Add permission."
      );
      return;
    }
    setEditingVehicle(null);
    setVehicleForm({
      ...getInitialForm(),
      collegeId:
        isSuperAdmin
          ? selectedCollege || ""
          : currentUserCollegeId || ""
    });
    setShowFormModal(true);
  };
  /* =======================================================
     OPEN EDIT MODAL
  ======================================================= */
  const openEditModal =
    vehicle => {
      if (!canManageVehicles) {
        alert(
          "Student role cannot manage Vehicle Master records."
        );
        return;
      }
      if (!canEdit) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (!canAccessVehicle(vehicle)) {
        alert(
          "You cannot edit this vehicle."
        );
        return;
      }
      setEditingVehicle(
        vehicle
      );
      setVehicleForm({
        collegeId:
          vehicle.collegeId ||
          "",
        vehicleNumber:
          vehicle.vehicleNumber ||
          "",
        registrationNumber:
          vehicle.registrationNumber ||
          "",
        vehicleName:
          vehicle.vehicleName ||
          "",
        vehicleType:
          vehicle.vehicleType ||
          "Bus",
        manufacturer:
          vehicle.manufacturer ||
          "",
        model:
          vehicle.model ||
          "",
        modelYear:
          vehicle.modelYear ||
          "",
        fuelType:
          vehicle.fuelType ||
          "Diesel",
        seatingCapacity:
          vehicle.seatingCapacity ||
          "",
        chassisNumber:
          vehicle.chassisNumber ||
          "",
        engineNumber:
          vehicle.engineNumber ||
          "",
        ownershipType:
          vehicle.ownershipType ||
          "Owned",
        purchaseDate:
          vehicle.purchaseDate ||
          "",
        gpsDeviceId:
          vehicle.gpsDeviceId ||
          "",
        contactNumber:
          vehicle.contactNumber ||
          "",
        status:
          vehicle.status ||
          "available",
        remarks:
          vehicle.remarks ||
          "",
        documents:
          Array.isArray(
            vehicle.documents
          )
            ? vehicle.documents.map(
                item => ({
                  ...item,
                  file: null
                })
              )
            : []
      });
      setShowFormModal(true);
    };
  /* =======================================================
     FORM CHANGE
  ======================================================= */
  const handleFormChange =
    e => {
      if (!canMutateVehicleForm()) {
        return;
      }
      const {
        name,
        value
      } = e.target;
      setVehicleForm(
        previous => ({
          ...previous,
          [name]: value
        })
      );
    };
  /* =======================================================
     ADD DOCUMENT ROW
  ======================================================= */
  const addDocumentRow = () => {
    if (!canMutateVehicleForm()) {
      alert(
        editingVehicle
          ? "Edit permission is required to change vehicle documents."
          : "Add permission is required to add vehicle documents."
      );
      return;
    }
    setVehicleForm(
      previous => ({
        ...previous,
        documents: [
          ...previous.documents,
          makeEmptyDocument()
        ]
      })
    );
  };
  /* =======================================================
     DOCUMENT FIELD CHANGE
  ======================================================= */
  const updateDocument =
    (
      index,
      field,
      value
    ) => {
      if (!canMutateVehicleForm()) {
        return;
      }
      setVehicleForm(
        previous => {
          const documents =
            [...previous.documents];
          documents[index] = {
            ...documents[index],
            [field]: value
          };
          return {
            ...previous,
            documents
          };
        }
      );
    };
  /* =======================================================
     DOCUMENT FILE CHANGE
  ======================================================= */
  const handleDocumentFile =
    (
      index,
      file
    ) => {
      if (!canMutateVehicleForm()) {
        return;
      }
      setVehicleForm(
        previous => {
          const documents =
            [...previous.documents];
          documents[index] = {
            ...documents[index],
            file:
              file || null,
            fileName:
              file
                ? file.name
                : documents[index]
                    .fileName
          };
          return {
            ...previous,
            documents
          };
        }
      );
    };
  /* =======================================================
     REMOVE DOCUMENT ROW
  ======================================================= */
  const removeDocumentRow =
    async index => {
      if (!canMutateVehicleForm()) {
        alert(
          editingVehicle
            ? "Edit permission is required to remove vehicle documents."
            : "Add permission is required to change vehicle documents."
        );
        return;
      }
      const item =
        vehicleForm.documents[
          index
        ];
      if (
        item?.storagePath &&
        editingVehicle
      ) {
        const confirmed =
          window.confirm(
            "Remove this attached document?"
          );
        if (!confirmed) {
          return;
        }
        try {
          await deleteObject(
            storageRef(
              storage,
              item.storagePath
            )
          );
        } catch (error) {
          console.warn(
            "Old document file could not be removed:",
            error
          );
        }
      }
      setVehicleForm(
        previous => ({
          ...previous,
          documents:
            previous.documents.filter(
              (_, itemIndex) =>
                itemIndex !== index
            )
        })
      );
    };
  /* =======================================================
     UPLOAD DOCUMENTS
  ======================================================= */
  const uploadVehicleDocuments =
    async (
      vehicleId,
      documents
    ) => {
      const finalDocuments = [];
      for (
        let index = 0;
        index < documents.length;
        index += 1
      ) {
        const item =
          documents[index];
        let finalItem = {
          ...item
        };
        delete finalItem.file;
        if (item.file) {
          setUploadingDocumentIndex(
            index
          );
          const safeName =
            cleanFileName(
              item.file.name
            );
          const path =
            `transport/vehicles/${vehicleId}/documents/${Date.now()}_${index}_${safeName}`;
          const fileReference =
            storageRef(
              storage,
              path
            );
          await uploadBytes(
            fileReference,
            item.file
          );
          const downloadURL =
            await getDownloadURL(
              fileReference
            );
          /*
           * Delete replaced old document after successful new upload.
           */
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
                "Previous file delete warning:",
                error
              );
            }
          }
          finalItem = {
            ...finalItem,
            fileName:
              item.file.name,
            fileURL:
              downloadURL,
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
     VALIDATE VEHICLE
  ======================================================= */
  const validateVehicle = () => {
    if (!canManageVehicles) {
      alert(
        "Student role cannot manage Vehicle Master records."
      );
      return false;
    }
    if (
      !vehicleForm.collegeId
    ) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (
      !vehicleForm.vehicleNumber.trim()
    ) {
      alert(
        "Please enter Bus / Vehicle Number."
      );
      return false;
    }
    if (
      !vehicleForm.registrationNumber.trim()
    ) {
      alert(
        "Please enter Registration Number."
      );
      return false;
    }
    if (
      Number(
        vehicleForm.seatingCapacity
      ) <= 0
    ) {
      alert(
        "Please enter valid seating capacity."
      );
      return false;
    }
    const duplicateVehicleNumber =
      vehicles.some(
        vehicle =>
          vehicle.id !==
            editingVehicle?.id &&
          normalizeText(
            vehicle.vehicleNumber
          ) ===
            normalizeText(
              vehicleForm.vehicleNumber
            )
      );
    if (duplicateVehicleNumber) {
      alert(
        "This Bus / Vehicle Number is already registered."
      );
      return false;
    }
    const duplicateRegistration =
      vehicles.some(
        vehicle =>
          vehicle.id !==
            editingVehicle?.id &&
          normalizeText(
            vehicle.registrationNumber
          ) ===
            normalizeText(
              vehicleForm.registrationNumber
            )
      );
    if (duplicateRegistration) {
      alert(
        "This Registration Number is already registered."
      );
      return false;
    }
    if (
      !canAccessCollege(
        vehicleForm.collegeId
      )
    ) {
      alert(
        "You cannot create or move a vehicle outside your assigned college."
      );
      return false;
    }
    return true;
  };
  /* =======================================================
     SAVE VEHICLE
  ======================================================= */
  const saveVehicle =
    async e => {
      e.preventDefault();
      if (!canManageVehicles) {
        alert(
          "Student role cannot manage Vehicle Master records."
        );
        return;
      }
      if (
        editingVehicle &&
        !canAccessVehicle(
          editingVehicle
        )
      ) {
        alert(
          "You cannot update this vehicle."
        );
        return;
      }
      if (
        editingVehicle
          ? !canEdit
          : !canAdd
      ) {
        alert(
          editingVehicle
            ? "You do not have Edit permission."
            : "You do not have Add permission."
        );
        return;
      }
      if (!validateVehicle()) {
        return;
      }
      try {
        setSaving(true);
        const baseData = {
          collegeId:
            vehicleForm.collegeId,
          vehicleNumber:
            vehicleForm.vehicleNumber.trim(),
          registrationNumber:
            vehicleForm.registrationNumber.trim(),
          vehicleName:
            vehicleForm.vehicleName.trim(),
          vehicleType:
            vehicleForm.vehicleType,
          manufacturer:
            vehicleForm.manufacturer.trim(),
          model:
            vehicleForm.model.trim(),
          modelYear:
            vehicleForm.modelYear,
          fuelType:
            vehicleForm.fuelType,
          seatingCapacity:
            Number(
              vehicleForm.seatingCapacity
            ),
          chassisNumber:
            vehicleForm.chassisNumber.trim(),
          engineNumber:
            vehicleForm.engineNumber.trim(),
          ownershipType:
            vehicleForm.ownershipType,
          purchaseDate:
            vehicleForm.purchaseDate,
          gpsDeviceId:
            vehicleForm.gpsDeviceId.trim(),
          contactNumber:
            vehicleForm.contactNumber.trim(),
          status:
            vehicleForm.status,
          remarks:
            vehicleForm.remarks.trim(),
          updatedAt:
            serverTimestamp(),
          updatedAtText:
            new Date().toISOString()
        };
        let vehicleId;
        /* ================= EDIT ================= */
        if (editingVehicle) {
          vehicleId =
            editingVehicle.id;
          await setDoc(
            doc(
              db,
              "transport_vehicles",
              vehicleId
            ),
            baseData,
            {
              merge: true
            }
          );
        } else {
          /* ================= ADD ================= */
          const newVehicle =
            await addDoc(
              collection(
                db,
                "transport_vehicles"
              ),
              {
                ...baseData,
                createdAt:
                  serverTimestamp(),
                createdAtText:
                  new Date().toISOString(),
                createdBy:
                  currentERPUser?.id ||
                  auth.currentUser?.uid ||
                  "",
                documents: []
              }
            );
          vehicleId =
            newVehicle.id;
        }
        /* ================= DOCUMENTS ================= */
        const uploadedDocuments =
          await uploadVehicleDocuments(
            vehicleId,
            vehicleForm.documents
          );
        await setDoc(
          doc(
            db,
            "transport_vehicles",
            vehicleId
          ),
          {
            documents:
              uploadedDocuments,
            updatedAt:
              serverTimestamp(),
            updatedAtText:
              new Date().toISOString()
          },
          {
            merge: true
          }
        );
        alert(
          editingVehicle
            ? "Vehicle updated successfully."
            : "Vehicle registered successfully."
        );
        setShowFormModal(false);
        setEditingVehicle(null);
        setVehicleForm(
          getInitialForm()
        );
        await fetchVehicles();
      } catch (error) {
        console.error(
          "Vehicle Save Error:",
          error
        );
        alert(
          error.message
        );
      } finally {
        setSaving(false);
        setUploadingDocumentIndex(
          null
        );
      }
    };
  /* =======================================================
     DELETE VEHICLE
  ======================================================= */
  const deleteVehicle =
    async vehicle => {
      if (!canManageVehicles) {
        alert(
          "Student role cannot manage Vehicle Master records."
        );
        return;
      }
      if (!canDelete) {
        alert(
          "You do not have Delete permission."
        );
        return;
      }
      if (!canAccessVehicle(vehicle)) {
        alert(
          "You cannot delete this vehicle."
        );
        return;
      }
      const activeAssignment =
        getCurrentAssignment(
          vehicle.id
        );
      if (activeAssignment) {
        alert(
          "This vehicle currently has an active Route / Event / Temporary assignment. Remove or end its assignment from Assign Vehicle before deleting it."
        );
        return;
      }
      const seat =
        getSeatSummary(
          vehicle
        );
      if (
        seat.occupied > 0
      ) {
        alert(
          `This vehicle still has ${seat.occupied} active transport allotment(s). Reassign them before deleting the vehicle.`
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete vehicle "${vehicle.vehicleNumber}"?\n\nThis action cannot be undone.`
        );
      if (!confirmed) {
        return;
      }
      try {
        setPageLoading(true);
        const documents =
          Array.isArray(
            vehicle.documents
          )
            ? vehicle.documents
            : [];
        for (
          const item of documents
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
            "transport_vehicles",
            vehicle.id
          )
        );
        setViewVehicle(null);
        await fetchVehicles();
        alert(
          "Vehicle deleted successfully."
        );
      } catch (error) {
        console.error(
          "Vehicle Delete Error:",
          error
        );
        alert(
          error.message
        );
      } finally {
        setPageLoading(false);
      }
    };
  /* =======================================================
     EXPORT VEHICLES
  ======================================================= */
  const exportVehicles = () => {
    if (!canManageVehicles) {
      alert(
        "Student role does not have access to Vehicle Master export."
      );
      return;
    }
    if (!canExport) {
      alert(
        "You do not have Export permission."
      );
      return;
    }
    if (
      filteredVehicles.length ===
      0
    ) {
      alert(
        "No vehicles available to export."
      );
      return;
    }
    const rows =
      filteredVehicles.map(
        (
          vehicle,
          index
        ) => {
          const seats =
            getSeatSummary(
              vehicle
            );
          const assignment =
            getAssignmentLabel(
              vehicle
            );
          const docs =
            getDocumentSummary(
              vehicle
            );
          return {
            "S.No.":
              index + 1,
            "College":
              collegeMap[
                vehicle.collegeId
              ] || "",
            "Vehicle No.":
              vehicle.vehicleNumber ||
              "",
            "Registration No.":
              vehicle.registrationNumber ||
              "",
            "Vehicle Name":
              vehicle.vehicleName ||
              "",
            "Vehicle Type":
              vehicle.vehicleType ||
              "",
            "Manufacturer":
              vehicle.manufacturer ||
              "",
            "Model":
              vehicle.model ||
              "",
            "Model Year":
              vehicle.modelYear ||
              "",
            "Fuel":
              vehicle.fuelType ||
              "",
            "Total Seats":
              seats.total,
            "Occupied Seats":
              seats.occupied,
            "Available Seats":
              seats.available,
            "Current Assignment":
              assignment.title,
            "Assignment Details":
              assignment.subtitle,
            "Ownership":
              vehicle.ownershipType ||
              "",
            "Chassis No.":
              vehicle.chassisNumber ||
              "",
            "Engine No.":
              vehicle.engineNumber ||
              "",
            "GPS Device":
              vehicle.gpsDeviceId ||
              "",
            "Documents":
              docs.total,
            "Document Alerts":
              docs.expired +
              docs.expiringSoon,
            "Status":
              vehicle.status ||
              ""
          };
        }
      );
    const worksheet =
      XLSX.utils.json_to_sheet(
        rows
      );
    worksheet["!cols"] = [
      { wch: 7 },
      { wch: 25 },
      { wch: 16 },
      { wch: 18 },
      { wch: 20 },
      { wch: 15 },
      { wch: 16 },
      { wch: 16 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 25 },
      { wch: 25 },
      { wch: 14 },
      { wch: 20 },
      { wch: 20 },
      { wch: 18 },
      { wch: 12 },
      { wch: 16 },
      { wch: 15 }
    ];
    const workbook =
      XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Vehicles"
    );
    XLSX.writeFile(
      workbook,
      `Transportation_Vehicles_${todayText()}.xlsx`
    );
  };
  /* =======================================================
     RESET FILTERS
  ======================================================= */
  const clearFilters = () => {
    setSearchText("");
    setStatusFilter("");
    setTypeFilter("");
    if (isSuperAdmin) {
      setSelectedCollege("");
    } else {
      setSelectedCollege(
        currentUserCollegeId ||
        ""
      );
    }
  };
  /* =======================================================
     OPEN VEHICLE DOCUMENT
  ======================================================= */
  const openVehicleDocument =
    fileURL => {
      if (!canDownload) {
        alert(
          "You do not have Download permission."
        );
        return;
      }
      if (!fileURL) {
        return;
      }
      window.open(
        fileURL,
        "_blank",
        "noopener,noreferrer"
      );
    };
  /* =======================================================
     DOCUMENT STATUS BADGE
  ======================================================= */
  const getDocumentBadge =
    item => {
      if (!item.expiryDate) {
        return (
          <span className="badge bg-secondary">
            No Expiry
          </span>
        );
      }
      const remaining =
        daysUntil(
          item.expiryDate
        );
      if (
        remaining !== null &&
        remaining < 0
      ) {
        return (
          <span className="badge bg-danger">
            Expired
          </span>
        );
      }
      if (
        remaining !== null &&
        remaining <= 30
      ) {
        return (
          <span className="badge bg-warning text-dark">
            {remaining} Day(s) Left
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
        case "available":
          return (
            <span className="badge bg-info">
              Available
            </span>
          );
        case "under_maintenance":
          return (
            <span className="badge bg-warning text-dark">
              Under Maintenance
            </span>
          );
        case "out_of_service":
          return (
            <span className="badge bg-danger">
              Out of Service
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
     PERMISSION LOADING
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
              Vehicle Management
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
              <div className="text-muted mt-2">
                Loading Vehicle Management...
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
              Vehicle Management
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Vehicle Management.
              </div>
              <small className="d-block">
                Active Role:{" "}
                <strong>
                  {activeRole}
                </strong>
              </small>
              <small className="d-block">
                Page:{" "}
                <strong>
                  {pagePath}
                </strong>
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
            Vehicle Management
          </li>
        </ol>
      </div>
      <div className="content-wrapper">
        {/* =================================================
            SCOPE ERROR
        ================================================= */}
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}
        {/* =================================================
            INFO
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Vehicle Master:
          </strong>{" "}
          Register and manage vehicles, seating capacity,
          availability and compliance documents here.
          {" "}
          Route, temporary replacement, alternate vehicle
          and event assignments will be managed from{" "}
          <strong>
            Assign Vehicle
          </strong>.
        </div>
        {/* =================================================
            SUMMARY
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Vehicles
                </small>
                <h4 className="mb-0">
                  {dashboard.totalVehicles}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Available / Active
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
                  Total Seats
                </small>
                <h4 className="mb-0">
                  {dashboard.totalSeats}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Available Seats
                </small>
                <h4 className="mb-0 text-info">
                  {dashboard.available}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Maintenance
                </small>
                <h4 className="mb-0 text-warning">
                  {dashboard.maintenance}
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
                <h4 className="mb-0 text-danger">
                  {dashboard.documentAlerts}
                </h4>
              </div>
            </div>
          </div>
        </div>
        {/* =================================================
            FILTER CARD
        ================================================= */}
        <div className="card mb-3">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center flex-wrap">
              <div className="card-title mb-0">
                <u>
                  Vehicle Search & Filter
                </u>
              </div>
              <div className="d-flex flex-wrap">
                {canManageVehicles &&
                  canAdd && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={
                      openAddModal
                    }
                  >
                    + Add Vehicle
                  </button>
                )}
                {canManageVehicles &&
                  canExport && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm mr-2"
                    onClick={
                      exportVehicles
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
                        selectedCollege
                      }
                      onChange={
                        e =>
                          setSelectedCollege(
                            e.target.value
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
                            {college.name || college.collegeName || college.id}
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
                        currentERPUser
                          ?.collegeName ||
                        ""
                      }
                    />
                  )}
                </div>
              </div>
              {/* ================= TYPE ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Vehicle Type
                  </label>
                  <select
                    className="form-control"
                    value={
                      typeFilter
                    }
                    onChange={
                      e =>
                        setTypeFilter(
                          e.target.value
                        )
                    }
                  >
                    <option value="">
                      All Types
                    </option>
                    {vehicleTypes.map(
                      item => (
                        <option
                          key={item}
                          value={item}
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
                      statusFilter
                    }
                    onChange={
                      e =>
                        setStatusFilter(
                          e.target.value
                        )
                    }
                  >
                    <option value="">
                      All Status
                    </option>
                    {vehicleStatuses.map(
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
              {/* ================= SEARCH ================= */}
              <div className="col-xl-5 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Search Vehicle
                  </label>
                  <input
                    className="form-control"
                    placeholder="Bus No, Registration, Model, Chassis, Engine, GPS..."
                    value={
                      searchText
                    }
                    onChange={
                      e =>
                        setSearchText(
                          e.target.value
                        )
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* =================================================
            VEHICLE LIST
        ================================================= */}
        <div className="card">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center">
              <div className="card-title mb-0">
                <u>
                  Registered Vehicles
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredVehicles.length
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
                <div className="mt-2 text-muted">
                  Loading vehicles...
                </div>
              </div>
            ) : (
              <table
                className="table table-bordered table-hover align-middle mb-0"
                style={{
                  minWidth: "1550px"
                }}
              >
                <thead>
                  <tr>
                    <th>
                      #
                    </th>
                    <th>
                      Bus / Vehicle
                    </th>
                    <th>
                      Registration
                    </th>
                    <th>
                      Type
                    </th>
                    <th>
                      Model
                    </th>
                    <th>
                      Fuel
                    </th>
                    <th>
                      Seats
                    </th>
                    <th>
                      Available
                    </th>
                    <th>
                      Current Assignment
                    </th>
                    <th>
                      Documents
                    </th>
                    <th>
                      Status
                    </th>
                    <th
                      style={{
                        minWidth: "170px"
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVehicles.map(
                    (
                      vehicle,
                      index
                    ) => {
                      const seats =
                        getSeatSummary(
                          vehicle
                        );
                      const assignment =
                        getAssignmentLabel(
                          vehicle
                        );
                      const docs =
                        getDocumentSummary(
                          vehicle
                        );
                      return (
                        <tr
                          key={
                            vehicle.id
                          }
                        >
                          <td>
                            {index + 1}
                          </td>
                          <td>
                            <strong>
                              {
                                vehicle.vehicleNumber ||
                                "-"
                              }
                            </strong>
                            {vehicle.vehicleName && (
                              <div className="small text-muted">
                                {
                                  vehicle.vehicleName
                                }
                              </div>
                            )}
                          </td>
                          <td>
                            {
                              vehicle.registrationNumber ||
                              "-"
                            }
                          </td>
                          <td>
                            {
                              vehicle.vehicleType ||
                              "-"
                            }
                          </td>
                          <td>
                            {
                              [
                                vehicle.manufacturer,
                                vehicle.model,
                                vehicle.modelYear
                              ]
                                .filter(Boolean)
                                .join(" ") ||
                              "-"
                            }
                          </td>
                          <td>
                            {
                              vehicle.fuelType ||
                              "-"
                            }
                          </td>
                          <td>
                            <strong>
                              {
                                seats.occupied
                              }
                            </strong>
                            {" / "}
                            {
                              seats.total
                            }
                          </td>
                          <td>
                            <span
                              className={
                                seats.available > 0
                                  ? "badge bg-success"
                                  : "badge bg-danger"
                              }
                            >
                              {
                                seats.available
                              }
                            </span>
                          </td>
                          <td>
                            {assignment.type ===
                              "none" ? (
                              <span className="badge bg-secondary">
                                Not Assigned
                              </span>
                            ) : (
                              <>
                                <strong>
                                  {
                                    assignment.title
                                  }
                                </strong>
                                {assignment.subtitle && (
                                  <div className="small text-muted">
                                    {
                                      assignment.subtitle
                                    }
                                  </div>
                                )}
                                {assignment.type ===
                                  "temporary" && (
                                  <span className="badge bg-warning text-dark mt-1">
                                    Temporary Bus
                                  </span>
                                )}
                                {assignment.type ===
                                  "event" && (
                                  <span className="badge bg-info mt-1">
                                    Event
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td>
                            <div>
                              Total:{" "}
                              <strong>
                                {docs.total}
                              </strong>
                            </div>
                            {docs.expired > 0 && (
                              <span className="badge bg-danger mr-1">
                                {
                                  docs.expired
                                } Expired
                              </span>
                            )}
                            {docs.expiringSoon >
                              0 && (
                              <span className="badge bg-warning text-dark">
                                {
                                  docs.expiringSoon
                                } Expiring
                              </span>
                            )}
                          </td>
                          <td>
                            {renderStatus(
                              vehicle.status
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-info btn-sm mr-1"
                              onClick={() =>
                                setViewVehicle(
                                  vehicle
                                )
                              }
                            >
                              View
                            </button>
                            {canManageVehicles &&
                              canEdit && (
                              <button
                                type="button"
                                className="btn btn-warning btn-sm mr-1"
                                onClick={() =>
                                  openEditModal(
                                    vehicle
                                  )
                                }
                              >
                                Edit
                              </button>
                            )}
                            {canManageVehicles &&
                              canDelete && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  deleteVehicle(
                                    vehicle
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
                  {filteredVehicles.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="12"
                        className="text-center text-muted py-5"
                      >
                        No vehicles found.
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
      {showFormModal &&
        canManageVehicles && (
        <div
          className="modal fade show d-block"
          style={{
            background: "#00000080",
            position: "fixed",
            inset: 0,
            zIndex: 1060,
            overflow: "hidden",
            padding: "10px"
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
              style={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }}
              onSubmit={
                saveVehicle
              }
            >
              {/* ================= HEADER ================= */}
              <div className="modal-header">
                <h5 className="modal-title">
                  {
                    editingVehicle
                      ? `Edit Vehicle - ${editingVehicle.vehicleNumber}`
                      : "Register New Vehicle"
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
                    fontSize: "28px",
                    lineHeight: "1",
                    opacity: 1,
                    color: "#fff",
                    textShadow: "none"
                  }}
                >
                  &times;
                </button>
              </div>
              {/* ================= BODY ================= */}
              <div
                className="modal-body"
                style={{
                  overflowY: "auto",
                  overflowX: "auto",
                  WebkitOverflowScrolling: "touch",
                  flex: "1 1 auto",
                  minHeight: 0,
                  maxHeight: "none"
                }}
              >
                {/* =========================================
                    BASIC INFORMATION
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Vehicle Information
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
                                vehicleForm.collegeId
                              }
                              onChange={
                                handleFormChange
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
                                      college.name ||
                                      college.collegeName ||
                                      college.id
                                    }
                                  </option>
                                )
                              )}
                            </select>
                          ) : (
                            <input
                              className="form-control"
                              value={
                                collegeMap[
                                  currentUserCollegeId
                                ] ||
                                currentERPUser
                                  ?.collegeName ||
                                ""
                              }
                              readOnly
                            />
                          )}
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Bus / Vehicle Number *
                          </label>
                          <input
                            className="form-control"
                            name="vehicleNumber"
                            placeholder="Example: BUS-01"
                            value={
                              vehicleForm.vehicleNumber
                            }
                            onChange={
                              handleFormChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Registration Number *
                          </label>
                          <input
                            className="form-control"
                            name="registrationNumber"
                            placeholder="Example: UP65 AB 1234"
                            value={
                              vehicleForm.registrationNumber
                            }
                            onChange={
                              handleFormChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Vehicle Name
                          </label>
                          <input
                            className="form-control"
                            name="vehicleName"
                            placeholder="Example: College Bus 01"
                            value={
                              vehicleForm.vehicleName
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Vehicle Type *
                          </label>
                          <select
                            className="form-control"
                            name="vehicleType"
                            value={
                              vehicleForm.vehicleType
                            }
                            onChange={
                              handleFormChange
                            }
                          >
                            {vehicleTypes.map(
                              item => (
                                <option
                                  key={item}
                                  value={item}
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Fuel Type
                          </label>
                          <select
                            className="form-control"
                            name="fuelType"
                            value={
                              vehicleForm.fuelType
                            }
                            onChange={
                              handleFormChange
                            }
                          >
                            {fuelTypes.map(
                              item => (
                                <option
                                  key={item}
                                  value={item}
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Manufacturer
                          </label>
                          <input
                            className="form-control"
                            name="manufacturer"
                            placeholder="Tata / Ashok Leyland / etc."
                            value={
                              vehicleForm.manufacturer
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Model
                          </label>
                          <input
                            className="form-control"
                            name="model"
                            value={
                              vehicleForm.model
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Model Year
                          </label>
                          <input
                            type="number"
                            className="form-control"
                            name="modelYear"
                            placeholder="2025"
                            value={
                              vehicleForm.modelYear
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Seating Capacity *
                          </label>
                          <input
                            type="number"
                            min="1"
                            className="form-control"
                            name="seatingCapacity"
                            value={
                              vehicleForm.seatingCapacity
                            }
                            onChange={
                              handleFormChange
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Ownership
                          </label>
                          <select
                            className="form-control"
                            name="ownershipType"
                            value={
                              vehicleForm.ownershipType
                            }
                            onChange={
                              handleFormChange
                            }
                          >
                            {ownershipTypes.map(
                              item => (
                                <option
                                  key={item}
                                  value={item}
                                >
                                  {item}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Purchase / Joining Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="purchaseDate"
                            value={
                              vehicleForm.purchaseDate
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Chassis Number
                          </label>
                          <input
                            className="form-control"
                            name="chassisNumber"
                            value={
                              vehicleForm.chassisNumber
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Engine Number
                          </label>
                          <input
                            className="form-control"
                            name="engineNumber"
                            value={
                              vehicleForm.engineNumber
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            GPS Device ID
                          </label>
                          <input
                            className="form-control"
                            name="gpsDeviceId"
                            placeholder="Optional"
                            value={
                              vehicleForm.gpsDeviceId
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Vehicle / Emergency Contact
                          </label>
                          <input
                            className="form-control"
                            name="contactNumber"
                            value={
                              vehicleForm.contactNumber
                            }
                            onChange={
                              handleFormChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Vehicle Status
                          </label>
                          <select
                            className="form-control"
                            name="status"
                            value={
                              vehicleForm.status
                            }
                            onChange={
                              handleFormChange
                            }
                          >
                            {vehicleStatuses.map(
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
                      <div className="col-md-8">
                        <div className="form-group">
                          <label>
                            Remarks
                          </label>
                          <textarea
                            className="form-control"
                            rows="2"
                            name="remarks"
                            value={
                              vehicleForm.remarks
                            }
                            onChange={
                              handleFormChange
                            }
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
                        Vehicle Documents
                      </div>
                      <button
                        type="button"
                        className="btn btn-info btn-sm"
                        onClick={
                          addDocumentRow
                        }
                      >
                        + Add Document
                      </button>
                    </div>
                  </div>
                  <div className="card-body">
                    {vehicleForm.documents.length ===
                      0 && (
                      <div className="alert alert-light border">
                        No documents added yet.
                      </div>
                    )}
                    {vehicleForm.documents.map(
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
                                    {documentTypes.map(
                                      type => (
                                        <option
                                          key={
                                            type
                                          }
                                          value={
                                            type
                                          }
                                        >
                                          {
                                            type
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
                                    Action
                                  </label>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-block"
                                    onClick={() =>
                                      removeDocumentRow(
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
                                    Attach Document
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
                                      Current:{" "}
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
                                    <button
                                      type="button"
                                      className="btn btn-outline-info btn-sm"
                                      onClick={() =>
                                        openVehicleDocument(
                                          item.fileURL
                                        )
                                      }
                                    >
                                      View Current Document
                                    </button>
                                  ) : (
                                    <small className="text-muted">
                                      Download permission required to open document.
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
              </div>
              {/* ================= FOOTER ================= */}
              <div
                className="modal-footer"
                style={{
                  flex: "0 0 auto",
                  flexWrap: "wrap",
                  paddingBottom:
                    "calc(1rem + env(safe-area-inset-bottom))"
                }}
              >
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
                      : editingVehicle
                        ? "Update Vehicle"
                        : "Register Vehicle"
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          VIEW VEHICLE
      =================================================== */}
      {viewVehicle &&
        canAccessVehicle(
          viewVehicle
        ) && (
        <div
          className="modal fade show d-block"
          style={{
            background: "#00000080",
            position: "fixed",
            inset: 0,
            zIndex: 1050,
            overflow: "hidden",
            padding: "10px"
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
                height: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }}
            >
              <div className="modal-header">
                <h5 className="modal-title">
                  Vehicle Details -{" "}
                  {
                    viewVehicle.vehicleNumber
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewVehicle(
                      null
                    )
                  }
                  style={{
                    fontSize: "28px",
                    lineHeight: "1",
                    opacity: 1,
                    color: "#fff",
                    textShadow: "none"
                  }}
                >
                  &times;
                </button>
              </div>
              <div
                className="modal-body"
                style={{
                  overflowY: "auto",
                  overflowX: "auto",
                  WebkitOverflowScrolling: "touch",
                  flex: "1 1 auto",
                  minHeight: 0,
                  maxHeight: "none"
                }}
              >
                {(() => {
                  const seats =
                    getSeatSummary(
                      viewVehicle
                    );
                  const assignment =
                    getAssignmentLabel(
                      viewVehicle
                    );
                  return (
                    <>
                      <div className="row gutters">
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Total Seats
                              </small>
                              <h4>
                                {seats.total}
                              </h4>
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Occupied
                              </small>
                              <h4 className="text-warning">
                                {seats.occupied}
                              </h4>
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Available
                              </small>
                              <h4 className="text-success">
                                {seats.available}
                              </h4>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="card mb-3">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Vehicle Information
                          </div>
                        </div>
                        <div className="card-body">
                          <div className="row">
                            <div className="col-md-4 mb-2">
                              <strong>
                                College:
                              </strong>
                              <br />
                              {
                                collegeMap[
                                  viewVehicle.collegeId
                                ] ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Registration:
                              </strong>
                              <br />
                              {
                                viewVehicle.registrationNumber ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Type:
                              </strong>
                              <br />
                              {
                                viewVehicle.vehicleType ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Manufacturer:
                              </strong>
                              <br />
                              {
                                viewVehicle.manufacturer ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Model:
                              </strong>
                              <br />
                              {
                                viewVehicle.model ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Model Year:
                              </strong>
                              <br />
                              {
                                viewVehicle.modelYear ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Fuel:
                              </strong>
                              <br />
                              {
                                viewVehicle.fuelType ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Chassis:
                              </strong>
                              <br />
                              {
                                viewVehicle.chassisNumber ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Engine:
                              </strong>
                              <br />
                              {
                                viewVehicle.engineNumber ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Ownership:
                              </strong>
                              <br />
                              {
                                viewVehicle.ownershipType ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                GPS Device:
                              </strong>
                              <br />
                              {
                                viewVehicle.gpsDeviceId ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-2">
                              <strong>
                                Status:
                              </strong>
                              <br />
                              {
                                renderStatus(
                                  viewVehicle.status
                                )
                              }
                            </div>
                          </div>
                        </div>
                      </div>
                      {/* ================= ASSIGNMENT ================= */}
                      <div className="card mb-3">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Current Assignment
                          </div>
                        </div>
                        <div className="card-body">
                          {assignment.type ===
                            "none" ? (
                            <div className="alert alert-light border mb-0">
                              This vehicle is currently not assigned.
                            </div>
                          ) : (
                            <div className="alert alert-info mb-0">
                              <strong>
                                {
                                  assignment.title
                                }
                              </strong>
                              {assignment.subtitle && (
                                <>
                                  <br />
                                  {
                                    assignment.subtitle
                                  }
                                </>
                              )}
                            </div>
                          )}
                          <small className="text-muted d-block mt-2">
                            Route, Event, Temporary Bus and Alternate Bus
                            assignments are controlled from the
                            <strong> Assign Vehicle </strong>
                            module.
                          </small>
                        </div>
                      </div>
                      {/* ================= DOCUMENTS ================= */}
                      <div className="card">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Vehicle Documents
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
                              {
                                (
                                  viewVehicle.documents ||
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
                                          item.issueDate ||
                                          "-"
                                        }
                                      </td>
                                      <td>
                                        {
                                          item.expiryDate ||
                                          "-"
                                        }
                                      </td>
                                      <td>
                                        {
                                          getDocumentBadge(
                                            item
                                          )
                                        }
                                      </td>
                                      <td>
                                        {item.fileURL ? (
                                          canDownload ? (
                                            <button
                                              type="button"
                                              className="btn btn-info btn-sm"
                                              onClick={() =>
                                                openVehicleDocument(
                                                  item.fileURL
                                                )
                                              }
                                            >
                                              View
                                            </button>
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
                                )
                              }
                              {
                                (
                                  viewVehicle.documents ||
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
                                )
                              }
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
              <div
                className="modal-footer"
                style={{
                  flex: "0 0 auto",
                  flexWrap: "wrap",
                  paddingBottom:
                    "calc(1rem + env(safe-area-inset-bottom))"
                }}
              >
                {canManageVehicles &&
                  canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const vehicle =
                        viewVehicle;
                      setViewVehicle(
                        null
                      );
                      openEditModal(
                        vehicle
                      );
                    }}
                  >
                    Edit Vehicle
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setViewVehicle(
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
export default VehicleManagement;
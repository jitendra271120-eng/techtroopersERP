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
  runTransaction,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";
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
const clean = value => {
  return String(value ?? "").trim();
};
const normalizeRole = role => {
  return clean(
    typeof role === "object"
      ? role?.value ||
        role?.name ||
        role?.label
      : role
  )
    .toLowerCase()
    .replace(
      /[\s_-]/g,
      ""
    );
};
const unique = values => {
  return Array.from(
    new Set(
      (values || [])
        .filter(Boolean)
        .map(value =>
          String(value).trim()
        )
        .filter(Boolean)
    )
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
const monthLabel = value => {
  if (!value) {
    return "";
  }
  try {
    return new Date(
      `${value}T00:00:00`
    ).toLocaleDateString(
      "en-IN",
      {
        month: "long",
        year: "numeric"
      }
    );
  } catch {
    return value;
  }
};
/* =========================================================
   ADD MONTHS WHILE PRESERVING START DAY
========================================================= */
const addMonthsPreserveDay = (
  dateString,
  monthsToAdd
) => {
  if (!dateString) {
    return "";
  }
  const [
    year,
    month,
    day
  ] =
    dateString
      .split("-")
      .map(Number);
  const target =
    new Date(
      year,
      month - 1 +
        monthsToAdd,
      1
    );
  const lastDay =
    new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0
    ).getDate();
  target.setDate(
    Math.min(
      day,
      lastDay
    )
  );
  const y =
    target.getFullYear();
  const m =
    String(
      target.getMonth() + 1
    ).padStart(
      2,
      "0"
    );
  const d =
    String(
      target.getDate()
    ).padStart(
      2,
      "0"
    );
  return `${y}-${m}-${d}`;
};
/* =========================================================
   ADD YEARS
========================================================= */
const addYearsPreserveDay = (
  dateString,
  yearsToAdd
) => {
  if (!dateString) {
    return "";
  }
  const [
    year,
    month,
    day
  ] =
    dateString
      .split("-")
      .map(Number);
  const targetYear =
    year +
    yearsToAdd;
  const lastDay =
    new Date(
      targetYear,
      month,
      0
    ).getDate();
  return [
    targetYear,
    String(month).padStart(2, "0"),
    String(
      Math.min(
        day,
        lastDay
      )
    ).padStart(2, "0")
  ].join("-");
};
/* =========================================================
   DATE ACTIVE
========================================================= */
const dateIsActive = (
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
/* =========================================================
   STUDENT BUS FACILITY DETECTION
   Supports different possible fields already present in ERP.
========================================================= */
const hasBusFacility = person => {
  if (!person) {
    return false;
  }
  const possibleValues = [
    person.facility,
    person.facilityOpted,
    person.facilityOpt,
    person.facilities,
    person.selectedFacilities,
    person.optedFacilities,
    person.transportFacility
  ];
  const text =
    possibleValues
      .flatMap(value => {
        if (
          Array.isArray(value)
        ) {
          return value;
        }
        if (
          value &&
          typeof value ===
            "object"
        ) {
          return Object.values(
            value
          );
        }
        return [
          value
        ];
      })
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  return (
    text.includes("bus") ||
    text.includes("transport")
  );
};
/* =========================================================
   PERSON TYPE
========================================================= */
const matchesPersonType = (
  person,
  userType
) => {
  const role =
    normalizeRole(
      person?.role
    );
  switch (userType) {
    case "student":
      return (
        role ===
        "student"
      );
    case "faculty":
      return (
        role ===
          "faculty" ||
        role ===
          "teacher" ||
        role ===
          "assistantprofessor" ||
        role ===
          "professor"
      );
    case "staff":
      return (
        role &&
        ![
          "student",
          "faculty",
          "teacher",
          "assistantprofessor",
          "professor",
          "superadmin"
        ].includes(
          role
        )
      );
    default:
      return false;
  }
};
/* =========================================================
   INITIAL FORM
========================================================= */
const createInitialForm = (
  collegeId = ""
) => ({
  collegeId,
  userType:
    "student",
  userId:
    "",
  externalName:
    "",
  externalMobile:
    "",
  externalReference:
    "",
  routeId:
    "",
  routeName:
    "",
  pickupArea:
    "",
  dropArea:
    "",
  distanceKm:
    "",
  vehicleId:
    "",
  busNumber:
    "",
  vehicleAssignmentId:
    "",
  direction:
    "both",
  serviceStartDate:
    todayText(),
  serviceEndDate:
    "",
  billingCycle:
    "monthly",
  amount:
    "",
  session:
    "",
  academicMode:
    "",
  semesterOrYear:
    "",
  section:
    "",
  status:
    "active",
  remarks:
    ""
});
/* =========================================================
   COMPONENT
========================================================= */
export const TransportAllotment = () => {
  /* =======================================================
     PAGE PERMISSIONS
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
   * Transport Allotment is an administrative module.
   * Student / Faculty selected roles can view only their
   * own transport service and cannot manage allotments.
   */
  const canManageAllotments =
    !isSelfServiceRole;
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
     ROLE / COLLEGE / SELF-SERVICE HELPERS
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
                  key
                )
              )
            );
          if (!snap.empty) {
            return {
              id:
                snap.docs[0].id,
              ...snap.docs[0].data()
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
        collegeId ===
          currentUserCollegeId
      );
    };
  const currentIdentity =
    () => {
      return {
        ids:
          unique([
            currentERPUser?.id,
            currentERPUser?.uid,
            auth.currentUser?.uid
          ]),
        emails:
          unique([
            normalizeText(
              currentERPUser?.email
            )
          ]),
        codes:
          unique([
            currentERPUser?.facultyCode,
            currentERPUser?.employeeCode,
            currentERPUser?.employeeId,
            currentERPUser?.code,
            currentERPUser?.rollNumber,
            currentERPUser?.registrationNumber,
            currentERPUser?.registrationCode,
            currentERPUser?.enrollmentNo
          ]).map(
            normalizeText
          )
      };
    };
  const isOwnPerson =
    person => {
      if (!isSelfServiceRole) {
        return true;
      }
      if (
        !person ||
        !currentERPUser
      ) {
        return false;
      }
      const identity =
        currentIdentity();
      const personIds =
        unique([
          person.id,
          person.uid
        ]);
      if (
        personIds.some(
          id =>
            identity.ids.includes(
              String(id)
            )
        )
      ) {
        return true;
      }
      const email =
        normalizeText(
          person.email
        );
      if (
        email &&
        identity.emails.includes(
          email
        )
      ) {
        return true;
      }
      const code =
        normalizeText(
          person.facultyCode ||
          person.employeeCode ||
          person.employeeId ||
          person.code ||
          person.rollNumber ||
          person.registrationNumber ||
          person.registrationCode ||
          person.enrollmentNo
        );
      return Boolean(
        code &&
        identity.codes.includes(
          code
        )
      );
    };
  const isOwnAllotment =
    allotment => {
      if (!isSelfServiceRole) {
        return true;
      }
      if (
        !allotment ||
        !currentERPUser
      ) {
        return false;
      }
      const identity =
        currentIdentity();
      if (
        allotment.userId &&
        identity.ids.includes(
          String(
            allotment.userId
          )
        )
      ) {
        return true;
      }
      const email =
        normalizeText(
          allotment.personEmail
        );
      return Boolean(
        email &&
        identity.emails.includes(
          email
        )
      );
    };
  const canAccessAllotment =
    allotment => {
      if (!allotment) {
        return false;
      }
      if (
        !isSuperAdmin &&
        allotment.collegeId !==
          currentUserCollegeId
      ) {
        return false;
      }
      if (
        isSelfServiceRole &&
        !isOwnAllotment(
          allotment
        )
      ) {
        return false;
      }
      return true;
    };
  /* =======================================================
     MASTER DATA
  ======================================================= */
  const [
    colleges,
    setColleges
  ] = useState([]);
  const [
    people,
    setPeople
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
    vehicleAssignments,
    setVehicleAssignments
  ] = useState([]);
  const [
    feeMasters,
    setFeeMasters
  ] = useState([]);
  /* =======================================================
     TRANSPORT ALLOTMENTS
  ======================================================= */
  const [
    allotments,
    setAllotments
  ] = useState([]);
  /* =======================================================
     STUDENT FEE RECORDS
  ======================================================= */
  const [
    studentFeeRecords,
    setStudentFeeRecords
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
    userType:
      "",
    routeId:
      "",
    status:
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
    createInitialForm()
  );
  const [
    editingAllotment,
    setEditingAllotment
  ] = useState(null);
  const [
    showFormModal,
    setShowFormModal
  ] = useState(false);
  const [
    viewAllotment,
    setViewAllotment
  ] = useState(null);
  /* =======================================================
     PERSON SEARCH
  ======================================================= */
  const [
    personSearch,
    setPersonSearch
  ] = useState("");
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
  const [
    syncingFees,
    setSyncingFees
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
               UID DOCUMENT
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
              const snap =
                await getDocs(
                  q
                );
              if (
                !snap.empty
              ) {
                userData = {
                  id:
                    snap.docs[0].id,
                  ...snap.docs[0].data()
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
              "Unable to identify the logged-in ERP user."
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
     COLLEGE SCOPE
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
        setScopeError("");
        if (!canView) {
          setScopedCollegeId(
            ""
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
                ""
            })
          );
          setForm(
            createInitialForm()
          );
          return;
        }
        if (!currentERPUser) {
          setScopedCollegeId(
            ""
          );
          setScopeError(
            "Unable to identify the logged-in ERP user."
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
              ownCollege.id,
            userType:
              isStudentRole
                ? "student"
                : isFacultyRole
                  ? "faculty"
                  : previous.userType
          })
        );
        setForm(
          previous => ({
            ...previous,
            collegeId:
              ownCollege.id
          })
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
    activeRole,
    currentERPUser?.id,
    currentUserCollegeKey
  ]);
  /* =======================================================
     CLEAR STALE ROLE-SCOPED STATE
  ======================================================= */
  useEffect(() => {
    setPeople([]);
    setVehicles([]);
    setRoutes([]);
    setVehicleAssignments([]);
    setFeeMasters([]);
    setAllotments([]);
    setStudentFeeRecords([]);
    setEditingAllotment(
      null
    );
    setViewAllotment(
      null
    );
    setShowFormModal(
      false
    );
    setPersonSearch("");
    setFilters({
      collegeId:
        "",
      userType:
        "",
      routeId:
        "",
      status:
        "",
      search:
        ""
    });
    setForm(
      createInitialForm()
    );
  }, [
    activeRole
  ]);
  useEffect(() => {
    if (
      (!canManageAllotments ||
        (!canAdd &&
         !canEdit)) &&
      showFormModal
    ) {
      setShowFormModal(
        false
      );
      setEditingAllotment(
        null
      );
    }
  }, [
    canManageAllotments,
    canAdd,
    canEdit,
    showFormModal
  ]);
  /* =======================================================
     INITIAL MASTER LOAD
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading ||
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
    loadMasterData();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    isSuperAdmin,
    currentUserCollegeId,
    activeRole
  ]);
  /* =======================================================
     MASTER DATA
  ======================================================= */
  const loadMasterData =
    async () => {
      try {
        setPageLoading(
          true
        );
        await Promise.all([
          fetchColleges(),
          fetchPeople(),
          fetchVehicles(),
          fetchRoutes(),
          fetchVehicleAssignments(),
          fetchTransportFees()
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
        const snap =
          await getDoc(
            doc(
              db,
              "colleges",
              currentUserCollegeId
            )
          );
        if (
          snap.exists()
        ) {
          setColleges([
            {
              id:
                snap.id,
              ...snap.data()
            }
          ]);
          return;
        }
        /*
         * currentUserCollegeId is already the canonical college
         * document ID resolved by resolveOwnCollege(). Never fall
         * back to a global college read for an ordinary role.
         */
        setColleges([]);
        setScopeError(
          "The assigned college record is no longer available."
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
     USERS / PEOPLE
  ======================================================= */
  const fetchPeople =
    async () => {
      try {
        if (
          isSelfServiceRole
        ) {
          if (
            currentERPUser &&
            canAccessCollege(
              currentUserCollegeId
            )
          ) {
            setPeople([
              {
                id:
                  currentERPUser.id,
                ...currentERPUser
              }
            ]);
          } else {
            setPeople([]);
          }
          return;
        }
        let snap;
        if (isSuperAdmin) {
          snap =
            await getDocs(
              collection(
                db,
                "users"
              )
            );
        } else {
          if (!currentUserCollegeId) {
            setPeople([]);
            return;
          }
          snap =
            await getDocs(
              query(
                collection(
                  db,
                  "users"
                ),
                where(
                  "collegeId",
                  "==",
                  currentUserCollegeId
                )
              )
            );
        }
        const data =
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          );
        setPeople(
          data
        );
      } catch (error) {
        console.error(
          "Users Error:",
          error
        );
        setPeople([]);
      }
    };
  /* =======================================================
     VEHICLES
  ======================================================= */
  const fetchVehicles =
    async () => {
      try {
        /*
         * Student / Faculty self-service context is loaded
         * from their own allotment listener to avoid reading
         * every vehicle in the college.
         */
        if (isSelfServiceRole) {
          setVehicles([]);
          return;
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
            return;
          }
          snap =
            await getDocs(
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
              )
            );
        }
        setVehicles(
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          )
        );
      } catch (error) {
        console.error(
          "Vehicles Error:",
          error
        );
        setVehicles([]);
      }
    };
  /* =======================================================
     ROUTES
     Uses transport_routes if created.
     Self-service roles load only routes referenced by their
     own allotment through loadSelfServiceTransportContext().
  ======================================================= */
  const fetchRoutes =
    async () => {
      try {
        if (isSelfServiceRole) {
          setRoutes([]);
          return;
        }
        let snap;
        if (isSuperAdmin) {
          snap =
            await getDocs(
              collection(
                db,
                "transport_routes"
              )
            );
        } else {
          if (!currentUserCollegeId) {
            setRoutes([]);
            return;
          }
          snap =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_routes"
                ),
                where(
                  "collegeId",
                  "==",
                  currentUserCollegeId
                )
              )
            );
        }
        const data =
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          );
        setRoutes(
          data
        );
      } catch (error) {
        console.warn(
          "transport_routes not available yet:",
          error
        );
        setRoutes([]);
      }
    };
  /* =======================================================
     VEHICLE ASSIGNMENTS
  ======================================================= */
  const fetchVehicleAssignments =
    async () => {
      try {
        if (isSelfServiceRole) {
          setVehicleAssignments(
            []
          );
          return;
        }
        let snap;
        if (isSuperAdmin) {
          snap =
            await getDocs(
              collection(
                db,
                "transport_vehicle_assignments"
              )
            );
        } else {
          if (!currentUserCollegeId) {
            setVehicleAssignments(
              []
            );
            return;
          }
          snap =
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
        setVehicleAssignments(
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          )
        );
      } catch (error) {
        console.warn(
          "Vehicle Assignments Error:",
          error
        );
        setVehicleAssignments(
          []
        );
      }
    };
  /* =======================================================
     SELF-SERVICE TRANSPORT CONTEXT
     Loads only the route / vehicle / assignment needed by the
     logged-in Student or Faculty's own allotment.
  ======================================================= */
  const loadSelfServiceTransportContext =
    async ownAllotments => {
      if (!isSelfServiceRole) {
        return;
      }
      const vehicleIds =
        unique(
          ownAllotments.map(
            item =>
              item.vehicleId
          )
        );
      const routeIds =
        unique(
          ownAllotments.map(
            item =>
              item.routeId
          )
        );
      const assignmentIds =
        unique(
          ownAllotments.map(
            item =>
              item.vehicleAssignmentId
          )
        );
      try {
        const [
          vehicleSnapshots,
          routeSnapshots,
          directAssignmentSnapshots
        ] =
          await Promise.all([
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
            ),
            Promise.all(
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
            )
          ]);
        const ownVehicles =
          vehicleSnapshots
            .filter(
              snap =>
                snap.exists()
            )
            .map(
              snap => ({
                id:
                  snap.id,
                ...snap.data()
              })
            )
            .filter(
              item =>
                !item.collegeId ||
                canAccessCollege(
                  item.collegeId
                )
            );
        const ownRoutes =
          routeSnapshots
            .filter(
              snap =>
                snap.exists()
            )
            .map(
              snap => ({
                id:
                  snap.id,
                ...snap.data()
              })
            )
            .filter(
              item =>
                !item.collegeId ||
                canAccessCollege(
                  item.collegeId
                )
            );
        let ownAssignments =
          directAssignmentSnapshots
            .filter(
              snap =>
                snap.exists()
            )
            .map(
              snap => ({
                id:
                  snap.id,
                ...snap.data()
              })
            )
            .filter(
              item =>
                !item.collegeId ||
                canAccessCollege(
                  item.collegeId
                )
            );
        /*
         * Also resolve current route assignments because a route
         * may now be using a temporary / replacement vehicle.
         */
        for (
          const routeId of routeIds
        ) {
          try {
            const routeAssignmentSnap =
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
            routeAssignmentSnap.docs.forEach(
              item => {
                const data = {
                  id:
                    item.id,
                  ...item.data()
                };
                if (
                  (
                    !data.collegeId ||
                    canAccessCollege(
                      data.collegeId
                    )
                  ) &&
                  !ownAssignments.some(
                    existing =>
                      existing.id ===
                      data.id
                  )
                ) {
                  ownAssignments.push(
                    data
                  );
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
        /*
         * Include any temporary vehicle referenced by the current
         * route assignment so "Current Bus" remains accurate.
         */
        const extraVehicleIds =
          unique(
            ownAssignments.map(
              item =>
                item.vehicleId
            )
          ).filter(
            id =>
              !ownVehicles.some(
                vehicle =>
                  vehicle.id === id
              )
          );
        for (
          const vehicleId of
          extraVehicleIds
        ) {
          try {
            const snap =
              await getDoc(
                doc(
                  db,
                  "transport_vehicles",
                  vehicleId
                )
              );
            if (snap.exists()) {
              const data = {
                id:
                  snap.id,
                ...snap.data()
              };
              if (
                !data.collegeId ||
                canAccessCollege(
                  data.collegeId
                )
              ) {
                ownVehicles.push(
                  data
                );
              }
            }
          } catch (error) {
            console.warn(
              "Self-service vehicle warning:",
              error
            );
          }
        }
        setVehicles(
          ownVehicles
        );
        setRoutes(
          ownRoutes
        );
        setVehicleAssignments(
          ownAssignments
        );
      } catch (error) {
        console.warn(
          "Self-service transport context warning:",
          error
        );
        setVehicles([]);
        setRoutes([]);
        setVehicleAssignments([]);
      }
    };
  /* =======================================================
     TRANSPORT FEE MASTER
  ======================================================= */
  const fetchTransportFees =
    async () => {
      try {
        /*
         * Self-service users do not need fee-master rules because
         * they cannot create or edit an allotment.
         */
        if (isSelfServiceRole) {
          setFeeMasters([]);
          return;
        }
        let snap;
        if (isSuperAdmin) {
          snap =
            await getDocs(
              collection(
                db,
                "transport_fee_master"
              )
            );
        } else {
          if (!currentUserCollegeId) {
            setFeeMasters([]);
            return;
          }
          snap =
            await getDocs(
              query(
                collection(
                  db,
                  "transport_fee_master"
                ),
                where(
                  "collegeId",
                  "==",
                  currentUserCollegeId
                )
              )
            );
        }
        setFeeMasters(
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          )
        );
      } catch (error) {
        console.warn(
          "Transport Fee Master Error:",
          error
        );
        setFeeMasters([]);
      }
    };
  /* =======================================================
     REAL-TIME TRANSPORT ALLOTMENTS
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
      setAllotments([]);
      return;
    }
    let source;
    if (isSuperAdmin) {
      source =
        collection(
          db,
          "transport_allotments"
        );
    } else if (
      isSelfServiceRole
    ) {
      if (!currentERPUser?.id) {
        setAllotments([]);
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
            "transport_allotments"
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
          let data =
            snapshot.docs.map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            );
          data =
            data.filter(
              canAccessAllotment
            );
          setAllotments(
            data
          );
          if (
            isSelfServiceRole
          ) {
            loadSelfServiceTransportContext(
              data
            );
          }
        },
        error => {
          console.error(
            "Allotment Listener Error:",
            error
          );
          setAllotments([]);
        }
      );
    return () => {
      unsubscribe();
    };
  }, [
    canView,
    currentUserLoading,
    isSuperAdmin,
    isSelfServiceRole,
    currentUserCollegeId,
    currentERPUser?.id,
    activeRole
  ]);
  /* =======================================================
     REAL-TIME STUDENT FEES
     So payment made from StudentPayment is reflected here.
     The listener itself is scope-aware and never reads all fee
     records for ordinary college / self-service roles.
  ======================================================= */
  useEffect(() => {
    if (!canView) {
      return;
    }
    if (
      isFacultyRole
    ) {
      setStudentFeeRecords(
        []
      );
      return;
    }
    let source;
    if (isSuperAdmin) {
      source =
        collection(
          db,
          "studentFee"
        );
    } else if (
      isStudentRole
    ) {
      if (!currentERPUser?.id) {
        setStudentFeeRecords(
          []
        );
        return;
      }
      source =
        query(
          collection(
            db,
            "studentFee"
          ),
          where(
            "studentId",
            "==",
            currentERPUser.id
          )
        );
    } else {
      if (!currentUserCollegeId) {
        setStudentFeeRecords(
          []
        );
        return;
      }
      source =
        query(
          collection(
            db,
            "studentFee"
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
          const data =
            snapshot.docs.map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            );
          setStudentFeeRecords(
            data
          );
        },
        error => {
          console.error(
            "Student Fee Listener Error:",
            error
          );
          setStudentFeeRecords(
            []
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
    isFacultyRole,
    currentUserCollegeId,
    currentERPUser?.id,
    activeRole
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
     ROUTES INCLUDING ASSIGNMENT FALLBACK
  ======================================================= */
  const availableRoutes =
    useMemo(() => {
      const map =
        new Map();
      routes.forEach(
        route => {
          map.set(
            route.id,
            {
              ...route
            }
          );
        }
      );
      vehicleAssignments.forEach(
        assignment => {
          const routeId =
            assignment.routeId ||
            assignment.routeName;
          if (
            !routeId
          ) {
            return;
          }
          if (
            !map.has(
              routeId
            )
          ) {
            map.set(
              routeId,
              {
                id:
                  routeId,
                routeName:
                  assignment.routeName ||
                  routeId,
                startArea:
                  assignment.startArea ||
                  "",
                endArea:
                  assignment.endArea ||
                  "",
                distanceKm:
                  assignment.distanceKm ||
                  "",
                pickupTime:
                  assignment.pickupTime ||
                  "",
                dropTime:
                  assignment.dropTime ||
                  "",
                stops:
                  assignment.stops ||
                  [],
                collegeId:
                  assignment.collegeId ||
                  ""
              }
            );
          }
        }
      );
      return Array.from(
        map.values()
      );
    }, [
      routes,
      vehicleAssignments
    ]);
  /* =======================================================
     PERSON LIST
  ======================================================= */
  const availablePeople =
    useMemo(() => {
      if (
        form.userType ===
        "other"
      ) {
        return [];
      }
      const search =
        normalizeText(
          personSearch
        );
      return people
        .filter(
          person => {
            const typeMatch =
              matchesPersonType(
                person,
                form.userType
              );
            const collegeMatch =
              !form.collegeId ||
              person.collegeId ===
                form.collegeId;
            const searchable =
              [
                person.name,
                person.email,
                person.mobile,
                person.employeeId,
                person.registrationCode,
                person.rollNumber,
                person.departmentName,
                person.branchName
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
              typeMatch &&
              collegeMatch &&
              searchMatch
            );
          }
        )
        .sort(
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
    }, [
      people,
      form.userType,
      form.collegeId,
      personSearch
    ]);
  /* =======================================================
     SELECTED PERSON
  ======================================================= */
  const selectedPerson =
    useMemo(
      () =>
        people.find(
          item =>
            item.id ===
            form.userId
        ) ||
        null,
      [
        people,
        form.userId
      ]
    );
  /* =======================================================
     SELECTED ROUTE
  ======================================================= */
  const selectedRoute =
    useMemo(
      () =>
        availableRoutes.find(
          item =>
            item.id ===
              form.routeId
        ) ||
        null,
      [
        availableRoutes,
        form.routeId
      ]
    );
  /* =======================================================
     RESOLVE CURRENT RUNNING VEHICLE FOR ROUTE
     Priority:
     1. Temporary Replacement
     2. Regular Route Assignment
  ======================================================= */
  const resolveRouteVehicle =
    (
      routeId,
      routeName,
      serviceDate =
        todayText()
    ) => {
      const routeAssignments =
        vehicleAssignments.filter(
          assignment => {
            const assignmentRouteMatch =
              (
                routeId &&
                assignment.routeId ===
                  routeId
              ) ||
              (
                routeName &&
                normalizeText(
                  assignment.routeName
                ) ===
                  normalizeText(
                    routeName
                  )
              );
            if (
              !assignmentRouteMatch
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
            return dateIsActive(
              assignment.fromDate,
              assignment.toDate,
              serviceDate
            );
          }
        );
      /* ===================================================
         ACTIVE TEMPORARY BUS
      =================================================== */
      const temporary =
        routeAssignments.find(
          item =>
            normalizeText(
              item.assignmentType
            ) ===
              "temporary" ||
            normalizeText(
              item.assignmentType
            ) ===
              "replacement"
        );
      if (
        temporary
      ) {
        const vehicle =
          vehicleMap[
            temporary.vehicleId
          ];
        return {
          available:
            Boolean(
              vehicle
            ),
          temporary:
            true,
          assignment:
            temporary,
          vehicle:
            vehicle ||
            null,
          vehicleId:
            temporary.vehicleId ||
            "",
          busNumber:
            temporary.busNumber ||
            vehicle?.vehicleNumber ||
            "",
          message:
            "Temporary / replacement vehicle currently assigned."
        };
      }
      /* ===================================================
         REGULAR BUS
      =================================================== */
      const regular =
        routeAssignments.find(
          item => {
            const type =
              normalizeText(
                item.assignmentType
              );
            return (
              type ===
                "regular" ||
              type ===
                "route" ||
              type ===
                "permanent" ||
              !type
            );
          }
        );
      if (
        !regular
      ) {
        return {
          available:
            false,
          temporary:
            false,
          assignment:
            null,
          vehicle:
            null,
          vehicleId:
            "",
          busNumber:
            "",
          message:
            "No vehicle is currently assigned to this route. Use Assign Vehicle first."
        };
      }
      const vehicle =
        vehicleMap[
          regular.vehicleId
        ];
      if (
        !vehicle
      ) {
        return {
          available:
            false,
          temporary:
            false,
          assignment:
            regular,
          vehicle:
            null,
          vehicleId:
            regular.vehicleId ||
            "",
          busNumber:
            regular.busNumber ||
            "",
          message:
            "Assigned vehicle record could not be found."
        };
      }
      const vehicleStatus =
        normalizeText(
          vehicle.status
        );
      if (
        vehicleStatus ===
          "under_maintenance" ||
        vehicleStatus ===
          "out_of_service" ||
        vehicleStatus ===
          "inactive"
      ) {
        return {
          available:
            false,
          temporary:
            false,
          assignment:
            regular,
          vehicle,
          vehicleId:
            vehicle.id,
          busNumber:
            vehicle.vehicleNumber ||
            regular.busNumber ||
            "",
          message:
            `${vehicle.vehicleNumber || "Assigned vehicle"} is ${vehicle.status}. Assign a temporary/replacement bus from Assign Vehicle.`
        };
      }
      return {
        available:
          true,
        temporary:
          false,
        assignment:
          regular,
        vehicle,
        vehicleId:
          vehicle.id,
        busNumber:
          vehicle.vehicleNumber ||
          regular.busNumber ||
          "",
        message:
          "Regular route vehicle available."
      };
    };
  /* =======================================================
     CURRENT ROUTE VEHICLE
  ======================================================= */
  const currentRouteVehicle =
    useMemo(() => {
      if (
        !form.routeId
      ) {
        return null;
      }
      return resolveRouteVehicle(
        form.routeId,
        form.routeName,
        form.serviceStartDate ||
          todayText()
      );
    }, [
      form.routeId,
      form.routeName,
      form.serviceStartDate,
      vehicleAssignments,
      vehicleMap
    ]);
  /* =======================================================
     FIND APPLICABLE TRANSPORT FEE
  ======================================================= */
  const findApplicableFee =
    (
      route,
      userType,
      pickupArea,
      distanceKm,
      direction
    ) => {
      if (
        !route
      ) {
        return null;
      }
      const possibleFees =
        feeMasters.filter(
          item => {
            if (
              item.status &&
              normalizeText(
                item.status
              ) !== "active"
            ) {
              return false;
            }
            const applicableTo =
              normalizeText(
                item.applicableTo
              );
            const personMatch =
              !applicableTo ||
              applicableTo ===
                "all" ||
              applicableTo ===
                normalizeText(
                  userType
                );
            if (
              !personMatch
            ) {
              return false;
            }
            if (
              item.routeId &&
              item.routeId !==
                route.id
            ) {
              return false;
            }
            if (
              item.areaName &&
              pickupArea &&
              normalizeText(
                item.areaName
              ) !==
                normalizeText(
                  pickupArea
                )
            ) {
              return false;
            }
            if (
              item.minKm !==
                undefined &&
              item.minKm !==
                null &&
              item.minKm !==
                "" &&
              Number(
                distanceKm || 0
              ) <
                Number(
                  item.minKm
                )
            ) {
              return false;
            }
            if (
              item.maxKm !==
                undefined &&
              item.maxKm !==
                null &&
              item.maxKm !==
                "" &&
              Number(
                distanceKm || 0
              ) >
                Number(
                  item.maxKm
                )
            ) {
              return false;
            }
            return true;
          }
        );
      if (
        possibleFees.length ===
        0
      ) {
        return null;
      }
      /*
       * Give priority to route-specific records,
       * then area-specific records,
       * then KM-based/general.
       */
      possibleFees.sort(
        (
          a,
          b
        ) => {
          const score =
            item => {
              let points =
                0;
              if (
                item.routeId
              ) {
                points +=
                  10;
              }
              if (
                item.areaName
              ) {
                points +=
                  5;
              }
              if (
                item.minKm !==
                  undefined ||
                item.maxKm !==
                  undefined
              ) {
                points +=
                  2;
              }
              return points;
            };
          return (
            score(b) -
            score(a)
          );
        }
      );
      const selected =
        possibleFees[0];
      let amount =
        Number(
          selected.amount ||
          0
        );
      if (
        direction ===
          "both"
      ) {
        amount =
          Number(
            selected.bothWayAmount ||
            selected.twoWayAmount ||
            selected.amount ||
            0
          );
      } else {
        amount =
          Number(
            selected.oneWayAmount ||
            selected.amount ||
            0
          );
      }
      return {
        ...selected,
        calculatedAmount:
          amount
      };
    };
  /* =======================================================
     ROUTE CHANGE
  ======================================================= */
  const handleRouteChange =
    routeId => {
      const route =
        availableRoutes.find(
          item =>
            item.id ===
              routeId
        );
      if (
        !route
      ) {
        setForm(
          previous => ({
            ...previous,
            routeId:
              "",
            routeName:
              "",
            pickupArea:
              "",
            dropArea:
              "",
            distanceKm:
              "",
            vehicleId:
              "",
            busNumber:
              "",
            vehicleAssignmentId:
              ""
          })
        );
        return;
      }
      const runningVehicle =
        resolveRouteVehicle(
          route.id,
          route.routeName,
          form.serviceStartDate ||
            todayText()
        );
      const defaultPickup =
        route.startArea ||
        route.pickupArea ||
        "";
      const defaultDrop =
        route.endArea ||
        route.dropArea ||
        "";
      const fee =
        findApplicableFee(
          route,
          form.userType,
          defaultPickup,
          route.distanceKm ||
            "",
          form.direction
        );
      setForm(
        previous => ({
          ...previous,
          routeId:
            route.id,
          routeName:
            route.routeName ||
            route.name ||
            "",
          pickupArea:
            defaultPickup,
          dropArea:
            defaultDrop,
          distanceKm:
            route.distanceKm ||
            "",
          vehicleId:
            runningVehicle?.vehicleId ||
            "",
          busNumber:
            runningVehicle?.busNumber ||
            "",
          vehicleAssignmentId:
            runningVehicle?.assignment?.id ||
            "",
          amount:
            fee?.calculatedAmount >
              0
              ? String(
                  fee.calculatedAmount
                )
              : previous.amount
        })
      );
    };
  /* =======================================================
     PERSON CHANGE
  ======================================================= */
  const handlePersonChange =
    userId => {
      const person =
        people.find(
          item =>
            item.id ===
              userId
        );
      setForm(
        previous => ({
          ...previous,
          userId,
          session:
            person?.session ||
            "",
          academicMode:
            person?.academicMode ||
            "",
          semesterOrYear:
            person?.semesterOrYear ||
            "",
          section:
            person?.section ||
            ""
        })
      );
    };
  /* =======================================================
     GENERATE BILLING DUE DATES
     Monthly:
       same service-start day every month.
     Yearly:
       same service-start date every year.
     Semester / One Time:
       one fee entry for current allotment period.
  ======================================================= */
  const getDueDates =
    allotment => {
      const startDate =
        allotment.serviceStartDate;
      if (
        !startDate
      ) {
        return [];
      }
      const today =
        todayText();
      const cutoff =
        allotment.serviceEndDate &&
        allotment.serviceEndDate <
          today
          ? allotment.serviceEndDate
          : today;
      if (
        startDate >
        cutoff
      ) {
        return [];
      }
      const cycle =
        normalizeText(
          allotment.billingCycle
        );
      /* ================= MONTHLY ================= */
      if (
        cycle ===
        "monthly"
      ) {
        const dates =
          [];
        let index =
          0;
        while (
          index <
          240
        ) {
          const date =
            addMonthsPreserveDay(
              startDate,
              index
            );
          if (
            !date ||
            date >
              cutoff
          ) {
            break;
          }
          dates.push(
            date
          );
          index +=
            1;
        }
        return dates;
      }
      /* ================= YEARLY ================= */
      if (
        cycle ===
        "yearly"
      ) {
        const dates =
          [];
        let index =
          0;
        while (
          index <
          20
        ) {
          const date =
            addYearsPreserveDay(
              startDate,
              index
            );
          if (
            !date ||
            date >
              cutoff
          ) {
            break;
          }
          dates.push(
            date
          );
          index +=
            1;
        }
        return dates;
      }
      /* ================= SEMESTER / ONE TIME ================= */
      return [
        startDate
      ];
    };
  /* =======================================================
     RESOLVE STUDENT FEE RECORD
  ======================================================= */
  const findStudentFeeRecord =
    student => {
      if (
        !student
      ) {
        return null;
      }
      return (
        studentFeeRecords.find(
          record =>
            record.id ===
              student.id ||
            record.studentId ===
              student.id ||
            (
              student.uid &&
              record.uid ===
                student.uid
            )
        ) ||
        null
      );
    };
  /* =======================================================
     TRANSPORT FEE HEADS FOR ALLOTMENT
  ======================================================= */
  const getTransportFeeHeads =
    allotment => {
      if (
        normalizeText(
          allotment.userType
        ) !==
          "student"
      ) {
        return [];
      }
      const student =
        people.find(
          person =>
            person.id ===
              allotment.userId
        );
      if (
        !student
      ) {
        return [];
      }
      const feeRecord =
        findStudentFeeRecord(
          student
        );
      const feeHeads =
        feeRecord?.feeHeads ||
        [];
      return feeHeads.filter(
        item =>
          item.transportAllotmentId ===
            allotment.id ||
          (
            item.amountType ===
              "transportation_fee" &&
            item.studentId ===
              allotment.userId &&
            item.routeId ===
              allotment.routeId
          )
      );
    };
  /* =======================================================
     TRANSPORT PAYMENT SUMMARY
  ======================================================= */
  const getTransportSummary =
    allotment => {
      const feeHeads =
        getTransportFeeHeads(
          allotment
        );
      const billed =
        feeHeads.reduce(
          (
            sum,
            item
          ) =>
            sum +
            Number(
              item.amount ||
              0
            ),
          0
        );
      const paid =
        feeHeads
          .filter(
            item =>
              item.status ===
                "paid" ||
              item.status ===
                "waived"
          )
          .reduce(
            (
              sum,
              item
            ) =>
              sum +
              Number(
                item.amount ||
                0
              ),
            0
          );
      return {
        billed,
        paid,
        pending:
          billed -
          paid,
        installments:
          feeHeads.length,
        feeHeads
      };
    };
  /* =======================================================
     BUILD TRANSPORT FEE HEAD
  ======================================================= */
  const buildTransportFeeHead =
    (
      allotment,
      student,
      dueDate
    ) => {
      const cycle =
        normalizeText(
          allotment.billingCycle
        );
      let title =
        "Transportation Fee";
      if (
        cycle ===
        "monthly"
      ) {
        title =
          `Transportation Fee - ${monthLabel(dueDate)}`;
      } else if (
        cycle ===
        "yearly"
      ) {
        title =
          `Transportation Fee - ${new Date(
            `${dueDate}T00:00:00`
          ).getFullYear()}`;
      } else if (
        cycle ===
        "semester"
      ) {
        title =
          `Transportation Fee - ${
            allotment.semesterOrYear ||
            "Semester"
          }`;
      }
      const id =
        `transport_${allotment.id}_${cycle}_${dueDate}`;
      return {
        id,
        amountType:
          "transportation_fee",
        title,
        amount:
          Number(
            allotment.amount ||
            0
          ),
        status:
          "pending",
        dueDate,
        transportAllotmentId:
          allotment.id,
        studentId:
          student.id,
        uid:
          student.uid ||
          "",
        collegeId:
          allotment.collegeId ||
          student.collegeId ||
          "",
        routeId:
          allotment.routeId ||
          "",
        routeName:
          allotment.routeName ||
          "",
        vehicleId:
          allotment.vehicleId ||
          "",
        busNumber:
          allotment.busNumber ||
          "",
        pickupArea:
          allotment.pickupArea ||
          "",
        dropArea:
          allotment.dropArea ||
          "",
        distanceKm:
          Number(
            allotment.distanceKm ||
            0
          ),
        direction:
          allotment.direction ||
          "both",
        billingCycle:
          allotment.billingCycle ||
          "monthly",
        serviceStartDate:
          allotment.serviceStartDate ||
          "",
        serviceEndDate:
          allotment.serviceEndDate ||
          "",
        session:
          allotment.session ||
          student.session ||
          "",
        academicMode:
          allotment.academicMode ||
          student.academicMode ||
          "",
        semesterOrYear:
          allotment.semesterOrYear ||
          student.semesterOrYear ||
          "",
        section:
          allotment.section ||
          student.section ||
          "",
        remarks:
          `Transport: ${
            allotment.routeName ||
            "-"
          } | Bus: ${
            allotment.busNumber ||
            "-"
          }`,
        createdAtText:
          new Date()
            .toISOString()
      };
    };
  /* =======================================================
     CALCULATE COMPLETE STUDENT FEE SUMMARY
  ======================================================= */
  const calculateFeeTotals =
    feeHeads => {
      const totalFee =
        feeHeads.reduce(
          (
            sum,
            item
          ) =>
            sum +
            Number(
              item.amount ||
              0
            ),
          0
        );
      const paidAmount =
        feeHeads
          .filter(
            item =>
              item.status ===
                "paid" ||
              item.status ===
                "waived"
          )
          .reduce(
            (
              sum,
              item
            ) =>
              sum +
              Number(
                item.amount ||
                0
              ),
            0
          );
      const dueFee =
        feeHeads
          .filter(
            item =>
              item.status !==
                "paid" &&
              item.status !==
                "waived"
          )
          .reduce(
            (
              sum,
              item
            ) =>
              sum +
              Number(
                item.amount ||
                0
              ),
            0
          );
      return {
        totalFee,
        paidAmount,
        dueFee
      };
    };
  /* =======================================================
     SYNC ONE STUDENT'S TRANSPORT DUES
     Uses Firestore transaction to prevent duplicate monthly
     charges if two admins open the page together.
  ======================================================= */
  const syncStudentTransportFees =
    async allotment => {
      if (
        !canManageAllotments ||
        (!canAdd &&
         !canEdit)
      ) {
        return;
      }
      if (
        !canAccessAllotment(
          allotment
        )
      ) {
        return;
      }
      if (
        normalizeText(
          allotment.userType
        ) !==
          "student"
      ) {
        return;
      }
      const student =
        people.find(
          person =>
            person.id ===
              allotment.userId
        );
      if (
        !student
      ) {
        return;
      }
      const amount =
        Number(
          allotment.amount ||
          0
        );
      if (
        amount <= 0
      ) {
        return;
      }
      const dueDates =
        getDueDates(
          allotment
        );
      if (
        dueDates.length ===
        0
      ) {
        return;
      }
      const existingRecord =
        findStudentFeeRecord(
          student
        );
      /*
       * StudentPayment supports student ID as document ID,
       * studentId field, or uid.
       */
      const feeDocumentId =
        existingRecord?.id ||
        student.id;
      const feeRef =
        doc(
          db,
          "studentFee",
          feeDocumentId
        );
      await runTransaction(
        db,
        async transaction => {
          const snapshot =
            await transaction.get(
              feeRef
            );
          const current =
            snapshot.exists()
              ? snapshot.data()
              : {};
          const existingHeads =
            Array.isArray(
              current.feeHeads
            )
              ? current.feeHeads
              : [];
          const existingKeys =
            new Set(
              existingHeads.map(
                item =>
                  item.id ||
                  `${item.transportAllotmentId}_${item.dueDate}`
              )
            );
          const newHeads =
            [];
          dueDates.forEach(
            dueDate => {
              const head =
                buildTransportFeeHead(
                  allotment,
                  student,
                  dueDate
                );
              const fallbackKey =
                `${allotment.id}_${dueDate}`;
              if (
                existingKeys.has(
                  head.id
                ) ||
                existingKeys.has(
                  fallbackKey
                ) ||
                existingHeads.some(
                  item =>
                    item.transportAllotmentId ===
                      allotment.id &&
                    item.dueDate ===
                      dueDate
                )
              ) {
                return;
              }
              newHeads.push(
                head
              );
            }
          );
          if (
            newHeads.length ===
            0
          ) {
            return;
          }
          const updatedFeeHeads = [
            ...existingHeads,
            ...newHeads
          ];
          const summary =
            calculateFeeTotals(
              updatedFeeHeads
            );
          transaction.set(
            feeRef,
            {
              ...current,
              studentId:
                student.id,
              uid:
                student.uid ||
                current.uid ||
                "",
              studentName:
                student.name ||
                current.studentName ||
                "",
              collegeId:
                student.collegeId ||
                allotment.collegeId ||
                current.collegeId ||
                "",
              feeHeads:
                updatedFeeHeads,
              totalFee:
                summary.totalFee,
              paidAmount:
                summary.paidAmount,
              dueFee:
                summary.dueFee,
              overallStatus:
                summary.dueFee <=
                  0
                  ? "all_clear"
                  : "partial",
              status:
                summary.dueFee <=
                  0
                  ? "All Clear - No Pending Dues"
                  : "partial",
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
      );
    };
  /* =======================================================
     AUTOMATIC MONTHLY DUE SYNCHRONIZATION
     Creates only installments whose due date has arrived.
     It never creates duplicate installments.
  ======================================================= */
  const syncAllStudentTransportFees =
    async () => {
      if (
        !canManageAllotments ||
        (!canAdd &&
         !canEdit) ||
        syncingFees ||
        people.length ===
          0 ||
        allotments.length ===
          0
      ) {
        return;
      }
      try {
        setSyncingFees(
          true
        );
        const studentAllotments =
          allotments.filter(
            item =>
              normalizeText(
                item.userType
              ) ===
                "student" &&
              item.serviceStartDate &&
              Number(
                item.amount ||
                0
              ) >
                0
          );
        for (
          const allotment of
          studentAllotments
        ) {
          await syncStudentTransportFees(
            allotment
          );
        }
      } catch (error) {
        console.error(
          "Automatic Transport Fee Sync Error:",
          error
        );
      } finally {
        setSyncingFees(
          false
        );
      }
    };
  /* =======================================================
     AUTO SYNC WHEN DATA LOADS
  ======================================================= */
  useEffect(() => {
    if (
      !canView ||
      !canManageAllotments ||
      (!canAdd &&
       !canEdit) ||
      people.length ===
        0 ||
      allotments.length ===
        0
    ) {
      return;
    }
    syncAllStudentTransportFees();
  }, [
    people.length,
    allotments.length,
    canView,
    canManageAllotments,
    canAdd,
    canEdit,
    activeRole
  ]);
  /* =======================================================
     FILTERED ALLOTMENTS
  ======================================================= */
  const filteredAllotments =
    useMemo(() => {
      const search =
        normalizeText(
          filters.search
        );
      return allotments
        .filter(
          item => {
            if (
              !canAccessAllotment(
                item
              )
            ) {
              return false;
            }
            const collegeMatch =
              !filters.collegeId ||
              item.collegeId ===
                filters.collegeId;
            const typeMatch =
              !filters.userType ||
              item.userType ===
                filters.userType;
            const routeMatch =
              !filters.routeId ||
              item.routeId ===
                filters.routeId;
            const statusMatch =
              !filters.status ||
              item.status ===
                filters.status;
            const person =
              people.find(
                user =>
                  user.id ===
                    item.userId
              );
            const searchable =
              [
                item.personName,
                person?.name,
                person?.rollNumber,
                person?.registrationCode,
                person?.employeeId,
                item.routeName,
                item.busNumber,
                item.pickupArea,
                item.dropArea,
                item.userType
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
              routeMatch &&
              statusMatch &&
              searchMatch
            );
          }
        )
        .sort(
          (
            a,
            b
          ) =>
            String(
              a.personName ||
              ""
            ).localeCompare(
              String(
                b.personName ||
                ""
              )
            )
        );
    }, [
      allotments,
      filters,
      people
    ]);
  /* =======================================================
     DASHBOARD SUMMARY
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let students =
        0;
      let faculty =
        0;
      let staff =
        0;
      let others =
        0;
      let active =
        0;
      let billed =
        0;
      let paid =
        0;
      let pending =
        0;
      filteredAllotments.forEach(
        item => {
          if (
            item.userType ===
            "student"
          ) {
            students +=
              1;
          } else if (
            item.userType ===
            "faculty"
          ) {
            faculty +=
              1;
          } else if (
            item.userType ===
            "staff"
          ) {
            staff +=
              1;
          } else {
            others +=
              1;
          }
          if (
            item.status ===
            "active"
          ) {
            active +=
              1;
          }
          const summary =
            getTransportSummary(
              item
            );
          billed +=
            summary.billed;
          paid +=
            summary.paid;
          pending +=
            summary.pending;
        }
      );
      return {
        total:
          filteredAllotments.length,
        students,
        faculty,
        staff,
        others,
        active,
        billed,
        paid,
        pending
      };
    }, [
      filteredAllotments,
      studentFeeRecords,
      people
    ]);
  /* =======================================================
     OPEN ADD
  ======================================================= */
  const openAddModal = () => {
    if (
      !canManageAllotments
    ) {
      alert(
        "Student / Faculty role has read-only access to its own transport service."
      );
      return;
    }
    if (
      !canAdd
    ) {
      alert(
        "You do not have Add permission."
      );
      return;
    }
    const collegeId =
      !isSuperAdmin
        ? currentUserCollegeId
        : filters.collegeId ||
          "";
    setEditingAllotment(
      null
    );
    setPersonSearch(
      ""
    );
    setForm(
      createInitialForm(
        collegeId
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
    allotment => {
      if (
        !canManageAllotments
      ) {
        alert(
          "Student / Faculty role has read-only access to its own transport service."
        );
        return;
      }
      if (
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessAllotment(
          allotment
        )
      ) {
        alert(
          "You cannot edit a transport allotment outside your permitted scope."
        );
        return;
      }
      setEditingAllotment(
        allotment
      );
      setPersonSearch(
        ""
      );
      setForm({
        collegeId:
          allotment.collegeId ||
          "",
        userType:
          allotment.userType ||
          "student",
        userId:
          allotment.userId ||
          "",
        externalName:
          allotment.externalName ||
          "",
        externalMobile:
          allotment.externalMobile ||
          "",
        externalReference:
          allotment.externalReference ||
          "",
        routeId:
          allotment.routeId ||
          "",
        routeName:
          allotment.routeName ||
          "",
        pickupArea:
          allotment.pickupArea ||
          "",
        dropArea:
          allotment.dropArea ||
          "",
        distanceKm:
          allotment.distanceKm ||
          "",
        vehicleId:
          allotment.vehicleId ||
          "",
        busNumber:
          allotment.busNumber ||
          "",
        vehicleAssignmentId:
          allotment.vehicleAssignmentId ||
          "",
        direction:
          allotment.direction ||
          "both",
        serviceStartDate:
          allotment.serviceStartDate ||
          todayText(),
        serviceEndDate:
          allotment.serviceEndDate ||
          "",
        billingCycle:
          allotment.billingCycle ||
          "monthly",
        amount:
          allotment.amount ||
          "",
        session:
          allotment.session ||
          "",
        academicMode:
          allotment.academicMode ||
          "",
        semesterOrYear:
          allotment.semesterOrYear ||
          "",
        section:
          allotment.section ||
          "",
        status:
          allotment.status ||
          "active",
        remarks:
          allotment.remarks ||
          ""
      });
      setShowFormModal(
        true
      );
    };
  /* =======================================================
     FORM FIELD CHANGE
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
        "userType"
      ) {
        setPersonSearch(
          ""
        );
        setForm(
          previous => ({
            ...previous,
            userType:
              value,
            userId:
              "",
            externalName:
              "",
            externalMobile:
              "",
            externalReference:
              "",
            session:
              "",
            academicMode:
              "",
            semesterOrYear:
              "",
            section:
              ""
          })
        );
        return;
      }
      if (
        name ===
        "direction"
      ) {
        const fee =
          findApplicableFee(
            selectedRoute,
            form.userType,
            form.pickupArea,
            form.distanceKm,
            value
          );
        setForm(
          previous => ({
            ...previous,
            direction:
              value,
            amount:
              fee?.calculatedAmount >
                0
                ? String(
                    fee.calculatedAmount
                  )
                : previous.amount
          })
        );
        return;
      }
      if (
        name ===
        "serviceStartDate"
      ) {
        const runningVehicle =
          form.routeId
            ? resolveRouteVehicle(
                form.routeId,
                form.routeName,
                value ||
                  todayText()
              )
            : null;
        setForm(
          previous => ({
            ...previous,
            serviceStartDate:
              value,
            vehicleId:
              runningVehicle?.vehicleId ||
              "",
            busNumber:
              runningVehicle?.busNumber ||
              "",
            vehicleAssignmentId:
              runningVehicle?.assignment?.id ||
              ""
          })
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
     VALIDATE
  ======================================================= */
  const validateForm = () => {
    if (
      !canManageAllotments
    ) {
      alert(
        "Student / Faculty role cannot manage transport allotments."
      );
      return false;
    }
    if (
      !form.collegeId
    ) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot manage transport allotments for another college."
      );
      return false;
    }
    if (
      form.userType !==
        "other" &&
      !form.userId
    ) {
      alert(
        "Please select Student / Faculty / Staff."
      );
      return false;
    }
    if (
      form.userType ===
        "other" &&
      !form.externalName.trim()
    ) {
      alert(
        "Please enter person's name."
      );
      return false;
    }
    if (
      !form.routeId
    ) {
      alert(
        "Please select Route."
      );
      return false;
    }
    if (
      form.userType !==
        "other"
    ) {
      if (
        !selectedPerson ||
        selectedPerson.id !==
          form.userId
      ) {
        alert(
          "The selected person is not available in your permitted scope."
        );
        return false;
      }
      if (
        selectedPerson.collegeId &&
        selectedPerson.collegeId !==
          form.collegeId
      ) {
        alert(
          "The selected person belongs to another college."
        );
        return false;
      }
    }
    if (
      !selectedRoute ||
      selectedRoute.id !==
        form.routeId
    ) {
      alert(
        "The selected route is not available in your permitted scope."
      );
      return false;
    }
    if (
      selectedRoute.collegeId &&
      selectedRoute.collegeId !==
        form.collegeId
    ) {
      alert(
        "The selected route belongs to another college."
      );
      return false;
    }
    if (
      !form.serviceStartDate
    ) {
      alert(
        "Please select Service Start Date."
      );
      return false;
    }
    if (
      form.serviceEndDate &&
      form.serviceEndDate <
        form.serviceStartDate
    ) {
      alert(
        "Service End Date cannot be before Start Date."
      );
      return false;
    }
    if (
      Number(
        form.amount ||
        0
      ) <=
        0
    ) {
      alert(
        "Please enter valid transportation fee."
      );
      return false;
    }
    if (
      form.status ===
        "active"
    ) {
      const routeVehicle =
        resolveRouteVehicle(
          form.routeId,
          form.routeName,
          form.serviceStartDate
        );
      if (
        !routeVehicle.available
      ) {
        alert(
          `${routeVehicle.message}\n\nPlease use Assign Vehicle before activating this transport allotment.`
        );
        return false;
      }
    }
    /*
     * Prevent duplicate active service for same person.
     */
    if (
      form.userType !==
      "other"
    ) {
      const duplicate =
        allotments.find(
          item =>
            item.id !==
              editingAllotment?.id &&
            item.userId ===
              form.userId &&
            item.status ===
              "active"
        );
      if (
        duplicate
      ) {
        alert(
          `This person already has an active transport allotment on ${duplicate.routeName || "another route"}. Edit that allotment instead.`
        );
        return false;
      }
    }
    return true;
  };
  /* =======================================================
     SAVE
  ======================================================= */
  const saveAllotment =
    async e => {
      e.preventDefault();
      if (
        !canManageAllotments
      ) {
        alert(
          "Student / Faculty role has read-only access to Transport Allotment."
        );
        return;
      }
      if (
        editingAllotment &&
        !canAccessAllotment(
          editingAllotment
        )
      ) {
        alert(
          "You cannot update a transport allotment outside your permitted scope."
        );
        return;
      }
      if (
        editingAllotment
          ? !canEdit
          : !canAdd
      ) {
        alert(
          "You do not have permission for this operation."
        );
        return;
      }
      if (
        !validateForm()
      ) {
        return;
      }
      try {
        setSaving(
          true
        );
        const person =
          form.userType ===
            "other"
            ? null
            : selectedPerson;
        const route =
          selectedRoute;
        const runningVehicle =
          resolveRouteVehicle(
            form.routeId,
            form.routeName,
            form.serviceStartDate
          );
        const personName =
          form.userType ===
            "other"
            ? form.externalName.trim()
            : person?.name ||
              "";
        const allotmentData = {
          collegeId:
            form.collegeId,
          userType:
            form.userType,
          userId:
            form.userType ===
              "other"
              ? ""
              : form.userId,
          personName,
          personEmail:
            person?.email ||
            "",
          personMobile:
            form.userType ===
              "other"
              ? form.externalMobile.trim()
              : person?.mobile ||
                "",
          externalName:
            form.externalName.trim(),
          externalMobile:
            form.externalMobile.trim(),
          externalReference:
            form.externalReference.trim(),
          routeId:
            form.routeId,
          routeName:
            form.routeName ||
            route?.routeName ||
            route?.name ||
            "",
          pickupArea:
            form.pickupArea.trim(),
          dropArea:
            form.dropArea.trim(),
          distanceKm:
            Number(
              form.distanceKm ||
              0
            ),
          vehicleId:
            runningVehicle?.vehicleId ||
            form.vehicleId ||
            "",
          busNumber:
            runningVehicle?.busNumber ||
            form.busNumber ||
            "",
          vehicleAssignmentId:
            runningVehicle?.assignment?.id ||
            form.vehicleAssignmentId ||
            "",
          currentVehicleType:
            runningVehicle?.temporary
              ? "temporary"
              : "regular",
          direction:
            form.direction,
          serviceStartDate:
            form.serviceStartDate,
          serviceEndDate:
            form.serviceEndDate,
          billingCycle:
            form.billingCycle,
          amount:
            Number(
              form.amount
            ),
          session:
            form.session ||
            person?.session ||
            "",
          academicMode:
            form.academicMode ||
            person?.academicMode ||
            "",
          semesterOrYear:
            form.semesterOrYear ||
            person?.semesterOrYear ||
            "",
          section:
            form.section ||
            person?.section ||
            "",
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
        let allotmentId;
        /* ================= EDIT ================= */
        if (
          editingAllotment
        ) {
          allotmentId =
            editingAllotment.id;
          await setDoc(
            doc(
              db,
              "transport_allotments",
              allotmentId
            ),
            allotmentData,
            {
              merge:
                true
            }
          );
        } else {
          /* ================= ADD ================= */
          const newDoc =
            await addDoc(
              collection(
                db,
                "transport_allotments"
              ),
              {
                ...allotmentData,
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
          allotmentId =
            newDoc.id;
        }
        const savedAllotment = {
          id:
            allotmentId,
          ...allotmentData
        };
        /* =================================================
           UPDATE USER'S TRANSPORT SERVICE REFERENCE
        ================================================= */
        if (
          person &&
          person.id
        ) {
          await setDoc(
            doc(
              db,
              "users",
              person.id
            ),
            {
              transportService: {
                active:
                  form.status ===
                  "active",
                allotmentId,
                routeId:
                  form.routeId,
                routeName:
                  allotmentData.routeName,
                pickupArea:
                  form.pickupArea,
                dropArea:
                  form.dropArea,
                currentBusNumber:
                  allotmentData.busNumber,
                billingCycle:
                  form.billingCycle,
                amount:
                  Number(
                    form.amount
                  ),
                serviceStartDate:
                  form.serviceStartDate,
                serviceEndDate:
                  form.serviceEndDate,
                updatedAtText:
                  new Date()
                    .toISOString()
              }
            },
            {
              merge:
                true
            }
          );
        }
        /* =================================================
           STUDENT PAYMENT INTEGRATION
        ================================================= */
        if (
          form.userType ===
          "student"
        ) {
          await syncStudentTransportFees(
            savedAllotment
          );
        }
        alert(
          editingAllotment
            ? "Transport allotment updated successfully."
            : "Transport allotted successfully."
        );
        setShowFormModal(
          false
        );
        setEditingAllotment(
          null
        );
      } catch (error) {
        console.error(
          "Transport Allotment Save Error:",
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
     STOP SERVICE
  ======================================================= */
  const stopService =
    async allotment => {
      if (
        !canManageAllotments
      ) {
        alert(
          "Student / Faculty role has read-only access to Transport Allotment."
        );
        return;
      }
      if (
        !canEdit
      ) {
        alert(
          "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessAllotment(
          allotment
        )
      ) {
        alert(
          "You cannot stop a transport service outside your permitted scope."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Stop transport service for ${allotment.personName}?\n\nNo new monthly transportation dues will be generated after the service end date.`
        );
      if (
        !confirmed
      ) {
        return;
      }
      const endDate =
        todayText();
      try {
        await setDoc(
          doc(
            db,
            "transport_allotments",
            allotment.id
          ),
          {
            status:
              "inactive",
            serviceEndDate:
              endDate,
            stoppedAt:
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
          allotment.userId
        ) {
          await setDoc(
            doc(
              db,
              "users",
              allotment.userId
            ),
            {
              "transportService.active":
                false,
              "transportService.serviceEndDate":
                endDate,
              "transportService.updatedAtText":
                new Date()
                  .toISOString()
            },
            {
              merge:
                true
            }
          );
        }
        /*
         * Make sure any due installment up to today's
         * service-end date is generated first.
         */
        if (
          allotment.userType ===
          "student"
        ) {
          await syncStudentTransportFees({
            ...allotment,
            status:
              "inactive",
            serviceEndDate:
              endDate
          });
        }
        alert(
          "Transport service stopped successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE ALLOTMENT
     Financial history must not be destroyed.
  ======================================================= */
  const deleteAllotment =
    async allotment => {
      if (
        !canManageAllotments
      ) {
        alert(
          "Student / Faculty role has read-only access to Transport Allotment."
        );
        return;
      }
      if (
        !canDelete
      ) {
        alert(
          "You do not have Delete permission."
        );
        return;
      }
      if (
        !canAccessAllotment(
          allotment
        )
      ) {
        alert(
          "You cannot delete a transport allotment outside your permitted scope."
        );
        return;
      }
      const summary =
        getTransportSummary(
          allotment
        );
      if (
        summary.installments >
        0
      ) {
        alert(
          "This allotment already has transportation fee records.\n\nFor audit safety it cannot be deleted. Please stop the service instead."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete transport allotment for ${allotment.personName}?`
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
            "transport_allotments",
            allotment.id
          )
        );
        if (
          allotment.userId
        ) {
          await setDoc(
            doc(
              db,
              "users",
              allotment.userId
            ),
            {
              transportService:
                null
            },
            {
              merge:
                true
            }
          );
        }
        alert(
          "Allotment deleted successfully."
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
    if (
      filteredAllotments.length ===
      0
    ) {
      alert(
        "No allotments available."
      );
      return;
    }
    const rows =
      filteredAllotments.map(
        (
          item,
          index
        ) => {
          const payment =
            getTransportSummary(
              item
            );
          return {
            "S.No.":
              index + 1,
            "Name":
              item.personName ||
              "",
            "Type":
              item.userType ||
              "",
            "College":
              collegeMap[
                item.collegeId
              ] ||
              "",
            "Route":
              item.routeName ||
              "",
            "Bus Number":
              item.busNumber ||
              "",
            "Pickup":
              item.pickupArea ||
              "",
            "Drop":
              item.dropArea ||
              "",
            "Distance KM":
              item.distanceKm ||
              0,
            "Direction":
              item.direction ||
              "",
            "Start Date":
              item.serviceStartDate ||
              "",
            "End Date":
              item.serviceEndDate ||
              "",
            "Billing":
              item.billingCycle ||
              "",
            "Fee":
              item.amount ||
              0,
            "Billed":
              payment.billed,
            "Paid":
              payment.paid,
            "Pending":
              payment.pending,
            "Status":
              item.status ||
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
      { wch: 12 },
      { wch: 25 },
      { wch: 25 },
      { wch: 16 },
      { wch: 20 },
      { wch: 20 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 }
    ];
    const workbook =
      XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Transport Allotments"
    );
    XLSX.writeFile(
      workbook,
      `Transport_Allotments_${todayText()}.xlsx`
    );
  };
  /* =======================================================
     RESET FILTER
  ======================================================= */
  const clearFilters = () => {
    setFilters({
      collegeId:
        isSuperAdmin
          ? ""
          : currentUserCollegeId,
      userType:
        isStudentRole
          ? "student"
          : isFacultyRole
            ? "faculty"
            : "",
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
              Transport Allotment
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
                Loading Transport Allotment...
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
              Transport Allotment
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Transport Allotment.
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
            Transport Allotment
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
            SYSTEM INFO
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Transport Allotment:
          </strong>{" "}
          Assign routes to students, faculty, staff and
          other users.
          Student transportation charges are automatically
          synchronized with Student Payment for authorized
          transport-management roles.
          {isSelfServiceRole && (
            <span className="ml-2 text-muted">
              <strong>
                Read-only self-service view.
              </strong>
            </span>
          )}
          {syncingFees && (
            <span className="ml-2">
              <strong>
                Synchronizing monthly transportation dues...
              </strong>
            </span>
          )}
        </div>
        {/* =================================================
            DASHBOARD CARDS
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Total Allotments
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
                  Students
                </small>
                <h4 className="mb-0 text-primary">
                  {dashboard.students}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Faculty
                </small>
                <h4 className="mb-0 text-info">
                  {dashboard.faculty}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Active Services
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
                  Transport Paid
                </small>
                <h5 className="mb-0 text-success">
                  ₹
                  {money(
                    dashboard.paid
                  )}
                </h5>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Transport Pending
                </small>
                <h5 className="mb-0 text-danger">
                  ₹
                  {money(
                    dashboard.pending
                  )}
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
                  Transport Allotment Search
                </u>
              </div>
              <div className="d-flex flex-wrap">
                {canManageAllotments &&
                  canAdd && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={
                      openAddModal
                    }
                  >
                    + New Allotment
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
              {/* ================= USER TYPE ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Type
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.userType
                    }
                    disabled={
                      isSelfServiceRole
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            userType:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    <option value="student">
                      Student
                    </option>
                    <option value="faculty">
                      Faculty
                    </option>
                    <option value="staff">
                      Staff
                    </option>
                    <option value="other">
                      Other
                    </option>
                  </select>
                </div>
              </div>
              {/* ================= ROUTE ================= */}
              <div className="col-xl-3 col-lg-3 col-md-6">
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
                    {availableRoutes.map(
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
                            route.routeName ||
                            route.name
                          }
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
                    <option value="active">
                      Active
                    </option>
                    <option value="inactive">
                      Inactive
                    </option>
                    <option value="suspended">
                      Suspended
                    </option>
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
                    placeholder="Name, Bus, Route..."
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
            ALLOTMENT LIST
        ================================================= */}
        <div className="card">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center">
              <div className="card-title mb-0">
                <u>
                  Transport Allotments
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredAllotments.length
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
                    "1650px"
                }}
              >
                <thead>
                  <tr>
                    <th>
                      #
                    </th>
                    <th>
                      Person
                    </th>
                    <th>
                      Type
                    </th>
                    <th>
                      Route
                    </th>
                    <th>
                      Current Bus
                    </th>
                    <th>
                      Pickup
                    </th>
                    <th>
                      Distance
                    </th>
                    <th>
                      Start
                    </th>
                    <th>
                      Billing
                    </th>
                    <th>
                      Fee
                    </th>
                    <th>
                      Billed
                    </th>
                    <th>
                      Paid
                    </th>
                    <th>
                      Pending
                    </th>
                    <th>
                      Status
                    </th>
                    <th
                      style={{
                        minWidth:
                          "220px"
                      }}
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAllotments.map(
                    (
                      item,
                      index
                    ) => {
                      const summary =
                        getTransportSummary(
                          item
                        );
                      const runningVehicle =
                        resolveRouteVehicle(
                          item.routeId,
                          item.routeName,
                          todayText()
                        );
                      const actualBus =
                        runningVehicle?.busNumber ||
                        item.busNumber ||
                        "-";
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
                            <strong>
                              {
                                item.personName ||
                                "-"
                              }
                            </strong>
                            {item.personMobile && (
                              <div className="small text-muted">
                                {
                                  item.personMobile
                                }
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="badge bg-info">
                              {
                                item.userType
                              }
                            </span>
                          </td>
                          <td>
                            <strong>
                              {
                                item.routeName ||
                                "-"
                              }
                            </strong>
                          </td>
                          <td>
                            <strong>
                              {actualBus}
                            </strong>
                            {runningVehicle?.temporary && (
                              <div>
                                <span className="badge bg-warning text-dark">
                                  Temporary
                                </span>
                              </div>
                            )}
                            {!runningVehicle?.available && (
                              <div>
                                <span className="badge bg-danger">
                                  Bus Unavailable
                                </span>
                              </div>
                            )}
                          </td>
                          <td>
                            {
                              item.pickupArea ||
                              "-"
                            }
                            <br />
                            <small className="text-muted">
                              Drop:{" "}
                              {
                                item.dropArea ||
                                "-"
                              }
                            </small>
                          </td>
                          <td>
                            {
                              item.distanceKm ||
                              0
                            } KM
                          </td>
                          <td>
                            {
                              formatDate(
                                item.serviceStartDate
                              )
                            }
                          </td>
                          <td>
                            {
                              item.billingCycle
                            }
                          </td>
                          <td>
                            ₹
                            {
                              money(
                                item.amount
                              )
                            }
                          </td>
                          <td>
                            {item.userType ===
                            "student" ? (
                              <>
                                ₹
                                {
                                  money(
                                    summary.billed
                                  )
                                }
                              </>
                            ) : (
                              <span className="text-muted">
                                -
                              </span>
                            )}
                          </td>
                          <td className="text-success">
                            {item.userType ===
                            "student" ? (
                              <>
                                ₹
                                {
                                  money(
                                    summary.paid
                                  )
                                }
                              </>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="text-danger">
                            {item.userType ===
                            "student" ? (
                              <>
                                ₹
                                {
                                  money(
                                    summary.pending
                                  )
                                }
                              </>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td>
                            {item.status ===
                            "active" ? (
                              <span className="badge bg-success">
                                Active
                              </span>
                            ) : (
                              <span className="badge bg-secondary">
                                {
                                  item.status ||
                                  "Inactive"
                                }
                              </span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-info btn-sm mr-1"
                              onClick={() =>
                                setViewAllotment(
                                  item
                                )
                              }
                            >
                              View
                            </button>
                            {canManageAllotments &&
                              canEdit && (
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
                            {canManageAllotments &&
                              canEdit &&
                              item.status ===
                                "active" && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm mr-1"
                                onClick={() =>
                                  stopService(
                                    item
                                  )
                                }
                              >
                                Stop
                              </button>
                            )}
                            {canManageAllotments &&
                              canDelete && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  deleteAllotment(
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
                  {filteredAllotments.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="15"
                        className="text-center text-muted py-5"
                      >
                        No transport allotments found.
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
          ADD / EDIT ALLOTMENT MODAL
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
                "1180px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto"
            }}
          >
            <form
              className="modal-content"
              onSubmit={
                saveAllotment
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
                    editingAllotment
                      ? "Edit Transport Allotment"
                      : "New Transport Allotment"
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
                  overflowX:
                    "auto",
                  WebkitOverflowScrolling:
                    "touch",
                  flex:
                    "1 1 auto",
                  minHeight:
                    0
                }}
              >
                {/* =========================================
                    PERSON
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Person / User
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
                            Allotment For *
                          </label>
                          <select
                            className="form-control"
                            name="userType"
                            value={
                              form.userType
                            }
                            onChange={
                              handleChange
                            }
                          >
                            <option value="student">
                              Student
                            </option>
                            <option value="faculty">
                              Faculty
                            </option>
                            <option value="staff">
                              Staff
                            </option>
                            <option value="other">
                              Other
                            </option>
                          </select>
                        </div>
                      </div>
                      {form.userType !==
                      "other" && (
                        <div className="col-md-4">
                          <div className="form-group">
                            <label>
                              Search Person
                            </label>
                            <input
                              className="form-control"
                              placeholder="Name, Roll, Employee ID..."
                              value={
                                personSearch
                              }
                              onChange={
                                e =>
                                  setPersonSearch(
                                    e.target.value
                                  )
                              }
                            />
                          </div>
                        </div>
                      )}
                      {form.userType !==
                      "other" && (
                        <div className="col-md-8">
                          <div className="form-group">
                            <label>
                              Select{" "}
                              {
                                form.userType
                              } *
                            </label>
                            <select
                              className="form-control"
                              value={
                                form.userId
                              }
                              onChange={
                                e =>
                                  handlePersonChange(
                                    e.target.value
                                  )
                              }
                              required
                            >
                              <option value="">
                                Select
                              </option>
                              {availablePeople.map(
                                person => (
                                  <option
                                    key={
                                      person.id
                                    }
                                    value={
                                      person.id
                                    }
                                  >
                                    {
                                      person.name
                                    }
                                    {
                                      person.rollNumber
                                        ? ` | Roll: ${person.rollNumber}`
                                        : ""
                                    }
                                    {
                                      person.employeeId
                                        ? ` | ID: ${person.employeeId}`
                                        : ""
                                    }
                                  </option>
                                )
                              )}
                            </select>
                          </div>
                        </div>
                      )}
                      {form.userType ===
                      "other" && (
                        <>
                          <div className="col-md-4">
                            <div className="form-group">
                              <label>
                                Name *
                              </label>
                              <input
                                className="form-control"
                                name="externalName"
                                value={
                                  form.externalName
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
                                Mobile
                              </label>
                              <input
                                className="form-control"
                                name="externalMobile"
                                value={
                                  form.externalMobile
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
                                Reference / ID
                              </label>
                              <input
                                className="form-control"
                                name="externalReference"
                                value={
                                  form.externalReference
                                }
                                onChange={
                                  handleChange
                                }
                              />
                            </div>
                          </div>
                        </>
                      )}
                      {selectedPerson &&
                        form.userType ===
                          "student" && (
                        <div className="col-12">
                          <div
                            className={
                              hasBusFacility(
                                selectedPerson
                              )
                                ? "alert alert-success"
                                : "alert alert-warning"
                            }
                          >
                            <strong>
                              Student Facility:
                            </strong>{" "}
                            {
                              hasBusFacility(
                                selectedPerson
                              )
                                ? "Bus / Transport facility detected in student profile."
                                : "Bus facility is not detected in the student's current facility fields. You may continue if transport is being activated now."
                            }
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* =========================================
                    ROUTE / VEHICLE
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Route & Vehicle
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
                            {availableRoutes
                              .filter(
                                route =>
                                  !form.collegeId ||
                                  !route.collegeId ||
                                  route.collegeId ===
                                    form.collegeId
                              )
                              .map(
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
                                      route.routeName ||
                                      route.name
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
                            Current Bus
                          </label>
                          <input
                            className="form-control"
                            readOnly
                            value={
                              currentRouteVehicle?.busNumber ||
                              form.busNumber ||
                              ""
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-3">
                        <div className="form-group">
                          <label>
                            Bus Type
                          </label>
                          <input
                            className="form-control"
                            readOnly
                            value={
                              currentRouteVehicle?.temporary
                                ? "Temporary / Replacement"
                                : currentRouteVehicle?.available
                                  ? "Regular"
                                  : "Unavailable"
                            }
                          />
                        </div>
                      </div>
                      {form.routeId &&
                        currentRouteVehicle && (
                        <div className="col-12">
                          <div
                            className={
                              currentRouteVehicle.available
                                ? currentRouteVehicle.temporary
                                  ? "alert alert-warning"
                                  : "alert alert-success"
                                : "alert alert-danger"
                            }
                          >
                            <strong>
                              Vehicle Status:
                            </strong>{" "}
                            {
                              currentRouteVehicle.message
                            }
                            {currentRouteVehicle
                              ?.vehicle
                              ?.seatingCapacity && (
                              <>
                                {" | "}
                                <strong>
                                  Seats:
                                </strong>{" "}
                                {
                                  currentRouteVehicle
                                    .vehicle
                                    .seatingCapacity
                                }
                              </>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Pickup Area
                          </label>
                          <input
                            className="form-control"
                            name="pickupArea"
                            value={
                              form.pickupArea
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
                            Drop Area
                          </label>
                          <input
                            className="form-control"
                            name="dropArea"
                            value={
                              form.dropArea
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
                            Distance (KM)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            className="form-control"
                            name="distanceKm"
                            value={
                              form.distanceKm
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
                            Travel Direction
                          </label>
                          <select
                            className="form-control"
                            name="direction"
                            value={
                              form.direction
                            }
                            onChange={
                              handleChange
                            }
                          >
                            <option value="both">
                              Both Side
                            </option>
                            <option value="college_to_area">
                              College → Area
                            </option>
                            <option value="area_to_college">
                              Area → College
                            </option>
                          </select>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Service Start Date *
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="serviceStartDate"
                            value={
                              form.serviceStartDate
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
                            Service End Date
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="serviceEndDate"
                            value={
                              form.serviceEndDate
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
                    BILLING
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Transportation Fee
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Billing Cycle *
                          </label>
                          <select
                            className="form-control"
                            name="billingCycle"
                            value={
                              form.billingCycle
                            }
                            onChange={
                              handleChange
                            }
                          >
                            <option value="monthly">
                              Monthly
                            </option>
                            <option value="semester">
                              Semester
                            </option>
                            <option value="yearly">
                              Yearly
                            </option>
                            <option value="one_time">
                              One Time
                            </option>
                          </select>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Transportation Fee *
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
                              name="amount"
                              value={
                                form.amount
                              }
                              onChange={
                                handleChange
                              }
                              required
                            />
                          </div>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="form-group">
                          <label>
                            Service Status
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
                            <option value="active">
                              Active
                            </option>
                            <option value="inactive">
                              Inactive
                            </option>
                            <option value="suspended">
                              Suspended
                            </option>
                          </select>
                        </div>
                      </div>
                      {form.userType ===
                        "student" && (
                        <div className="col-12">
                          <div className="alert alert-info">
                            <strong>
                              Student Payment Integration:
                            </strong>
                            {" "}
                            If billing is Monthly, a transportation
                            fee entry is generated from the service
                            start date and then on the same date of
                            each following month.
                            <br />
                            Example:
                            {" "}
                            Start 26/09/2026 →
                            {" "}
                            26/09/2026,
                            {" "}
                            26/10/2026,
                            {" "}
                            26/11/2026...
                            <br />
                            Payments made from Student Payment will
                            automatically appear here as Paid.
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* =========================================
                    ACADEMIC INFORMATION
                ========================================= */}
                {form.userType ===
                  "student" && (
                  <div className="card mb-3">
                    <div className="card-header">
                      <div className="card-title mb-0">
                        Student Academic Information
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row gutters">
                        <div className="col-md-3">
                          <div className="form-group">
                            <label>
                              Session
                            </label>
                            <input
                              className="form-control"
                              name="session"
                              value={
                                form.session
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
                              Academic Mode
                            </label>
                            <input
                              className="form-control"
                              name="academicMode"
                              value={
                                form.academicMode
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
                              Semester / Year
                            </label>
                            <input
                              className="form-control"
                              name="semesterOrYear"
                              value={
                                form.semesterOrYear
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
                              Section
                            </label>
                            <input
                              className="form-control"
                              name="section"
                              value={
                                form.section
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
              <div
                className="modal-footer"
                style={{
                  flex:
                    "0 0 auto",
                  flexWrap:
                    "wrap",
                  paddingBottom:
                    "calc(0.75rem + env(safe-area-inset-bottom))"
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
                      : editingAllotment
                        ? "Update Allotment"
                        : "Save Allotment"
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ===================================================
          VIEW DETAILS
      =================================================== */}
      {viewAllotment && (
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
                  Transport Details -{" "}
                  {
                    viewAllotment.personName
                  }
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewAllotment(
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
                  overflowX:
                    "auto",
                  WebkitOverflowScrolling:
                    "touch",
                  flex:
                    "1 1 auto",
                  minHeight:
                    0
                }}
              >
                {(() => {
                  const payment =
                    getTransportSummary(
                      viewAllotment
                    );
                  const running =
                    resolveRouteVehicle(
                      viewAllotment.routeId,
                      viewAllotment.routeName,
                      todayText()
                    );
                  return (
                    <>
                      <div className="row gutters">
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Route
                              </small>
                              <h6>
                                {
                                  viewAllotment.routeName
                                }
                              </h6>
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Currently Running Bus
                              </small>
                              <h6>
                                {
                                  running?.busNumber ||
                                  viewAllotment.busNumber ||
                                  "-"
                                }
                              </h6>
                              {running?.temporary && (
                                <span className="badge bg-warning text-dark">
                                  Temporary / Replacement
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="col-md-4">
                          <div className="card">
                            <div className="card-body">
                              <small className="text-muted">
                                Monthly / Applicable Fee
                              </small>
                              <h6>
                                ₹
                                {
                                  money(
                                    viewAllotment.amount
                                  )
                                }
                              </h6>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="card mb-3">
                        <div className="card-header">
                          <div className="card-title mb-0">
                            Allotment Information
                          </div>
                        </div>
                        <div className="card-body">
                          <div className="row">
                            <div className="col-md-4 mb-3">
                              <strong>
                                Person:
                              </strong>
                              <br />
                              {
                                viewAllotment.personName
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Type:
                              </strong>
                              <br />
                              {
                                viewAllotment.userType
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                College:
                              </strong>
                              <br />
                              {
                                collegeMap[
                                  viewAllotment.collegeId
                                ] ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Pickup:
                              </strong>
                              <br />
                              {
                                viewAllotment.pickupArea ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Drop:
                              </strong>
                              <br />
                              {
                                viewAllotment.dropArea ||
                                "-"
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Distance:
                              </strong>
                              <br />
                              {
                                viewAllotment.distanceKm ||
                                0
                              } KM
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Start Date:
                              </strong>
                              <br />
                              {
                                formatDate(
                                  viewAllotment.serviceStartDate
                                )
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                End Date:
                              </strong>
                              <br />
                              {
                                formatDate(
                                  viewAllotment.serviceEndDate
                                )
                              }
                            </div>
                            <div className="col-md-4 mb-3">
                              <strong>
                                Billing:
                              </strong>
                              <br />
                              {
                                viewAllotment.billingCycle
                              }
                            </div>
                          </div>
                        </div>
                      </div>
                      {viewAllotment.userType ===
                        "student" && (
                        <div className="card">
                          <div className="card-header">
                            <div className="card-title mb-0">
                              Transportation Payment History
                            </div>
                          </div>
                          <div className="card-body">
                            <div className="row gutters">
                              <div className="col-md-4">
                                <div className="alert alert-info">
                                  <strong>
                                    Billed
                                  </strong>
                                  <br />
                                  ₹
                                  {
                                    money(
                                      payment.billed
                                    )
                                  }
                                </div>
                              </div>
                              <div className="col-md-4">
                                <div className="alert alert-success">
                                  <strong>
                                    Paid
                                  </strong>
                                  <br />
                                  ₹
                                  {
                                    money(
                                      payment.paid
                                    )
                                  }
                                </div>
                              </div>
                              <div className="col-md-4">
                                <div className="alert alert-danger">
                                  <strong>
                                    Pending
                                  </strong>
                                  <br />
                                  ₹
                                  {
                                    money(
                                      payment.pending
                                    )
                                  }
                                </div>
                              </div>
                            </div>
                            <div className="table-responsive">
                              <table className="table table-bordered">
                                <thead>
                                  <tr>
                                    <th>
                                      Fee
                                    </th>
                                    <th>
                                      Due Date
                                    </th>
                                    <th>
                                      Amount
                                    </th>
                                    <th>
                                      Status
                                    </th>
                                    <th>
                                      Paid Date
                                    </th>
                                    <th>
                                      Payment Mode
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {payment.feeHeads.map(
                                    item => (
                                      <tr
                                        key={
                                          item.id ||
                                          item.dueDate
                                        }
                                      >
                                        <td>
                                          {
                                            item.title
                                          }
                                        </td>
                                        <td>
                                          {
                                            formatDate(
                                              item.dueDate
                                            )
                                          }
                                        </td>
                                        <td>
                                          ₹
                                          {
                                            money(
                                              item.amount
                                            )
                                          }
                                        </td>
                                        <td>
                                          {item.status ===
                                          "paid" ? (
                                            <span className="badge bg-success">
                                              Paid
                                            </span>
                                          ) : (
                                            <span className="badge bg-warning text-dark">
                                              Pending
                                            </span>
                                          )}
                                        </td>
                                        <td>
                                          {
                                            item.paidAt
                                              ? new Date(
                                                  item.paidAt
                                                ).toLocaleDateString(
                                                  "en-IN"
                                                )
                                              : "-"
                                          }
                                        </td>
                                        <td>
                                          {
                                            item.paymentMode ||
                                            "-"
                                          }
                                        </td>
                                      </tr>
                                    )
                                  )}
                                  {payment.feeHeads.length ===
                                    0 && (
                                    <tr>
                                      <td
                                        colSpan="6"
                                        className="text-center text-muted"
                                      >
                                        No transportation installments generated yet.
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
              <div
                className="modal-footer"
                style={{
                  flex:
                    "0 0 auto",
                  flexWrap:
                    "wrap",
                  paddingBottom:
                    "calc(0.75rem + env(safe-area-inset-bottom))"
                }}
              >
                {canManageAllotments &&
                  canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const item =
                        viewAllotment;
                      setViewAllotment(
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
                    setViewAllotment(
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
export default TransportAllotment;
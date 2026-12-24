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
const getProfileCollegeKey = profile => {
  return (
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
    ""
  );
};
const resolveCollegeForProfile =
  async profile => {
    const collegeKey =
      getProfileCollegeKey(
        profile
      );
    if (!collegeKey) {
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
      if (direct.exists()) {
        return {
          id:
            direct.id,
          ...direct.data()
        };
      }
    } catch (error) {
      console.warn(
        "Direct College Resolve Warning:",
        error
      );
    }
    for (
      const field of
      [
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
                collegeKey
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
          `College Resolve Warning (${field}):`,
          error
        );
      }
    }
    return null;
  };
const money = value => {
  return Number(
    value || 0
  ).toLocaleString(
    "en-IN"
  );
};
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
/* =========================================================
   OPTIONS
========================================================= */
const applicableToOptions = [
  {
    value: "all",
    label: "All Users"
  },
  {
    value: "student",
    label: "Student"
  },
  {
    value: "faculty",
    label: "Faculty"
  },
  {
    value: "staff",
    label: "Staff"
  },
  {
    value: "other",
    label: "Other"
  }
];
const pricingModes = [
  {
    value: "route",
    label: "Route Based"
  },
  {
    value: "area",
    label: "Area / Stop Based"
  },
  {
    value: "km",
    label: "KM Slab Based"
  },
  {
    value: "fixed",
    label: "Fixed Fee"
  }
];
const billingCycles = [
  {
    value: "monthly",
    label: "Monthly"
  },
  {
    value: "semester",
    label: "Semester"
  },
  {
    value: "yearly",
    label: "Yearly"
  },
  {
    value: "one_time",
    label: "One Time"
  }
];
/* =========================================================
   INITIAL FORM
========================================================= */
const createInitialForm = (
  collegeId = ""
) => ({
  collegeId,
  title:
    "",
  applicableTo:
    "student",
  pricingMode:
    "route",
  routeId:
    "",
  routeName:
    "",
  areaName:
    "",
  minKm:
    "",
  maxKm:
    "",
  oneWayAmount:
    "",
  bothWayAmount:
    "",
  amount:
    "",
  billingCycle:
    "monthly",
  effectiveFrom:
    todayText(),
  effectiveTo:
    "",
  status:
    "active",
  remarks:
    ""
});
/* =========================================================
   INITIAL PREVIEW
========================================================= */
const initialPreview = () => ({
  applicableTo:
    "student",
  routeId:
    "",
  areaName:
    "",
  distanceKm:
    "",
  direction:
    "both"
});
/* =========================================================
   COMPONENT
========================================================= */
export const TransportFees = () => {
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
  const canManageFees =
    !isStudentRole;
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
  const canAccessFee =
    item => {
      if (!item) {
        return false;
      }
      if (
        !canAccessCollege(
          item.collegeId
        )
      ) {
        return false;
      }
      if (
        isStudentRole &&
        item.applicableTo !==
          "student" &&
        item.applicableTo !==
          "all"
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
    routes,
    setRoutes
  ] = useState([]);
  const [
    vehicleAssignments,
    setVehicleAssignments
  ] = useState([]);
  /* =======================================================
     FEES
  ======================================================= */
  const [
    feeRules,
    setFeeRules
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
    applicableTo:
      "",
    pricingMode:
      "",
    billingCycle:
      "",
    status:
      "",
    search:
      ""
  });
  /* =======================================================
     ADD / EDIT
  ======================================================= */
  const [
    showFormModal,
    setShowFormModal
  ] = useState(false);
  const [
    editingFee,
    setEditingFee
  ] = useState(null);
  const [
    form,
    setForm
  ] = useState(
    createInitialForm()
  );
  /* =======================================================
     VIEW
  ======================================================= */
  const [
    viewFee,
    setViewFee
  ] = useState(null);
  /* =======================================================
     PREVIEW
  ======================================================= */
  const [
    showPreview,
    setShowPreview
  ] = useState(false);
  const [
    preview,
    setPreview
  ] = useState(
    initialPreview()
  );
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
            setResolvedCollege(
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
            if (userData) {
              const college =
                await resolveCollegeForProfile(
                  userData
                );
              setResolvedCollege(
                college
              );
            } else {
              setResolvedCollege(
                null
              );
            }
          } catch (error) {
            console.error(
              "ERP User Error:",
              error
            );
            setCurrentERPUser(
              null
            );
            setResolvedCollege(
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
     ROLE CHANGE CLEANUP
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }
    setShowFormModal(
      false
    );
    setEditingFee(
      null
    );
    setViewFee(
      null
    );
    setShowPreview(
      false
    );
    setRoutes(
      []
    );
    setVehicleAssignments(
      []
    );
    setFeeRules(
      []
    );
    setScopeError(
      ""
    );
    const lockedCollegeId =
      isSuperAdmin
        ? ""
        : currentUserCollegeId;
    setFilters({
      collegeId:
        lockedCollegeId,
      applicableTo:
        "",
      pricingMode:
        "",
      billingCycle:
        "",
      status:
        "",
      search:
        ""
    });
    setForm(
      createInitialForm(
        lockedCollegeId
      )
    );
    setPreview(
      initialPreview()
    );
  }, [
    activeRole,
    isSuperAdmin,
    currentUserCollegeId,
    permissionLoading,
    currentUserLoading
  ]);
  /* =======================================================
     CLOSE FORM IF ACTION PERMISSION DISAPPEARS
  ======================================================= */
  useEffect(() => {
    if (
      showFormModal &&
      (
        !canManageFees ||
        (
          editingFee
            ? !canEdit
            : !canAdd
        )
      )
    ) {
      setShowFormModal(
        false
      );
      setEditingFee(
        null
      );
    }
  }, [
    showFormModal,
    editingFee,
    canAdd,
    canEdit,
    canManageFees
  ]);
  /* =======================================================
     COLLEGE SCOPE
  ======================================================= */
  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading ||
      !canView
    ) {
      return;
    }
    if (isSuperAdmin) {
      return;
    }
    if (!currentUserCollegeId) {
      setScopeError(
        "No valid college is assigned to your ERP user account."
      );
      return;
    }
    setFilters(
      previous => ({
        ...previous,
        collegeId:
          currentUserCollegeId
      })
    );
    setForm(
      previous => ({
        ...previous,
        collegeId:
          currentUserCollegeId
      })
    );
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    isSuperAdmin,
    currentUserCollegeId
  ]);
  /* =======================================================
     INITIAL LOAD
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
     LOAD MASTER DATA
  ======================================================= */
  const loadMasterData =
    async () => {
      try {
        setPageLoading(
          true
        );
        await Promise.all([
          fetchColleges(),
          fetchRoutes(),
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
          setColleges(
            data
          );
          return;
        }
        if (
          !resolvedCollege ||
          !currentUserCollegeId
        ) {
          setColleges(
            []
          );
          return;
        }
        setColleges([
          resolvedCollege
        ]);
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
     ROUTES
  ======================================================= */
  const fetchRoutes =
    async () => {
      try {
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
          if (!currentUserCollegeId) {
            setRoutes(
              []
            );
            return;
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
                  currentUserCollegeId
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
        setRoutes(
          data
        );
      } catch (error) {
        console.warn(
          "Transport Routes Error:",
          error
        );
        setRoutes(
          []
        );
      }
    };
  /* =======================================================
     ASSIGN VEHICLE FALLBACK ROUTES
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
          if (!currentUserCollegeId) {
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
        const data =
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
        console.warn(
          "Vehicle Assignment Error:",
          error
        );
        setVehicleAssignments(
          []
        );
      }
    };
  /* =======================================================
     REAL-TIME FEE MASTER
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
      setFeeRules(
        []
      );
      return;
    }
    const feeSource =
      isSuperAdmin
        ? collection(
            db,
            "transport_fee_master"
          )
        : query(
            collection(
              db,
              "transport_fee_master"
            ),
            where(
              "collegeId",
              "==",
              currentUserCollegeId
            )
          );
    const unsubscribe =
      onSnapshot(
        feeSource,
        snapshot => {
          let data =
            snapshot.docs.map(
              item => ({
                id:
                  item.id,
                ...item.data()
              })
            );
          if (isStudentRole) {
            data =
              data.filter(
                item =>
                  item.applicableTo ===
                    "student" ||
                  item.applicableTo ===
                    "all"
              );
          }
          data.sort(
            (
              a,
              b
            ) =>
              String(
                a.title ||
                a.routeName ||
                a.areaName ||
                ""
              ).localeCompare(
                String(
                  b.title ||
                  b.routeName ||
                  b.areaName ||
                  ""
                )
              )
          );
          setFeeRules(
            data
          );
        },
        error => {
          console.error(
            "Transport Fee Listener Error:",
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
    isSuperAdmin,
    isStudentRole,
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
              item.name ||
              item.collegeName ||
              ""
            ]
          )
        ),
      [
        colleges
      ]
    );
  /* =======================================================
     ROUTES WITH FALLBACK
  ======================================================= */
  const availableRoutes =
    useMemo(() => {
      const map =
        new Map();
      routes.forEach(
        route => {
          map.set(
            route.id,
            route
          );
        }
      );
      vehicleAssignments.forEach(
        assignment => {
          const routeId =
            assignment.routeId ||
            assignment.routeName;
          if (!routeId) {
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
                collegeId:
                  assignment.collegeId ||
                  "",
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
                stops:
                  assignment.stops ||
                  []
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
     ROUTE MAP
  ======================================================= */
  const routeMap =
    useMemo(
      () =>
        Object.fromEntries(
          availableRoutes.map(
            item => [
              item.id,
              item
            ]
          )
        ),
      [
        availableRoutes
      ]
    );
  /* =======================================================
     SELECTED ROUTE
  ======================================================= */
  const selectedRoute =
    useMemo(
      () =>
        routeMap[
          form.routeId
        ] ||
        null,
      [
        routeMap,
        form.routeId
      ]
    );
  /* =======================================================
     FILTERED FEES
  ======================================================= */
  const filteredFees =
    useMemo(() => {
      const search =
        normalizeText(
          filters.search
        );
      return feeRules.filter(
        item => {
          if (
            !canAccessFee(
              item
            )
          ) {
            return false;
          }
          const collegeMatch =
            !filters.collegeId ||
            item.collegeId ===
              filters.collegeId;
          const userTypeMatch =
            !filters.applicableTo ||
            item.applicableTo ===
              filters.applicableTo;
          const modeMatch =
            !filters.pricingMode ||
            item.pricingMode ===
              filters.pricingMode;
          const billingMatch =
            !filters.billingCycle ||
            item.billingCycle ===
              filters.billingCycle;
          const statusMatch =
            !filters.status ||
            item.status ===
              filters.status;
          const searchable =
            [
              item.title,
              item.routeName,
              item.areaName,
              item.pricingMode,
              item.applicableTo,
              item.billingCycle,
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
            userTypeMatch &&
            modeMatch &&
            billingMatch &&
            statusMatch &&
            searchMatch
          );
        }
      );
    }, [
      feeRules,
      filters
    ]);
  /* =======================================================
     DASHBOARD
  ======================================================= */
  const dashboard =
    useMemo(() => {
      let active =
        0;
      let student =
        0;
      let faculty =
        0;
      let routeBased =
        0;
      let areaBased =
        0;
      let kmBased =
        0;
      filteredFees.forEach(
        item => {
          if (
            item.status ===
            "active"
          ) {
            active += 1;
          }
          if (
            item.applicableTo ===
              "student" ||
            item.applicableTo ===
              "all"
          ) {
            student += 1;
          }
          if (
            item.applicableTo ===
              "faculty" ||
            item.applicableTo ===
              "all"
          ) {
            faculty += 1;
          }
          if (
            item.pricingMode ===
            "route"
          ) {
            routeBased += 1;
          }
          if (
            item.pricingMode ===
            "area"
          ) {
            areaBased += 1;
          }
          if (
            item.pricingMode ===
            "km"
          ) {
            kmBased += 1;
          }
        }
      );
      return {
        total:
          filteredFees.length,
        active,
        student,
        faculty,
        routeBased,
        areaBased,
        kmBased
      };
    }, [
      filteredFees
    ]);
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
        "pricingMode"
      ) {
        setForm(
          previous => ({
            ...previous,
            pricingMode:
              value,
            routeId:
              "",
            routeName:
              "",
            areaName:
              "",
            minKm:
              "",
            maxKm:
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
     ROUTE CHANGE
  ======================================================= */
  const handleRouteChange =
    routeId => {
      const route =
        routeMap[
          routeId
        ];
      setForm(
        previous => ({
          ...previous,
          routeId,
          routeName:
            route?.routeName ||
            route?.name ||
            "",
          areaName:
            previous.pricingMode ===
              "area"
              ? previous.areaName
              : "",
          minKm:
            previous.pricingMode ===
              "km"
              ? previous.minKm
              : "",
          maxKm:
            previous.pricingMode ===
              "km"
              ? previous.maxKm
              : ""
        })
      );
    };
  /* =======================================================
     OPEN ADD
  ======================================================= */
  const openAddModal = () => {
    if (
      !canManageFees ||
      !canAdd
    ) {
      alert(
        isStudentRole
          ? "Student role has read-only access to Transport Fees."
          : "You do not have Add permission."
      );
      return;
    }
    setEditingFee(
      null
    );
    setForm(
      createInitialForm(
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
        !canManageFees ||
        !canEdit
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Transport Fees."
            : "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessFee(
          item
        )
      ) {
        alert(
          "You cannot edit a fee rule outside your permitted scope."
        );
        return;
      }
      setEditingFee(
        item
      );
      setForm({
        collegeId:
          item.collegeId ||
          "",
        title:
          item.title ||
          "",
        applicableTo:
          item.applicableTo ||
          "student",
        pricingMode:
          item.pricingMode ||
          "route",
        routeId:
          item.routeId ||
          "",
        routeName:
          item.routeName ||
          "",
        areaName:
          item.areaName ||
          "",
        minKm:
          item.minKm ??
          "",
        maxKm:
          item.maxKm ??
          "",
        oneWayAmount:
          item.oneWayAmount ??
          item.amount ??
          "",
        bothWayAmount:
          item.bothWayAmount ??
          item.amount ??
          "",
        amount:
          item.amount ||
          "",
        billingCycle:
          item.billingCycle ||
          "monthly",
        effectiveFrom:
          item.effectiveFrom ||
          todayText(),
        effectiveTo:
          item.effectiveTo ||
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
     VALIDATE
  ======================================================= */
  const validateForm = () => {
    if (!canManageFees) {
      alert(
        "Student role has read-only access to Transport Fees."
      );
      return false;
    }
    if (!form.collegeId) {
      alert(
        "Please select College."
      );
      return false;
    }
    if (
      !colleges.some(
        item =>
          String(
            item.id
          ) ===
          String(
            form.collegeId
          )
      )
    ) {
      alert(
        "Selected College is not available in your permitted scope."
      );
      return false;
    }
    if (!form.title.trim()) {
      alert(
        "Please enter Fee Rule Title."
      );
      return false;
    }
    /* ================= ROUTE ================= */
    if (
      form.pricingMode ===
      "route"
    ) {
      if (!form.routeId) {
        alert(
          "Please select Route."
        );
        return false;
      }
    }
    /* ================= AREA ================= */
    if (
      form.pricingMode ===
      "area"
    ) {
      if (!form.routeId) {
        alert(
          "Please select Route."
        );
        return false;
      }
      if (!form.areaName.trim()) {
        alert(
          "Please enter Area / Stop Name."
        );
        return false;
      }
    }
    /* ================= KM ================= */
    if (
      form.pricingMode ===
      "km"
    ) {
      if (
        form.minKm ===
          "" ||
        Number(
          form.minKm
        ) <
          0
      ) {
        alert(
          "Please enter valid Minimum KM."
        );
        return false;
      }
      if (
        form.maxKm ===
          "" ||
        Number(
          form.maxKm
        ) <=
          0
      ) {
        alert(
          "Please enter valid Maximum KM."
        );
        return false;
      }
      if (
        Number(
          form.maxKm
        ) <
        Number(
          form.minKm
        )
      ) {
        alert(
          "Maximum KM cannot be less than Minimum KM."
        );
        return false;
      }
    }
    /* ================= AMOUNTS ================= */
    const oneWay =
      Number(
        form.oneWayAmount ||
        0
      );
    const bothWay =
      Number(
        form.bothWayAmount ||
        0
      );
    if (
      oneWay <=
        0 &&
      bothWay <=
        0
    ) {
      alert(
        "Please enter One Way or Both Way fee amount."
      );
      return false;
    }
    if (
      form.effectiveTo &&
      form.effectiveFrom &&
      form.effectiveTo <
        form.effectiveFrom
    ) {
      alert(
        "Effective To date cannot be before Effective From date."
      );
      return false;
    }
    if (
      !canAccessCollege(
        form.collegeId
      )
    ) {
      alert(
        "You cannot create or edit fee rules outside your assigned college."
      );
      return false;
    }
    if (
      (
        form.pricingMode ===
          "route" ||
        form.pricingMode ===
          "area"
      ) &&
      form.routeId
    ) {
      const route =
        routeMap[
          form.routeId
        ];
      if (!route) {
        alert(
          "Selected route is not available in your permitted scope."
        );
        return false;
      }
      if (
        route.collegeId &&
        String(
          route.collegeId
        ) !==
        String(
          form.collegeId
        )
      ) {
        alert(
          "Selected route does not belong to the selected college."
        );
        return false;
      }
    }
    /* =====================================================
       DUPLICATE / OVERLAPPING RULE
    ===================================================== */
    const duplicate =
      feeRules.find(
        item => {
          if (
            item.id ===
            editingFee?.id
          ) {
            return false;
          }
          if (
            item.collegeId !==
            form.collegeId
          ) {
            return false;
          }
          if (
            item.applicableTo !==
            form.applicableTo
          ) {
            return false;
          }
          if (
            item.pricingMode !==
            form.pricingMode
          ) {
            return false;
          }
          if (
            item.billingCycle !==
            form.billingCycle
          ) {
            return false;
          }
          if (
            form.pricingMode ===
              "route"
          ) {
            return (
              item.routeId ===
              form.routeId
            );
          }
          if (
            form.pricingMode ===
              "area"
          ) {
            return (
              item.routeId ===
                form.routeId &&
              normalizeText(
                item.areaName
              ) ===
                normalizeText(
                  form.areaName
                )
            );
          }
          if (
            form.pricingMode ===
              "km"
          ) {
            const existingMin =
              Number(
                item.minKm ||
                0
              );
            const existingMax =
              Number(
                item.maxKm ||
                0
              );
            const newMin =
              Number(
                form.minKm ||
                0
              );
            const newMax =
              Number(
                form.maxKm ||
                0
              );
            return (
              newMin <=
                existingMax &&
              existingMin <=
                newMax
            );
          }
          if (
            form.pricingMode ===
              "fixed"
          ) {
            return true;
          }
          return false;
        }
      );
    if (duplicate) {
      const confirmed =
        window.confirm(
          `A similar fee rule already exists:\n\n${duplicate.title || "Transport Fee"}\n\nDo you still want to save another rule?`
        );
      if (!confirmed) {
        return false;
      }
    }
    return true;
  };
  /* =======================================================
     SAVE FEE RULE
  ======================================================= */
  const saveFeeRule =
    async e => {
      e.preventDefault();
      if (
        !canManageFees ||
        (
          editingFee
            ? !canEdit
            : !canAdd
        )
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Transport Fees."
            : "You do not have permission for this operation."
        );
        return;
      }
      if (
        editingFee &&
        !canAccessFee(
          editingFee
        )
      ) {
        alert(
          "You cannot update a fee rule outside your permitted scope."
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
        const route =
          routeMap[
            form.routeId
          ];
        const oneWayAmount =
          Number(
            form.oneWayAmount ||
            0
          );
        const bothWayAmount =
          Number(
            form.bothWayAmount ||
            0
          );
        /*
         * `amount` is kept because TransportAllotment
         * already uses it as fallback.
         *
         * Prefer Both Way as default/general amount.
         */
        const defaultAmount =
          bothWayAmount >
          0
            ? bothWayAmount
            : oneWayAmount;
        const data = {
          collegeId:
            form.collegeId,
          title:
            form.title.trim(),
          applicableTo:
            form.applicableTo,
          pricingMode:
            form.pricingMode,
          routeId:
            (
              form.pricingMode ===
                "route" ||
              form.pricingMode ===
                "area"
            )
              ? form.routeId
              : "",
          routeName:
            (
              form.pricingMode ===
                "route" ||
              form.pricingMode ===
                "area"
            )
              ? (
                  route?.routeName ||
                  route?.name ||
                  form.routeName ||
                  ""
                )
              : "",
          areaName:
            form.pricingMode ===
              "area"
              ? form.areaName.trim()
              : "",
          minKm:
            form.pricingMode ===
              "km"
              ? Number(
                  form.minKm
                )
              : null,
          maxKm:
            form.pricingMode ===
              "km"
              ? Number(
                  form.maxKm
                )
              : null,
          oneWayAmount,
          bothWayAmount,
          amount:
            defaultAmount,
          billingCycle:
            form.billingCycle,
          effectiveFrom:
            form.effectiveFrom,
          effectiveTo:
            form.effectiveTo,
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
        if (editingFee) {
          await setDoc(
            doc(
              db,
              "transport_fee_master",
              editingFee.id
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
              "transport_fee_master"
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
          editingFee
            ? "Transport fee rule updated successfully."
            : "Transport fee rule created successfully."
        );
        setShowFormModal(
          false
        );
        setEditingFee(
          null
        );
      } catch (error) {
        console.error(
          "Transport Fee Save Error:",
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
     TOGGLE ACTIVE / INACTIVE
  ======================================================= */
  const toggleStatus =
    async item => {
      if (
        !canManageFees ||
        !canEdit
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Transport Fees."
            : "You do not have Edit permission."
        );
        return;
      }
      if (
        !canAccessFee(
          item
        )
      ) {
        alert(
          "You cannot change a fee rule outside your permitted scope."
        );
        return;
      }
      const newStatus =
        item.status ===
          "active"
          ? "inactive"
          : "active";
      const confirmed =
        window.confirm(
          `Change "${item.title}" status to ${newStatus}?`
        );
      if (!confirmed) {
        return;
      }
      try {
        await setDoc(
          doc(
            db,
            "transport_fee_master",
            item.id
          ),
          {
            status:
              newStatus,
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
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     DELETE
  ======================================================= */
  const deleteFeeRule =
    async item => {
      if (
        !canManageFees ||
        !canDelete
      ) {
        alert(
          isStudentRole
            ? "Student role has read-only access to Transport Fees."
            : "You do not have Delete permission."
        );
        return;
      }
      if (
        !canAccessFee(
          item
        )
      ) {
        alert(
          "You cannot delete a fee rule outside your permitted scope."
        );
        return;
      }
      const confirmed =
        window.confirm(
          `Delete fee rule "${item.title}"?\n\nExisting student transport fee records will not be removed because their actual amount is already stored in the allotment/payment ledger.`
        );
      if (!confirmed) {
        return;
      }
      try {
        await deleteDoc(
          doc(
            db,
            "transport_fee_master",
            item.id
          )
        );
        setViewFee(
          null
        );
        alert(
          "Transport fee rule deleted successfully."
        );
      } catch (error) {
        alert(
          error.message
        );
      }
    };
  /* =======================================================
     FIND APPLICABLE RULE - SAME LOGIC AS TRANSPORT ALLOTMENT
  ======================================================= */
  const calculatePreview =
    () => {
      const selectedRoute =
        routeMap[
          preview.routeId
        ];
      let candidates =
        feeRules.filter(
          item => {
            if (
              item.status !==
              "active"
            ) {
              return false;
            }
            if (
              filters.collegeId &&
              item.collegeId !==
                filters.collegeId
            ) {
              return false;
            }
            const applicable =
              item.applicableTo ===
                "all" ||
              item.applicableTo ===
                preview.applicableTo;
            if (!applicable) {
              return false;
            }
            /* ================= EFFECTIVE DATE ================= */
            const today =
              todayText();
            if (
              item.effectiveFrom &&
              item.effectiveFrom >
                today
            ) {
              return false;
            }
            if (
              item.effectiveTo &&
              item.effectiveTo <
                today
            ) {
              return false;
            }
            /* ================= ROUTE ================= */
            if (
              item.routeId &&
              item.routeId !==
                preview.routeId
            ) {
              return false;
            }
            /* ================= AREA ================= */
            if (
              item.areaName
            ) {
              if (
                normalizeText(
                  item.areaName
                ) !==
                  normalizeText(
                    preview.areaName
                  )
              ) {
                return false;
              }
            }
            /* ================= KM ================= */
            if (
              item.pricingMode ===
                "km"
            ) {
              const km =
                Number(
                  preview.distanceKm ||
                  0
                );
              if (
                km <
                Number(
                  item.minKm ||
                  0
                )
              ) {
                return false;
              }
              if (
                km >
                Number(
                  item.maxKm ||
                  0
                )
              ) {
                return false;
              }
            }
            return true;
          }
        );
      /*
       * Most specific wins:
       * Area > Route > KM > Fixed
       */
      const priority = {
        area:
          40,
        route:
          30,
        km:
          20,
        fixed:
          10
      };
      candidates =
        candidates.sort(
          (
            a,
            b
          ) =>
            (
              priority[
                b.pricingMode
              ] ||
              0
            ) -
            (
              priority[
                a.pricingMode
              ] ||
              0
            )
        );
      const selected =
        candidates[0];
      if (!selected) {
        return {
          found:
            false,
          amount:
            0,
          rule:
            null,
          route:
            selectedRoute
        };
      }
      const amount =
        preview.direction ===
          "both"
          ? Number(
              selected.bothWayAmount ||
              selected.amount ||
              0
            )
          : Number(
              selected.oneWayAmount ||
              selected.amount ||
              0
            );
      return {
        found:
          true,
        amount,
        rule:
          selected,
        route:
          selectedRoute
      };
    };
  /* =======================================================
     PREVIEW RESULT
  ======================================================= */
  const previewResult =
    useMemo(
      () =>
        calculatePreview(),
      [
        preview,
        feeRules,
        filters.collegeId,
        routeMap
      ]
    );
  /* =======================================================
     OPEN VIEW
  ======================================================= */
  const openViewFee =
    item => {
      if (
        !canView ||
        !canAccessFee(
          item
        )
      ) {
        alert(
          "You cannot view this fee rule."
        );
        return;
      }
      setViewFee(
        item
      );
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
      filteredFees.length ===
      0
    ) {
      alert(
        "No transport fee rules available."
      );
      return;
    }
    const rows =
      filteredFees.map(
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
          "Fee Rule":
            item.title ||
            "",
          "Applicable To":
            item.applicableTo ||
            "",
          "Pricing Mode":
            item.pricingMode ||
            "",
          "Route":
            item.routeName ||
            "",
          "Area / Stop":
            item.areaName ||
            "",
          "Minimum KM":
            item.minKm ??
            "",
          "Maximum KM":
            item.maxKm ??
            "",
          "One Way Fee":
            item.oneWayAmount ||
            0,
          "Both Way Fee":
            item.bothWayAmount ||
            0,
          "Billing Cycle":
            item.billingCycle ||
            "",
          "Effective From":
            item.effectiveFrom ||
            "",
          "Effective To":
            item.effectiveTo ||
            "",
          "Status":
            item.status ||
            "",
          "Remarks":
            item.remarks ||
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
      "Transport Fees"
    );
    XLSX.writeFile(
      workbook,
      `Transport_Fee_Master_${todayText()}.xlsx`
    );
  };
  /* =======================================================
     CLEAR FILTER
  ======================================================= */
  const clearFilters = () => {
    setFilters({
      collegeId:
        isSuperAdmin
          ? ""
          : currentUserCollegeId,
      applicableTo:
        "",
      pricingMode:
        "",
      billingCycle:
        "",
      status:
        "",
      search:
        ""
    });
  };
  /* =======================================================
     MODE LABEL
  ======================================================= */
  const getModeLabel =
    value => {
      return (
        pricingModes.find(
          item =>
            item.value ===
            value
        )?.label ||
        value ||
        "-"
      );
    };
  /* =======================================================
     USER TYPE LABEL
  ======================================================= */
  const getApplicableLabel =
    value => {
      return (
        applicableToOptions.find(
          item =>
            item.value ===
            value
        )?.label ||
        value ||
        "-"
      );
    };
  /* =======================================================
     BILLING LABEL
  ======================================================= */
  const getBillingLabel =
    value => {
      return (
        billingCycles.find(
          item =>
            item.value ===
            value
        )?.label ||
        value ||
        "-"
      );
    };
  /* =======================================================
     PRICING CONDITION
  ======================================================= */
  const getPricingCondition =
    item => {
      switch (
        item.pricingMode
      ) {
        case "route":
          return (
            item.routeName ||
            "-"
          );
        case "area":
          return (
            `${item.areaName || "-"} | ${item.routeName || "-"}`
          );
        case "km":
          return (
            `${item.minKm || 0} - ${item.maxKm || 0} KM`
          );
        case "fixed":
          return "Fixed Fee";
        default:
          return "-";
      }
    };
  /* =======================================================
     LOADING
  ======================================================= */
  if (
    permissionLoading ||
    currentUserLoading
  ) {
    return (
      <div className="container-fluid transport-fees-page">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Transport Fees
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
                Loading Transport Fees...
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
      <div className="container-fluid transport-fees-page">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Transportation
            </li>
            <li className="breadcrumb-item active">
              Transport Fees
            </li>
          </ol>
        </div>
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for Transport Fees.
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
    <div className="container-fluid transport-fees-page">
      {/* ===================================================
          PAGE HEADER
      =================================================== */}
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Transportation
          </li>
          <li className="breadcrumb-item active">
            Transport Fees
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
            Student role has read-only access to transport fee rules
            applicable to Students / All Users. Add, Edit, Status Change
            and Delete actions are disabled.
          </div>
        )}
        {/* =================================================
            INFO
        ================================================= */}
        <div className="alert alert-info">
          <strong>
            Transport Fee Master:
          </strong>{" "}
          Configure transportation charges by Route,
          Area / Stop, KM slab or Fixed Fee.
          Separate fees can be defined for Students,
          Faculty, Staff and Others.
        </div>
        {/* =================================================
            SUMMARY
        ================================================= */}
        <div className="row gutters">
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Fee Rules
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
                  Student Rules
                </small>
                <h4 className="mb-0 text-primary">
                  {dashboard.student}
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  Faculty Rules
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
                  Route / Area
                </small>
                <h4 className="mb-0">
                  {
                    dashboard.routeBased +
                    dashboard.areaBased
                  }
                </h4>
              </div>
            </div>
          </div>
          <div className="col-xl-2 col-lg-4 col-md-4 col-sm-6">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">
                  KM Slabs
                </small>
                <h4 className="mb-0 text-warning">
                  {dashboard.kmBased}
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
                  Transport Fee Search & Filter
                </u>
              </div>
              <div className="d-flex flex-wrap">
                {canManageFees && canAdd && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={
                      openAddModal
                    }
                  >
                    + Add Fee Rule
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-info btn-sm mr-2"
                  onClick={() =>
                    setShowPreview(
                      true
                    )
                  }
                >
                  Fee Calculator
                </button>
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
              {/* ================= APPLICABLE TO ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Applicable To
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.applicableTo
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            applicableTo:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    {applicableToOptions.map(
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
              {/* ================= MODE ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Pricing Type
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.pricingMode
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            pricingMode:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    {pricingModes.map(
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
              {/* ================= BILLING ================= */}
              <div className="col-xl-2 col-lg-3 col-md-6">
                <div className="form-group">
                  <label>
                    Billing
                  </label>
                  <select
                    className="form-control"
                    value={
                      filters.billingCycle
                    }
                    onChange={
                      e =>
                        setFilters(
                          previous => ({
                            ...previous,
                            billingCycle:
                              e.target.value
                          })
                        )
                    }
                  >
                    <option value="">
                      All
                    </option>
                    {billingCycles.map(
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
              {/* ================= STATUS ================= */}
              <div className="col-xl-1 col-lg-3 col-md-6">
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
                  </select>
                </div>
              </div>
              {/* ================= SEARCH ================= */}
              <div className="col-xl-2 col-lg-9 col-md-6">
                <div className="form-group">
                  <label>
                    Search
                  </label>
                  <input
                    className="form-control"
                    placeholder="Route, area..."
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
            FEE LIST
        ================================================= */}
        <div className="card">
          <div className="card-header">
            <div className="d-flex justify-content-between align-items-center">
              <div className="card-title mb-0">
                <u>
                  Transport Fee Rules
                </u>
              </div>
              <span className="badge bg-danger">
                Total:{" "}
                {
                  filteredFees.length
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
                    "1500px"
                }}
              >
                <thead>
                  <tr>
                    <th>
                      #
                    </th>
                    <th>
                      Fee Rule
                    </th>
                    <th>
                      Applicable To
                    </th>
                    <th>
                      Pricing Type
                    </th>
                    <th>
                      Condition
                    </th>
                    <th>
                      One Way
                    </th>
                    <th>
                      Both Way
                    </th>
                    <th>
                      Billing
                    </th>
                    <th>
                      Effective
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
                  {filteredFees.map(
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
                              item.title ||
                              "-"
                            }
                          </strong>
                          {item.remarks && (
                            <div className="small text-muted">
                              {
                                item.remarks
                              }
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge bg-info">
                            {
                              getApplicableLabel(
                                item.applicableTo
                              )
                            }
                          </span>
                        </td>
                        <td>
                          {
                            getModeLabel(
                              item.pricingMode
                            )
                          }
                        </td>
                        <td>
                          {
                            getPricingCondition(
                              item
                            )
                          }
                        </td>
                        <td className="text-success">
                          ₹
                          {
                            money(
                              item.oneWayAmount
                            )
                          }
                        </td>
                        <td className="text-primary">
                          ₹
                          {
                            money(
                              item.bothWayAmount
                            )
                          }
                        </td>
                        <td>
                          {
                            getBillingLabel(
                              item.billingCycle
                            )
                          }
                        </td>
                        <td>
                          {
                            formatDate(
                              item.effectiveFrom
                            )
                          }
                          <br />
                          <small className="text-muted">
                            to{" "}
                            {
                              item.effectiveTo
                                ? formatDate(
                                    item.effectiveTo
                                  )
                                : "Open Ended"
                            }
                          </small>
                        </td>
                        <td>
                          {item.status ===
                          "active" ? (
                            <span className="badge bg-success">
                              Active
                            </span>
                          ) : (
                            <span className="badge bg-secondary">
                              Inactive
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-info btn-sm mr-1"
                            onClick={() =>
                              openViewFee(
                                item
                              )
                            }
                          >
                            View
                          </button>
                          {canManageFees && canEdit && (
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
                          {canManageFees && canEdit && (
                            <button
                              type="button"
                              className={
                                item.status ===
                                  "active"
                                  ? "btn btn-secondary btn-sm mr-1"
                                  : "btn btn-success btn-sm mr-1"
                              }
                              onClick={() =>
                                toggleStatus(
                                  item
                                )
                              }
                            >
                              {
                                item.status ===
                                  "active"
                                  ? "Disable"
                                  : "Activate"
                              }
                            </button>
                          )}
                          {canManageFees && canDelete && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                deleteFeeRule(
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
                  {filteredFees.length ===
                    0 && (
                    <tr>
                      <td
                        colSpan="11"
                        className="text-center text-muted py-5"
                      >
                        No transport fee rules found.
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
                "1100px",
              height:
                "calc(100dvh - 20px)",
              margin:
                "0 auto"
            }}
          >
            <form
              className="modal-content"
              onSubmit={
                saveFeeRule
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
                    editingFee
                      ? "Edit Transport Fee"
                      : "Create Transport Fee"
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
                    BASIC
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Fee Rule Information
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
                            Fee Rule Title *
                          </label>
                          <input
                            className="form-control"
                            name="title"
                            placeholder="Example: Sarnath Student Monthly Fee"
                            value={
                              form.title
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
                            Applicable To *
                          </label>
                          <select
                            className="form-control"
                            name="applicableTo"
                            value={
                              form.applicableTo
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {applicableToOptions.map(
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
                            Pricing Method *
                          </label>
                          <select
                            className="form-control"
                            name="pricingMode"
                            value={
                              form.pricingMode
                            }
                            onChange={
                              handleChange
                            }
                          >
                            {pricingModes.map(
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
                            {billingCycles.map(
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
                            <option value="active">
                              Active
                            </option>
                            <option value="inactive">
                              Inactive
                            </option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    PRICING CONDITION
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Pricing Condition
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      {/* ================= ROUTE ================= */}
                      {(form.pricingMode ===
                        "route" ||
                        form.pricingMode ===
                          "area") && (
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
                      )}
                      {/* ================= AREA ================= */}
                      {form.pricingMode ===
                        "area" && (
                        <div className="col-md-6">
                          <div className="form-group">
                            <label>
                              Area / Stop Name *
                            </label>
                            <input
                              className="form-control"
                              name="areaName"
                              placeholder="Example: Pandeypur"
                              value={
                                form.areaName
                              }
                              onChange={
                                handleChange
                              }
                              required
                            />
                          </div>
                        </div>
                      )}
                      {/* ================= KM ================= */}
                      {form.pricingMode ===
                        "km" && (
                        <>
                          <div className="col-md-6">
                            <div className="form-group">
                              <label>
                                Minimum Distance (KM) *
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                className="form-control"
                                name="minKm"
                                value={
                                  form.minKm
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
                                Maximum Distance (KM) *
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                className="form-control"
                                name="maxKm"
                                value={
                                  form.maxKm
                                }
                                onChange={
                                  handleChange
                                }
                                required
                              />
                            </div>
                          </div>
                        </>
                      )}
                      {form.pricingMode ===
                        "fixed" && (
                        <div className="col-12">
                          <div className="alert alert-info mb-0">
                            Fixed Fee will be applicable without Route,
                            Area or KM condition.
                          </div>
                        </div>
                      )}
                      {selectedRoute && (
                        <div className="col-12">
                          <div className="alert alert-light border">
                            <strong>
                              Selected Route:
                            </strong>{" "}
                            {
                              selectedRoute.routeName ||
                              selectedRoute.name
                            }
                            {selectedRoute.distanceKm && (
                              <>
                                {" | "}
                                <strong>
                                  Distance:
                                </strong>{" "}
                                {
                                  selectedRoute.distanceKm
                                } KM
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {/* =========================================
                    AMOUNTS
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Transportation Amount
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            One Way Amount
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
                              name="oneWayAmount"
                              value={
                                form.oneWayAmount
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                          <small className="text-muted">
                            College → Area or Area → College.
                          </small>
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Both Way Amount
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
                              name="bothWayAmount"
                              value={
                                form.bothWayAmount
                              }
                              onChange={
                                handleChange
                              }
                            />
                          </div>
                          <small className="text-muted">
                            Area → College + College → Area.
                          </small>
                        </div>
                      </div>
                      <div className="col-12">
                        <div className="alert alert-info mb-0">
                          <strong>
                            Example:
                          </strong>{" "}
                          If One Way = ₹1,500 and Both Way = ₹2,500,
                          Transport Allotment automatically picks the
                          amount according to the selected travel direction.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* =========================================
                    EFFECTIVE PERIOD
                ========================================= */}
                <div className="card mb-3">
                  <div className="card-header">
                    <div className="card-title mb-0">
                      Validity
                    </div>
                  </div>
                  <div className="card-body">
                    <div className="row gutters">
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Effective From
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="effectiveFrom"
                            value={
                              form.effectiveFrom
                            }
                            onChange={
                              handleChange
                            }
                          />
                        </div>
                      </div>
                      <div className="col-md-6">
                        <div className="form-group">
                          <label>
                            Effective To
                          </label>
                          <input
                            type="date"
                            className="form-control"
                            name="effectiveTo"
                            value={
                              form.effectiveTo
                            }
                            onChange={
                              handleChange
                            }
                          />
                          <small className="text-muted">
                            Leave blank for open-ended fee rule.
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
              <div className="modal-footer flex-wrap">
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
                      : editingFee
                        ? "Update Fee Rule"
                        : "Save Fee Rule"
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
      {viewFee && (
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
            className="modal-dialog modal-lg"
            style={{
              width:
                "calc(100% - 20px)",
              maxWidth:
                "850px",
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
                  Transport Fee Details
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setViewFee(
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
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          One Way
                        </small>
                        <h4 className="text-success">
                          ₹
                          {
                            money(
                              viewFee.oneWayAmount
                            )
                          }
                        </h4>
                      </div>
                    </div>
                  </div>
                  <div className="col-md-6">
                    <div className="card">
                      <div className="card-body">
                        <small className="text-muted">
                          Both Way
                        </small>
                        <h4 className="text-primary">
                          ₹
                          {
                            money(
                              viewFee.bothWayAmount
                            )
                          }
                        </h4>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="card">
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <strong>
                          Title
                        </strong>
                        <br />
                        {
                          viewFee.title
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Applicable To
                        </strong>
                        <br />
                        {
                          getApplicableLabel(
                            viewFee.applicableTo
                          )
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Pricing Method
                        </strong>
                        <br />
                        {
                          getModeLabel(
                            viewFee.pricingMode
                          )
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Pricing Condition
                        </strong>
                        <br />
                        {
                          getPricingCondition(
                            viewFee
                          )
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Billing
                        </strong>
                        <br />
                        {
                          getBillingLabel(
                            viewFee.billingCycle
                          )
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Status
                        </strong>
                        <br />
                        {viewFee.status ===
                        "active" ? (
                          <span className="badge bg-success">
                            Active
                          </span>
                        ) : (
                          <span className="badge bg-secondary">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Effective From
                        </strong>
                        <br />
                        {
                          formatDate(
                            viewFee.effectiveFrom
                          )
                        }
                      </div>
                      <div className="col-md-6 mb-3">
                        <strong>
                          Effective To
                        </strong>
                        <br />
                        {
                          viewFee.effectiveTo
                            ? formatDate(
                                viewFee.effectiveTo
                              )
                            : "Open Ended"
                        }
                      </div>
                      <div className="col-12">
                        <strong>
                          Remarks
                        </strong>
                        <br />
                        {
                          viewFee.remarks ||
                          "-"
                        }
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer flex-wrap">
                {canManageFees && canEdit && (
                  <button
                    type="button"
                    className="btn btn-warning"
                    onClick={() => {
                      const item =
                        viewFee;
                      setViewFee(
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
                    setViewFee(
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
      {/* ===================================================
          FEE CALCULATOR MODAL
      =================================================== */}
      {showPreview && (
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
                "850px",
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
                  Transport Fee Calculator
                </h5>
                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setShowPreview(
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
                <div className="row gutters">
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Person Type
                      </label>
                      <select
                        className="form-control"
                        disabled={
                          isStudentRole
                        }
                        value={
                          preview.applicableTo
                        }
                        onChange={
                          e =>
                            setPreview(
                              previous => ({
                                ...previous,
                                applicableTo:
                                  e.target.value
                              })
                            )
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
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Route
                      </label>
                      <select
                        className="form-control"
                        value={
                          preview.routeId
                        }
                        onChange={
                          e => {
                            const route =
                              routeMap[
                                e.target.value
                              ];
                            setPreview(
                              previous => ({
                                ...previous,
                                routeId:
                                  e.target.value,
                                distanceKm:
                                  route?.distanceKm ||
                                  previous.distanceKm
                              })
                            );
                          }
                        }
                      >
                        <option value="">
                          Select Route
                        </option>
                        {availableRoutes
                          .filter(
                            route =>
                              !filters.collegeId ||
                              !route.collegeId ||
                              route.collegeId ===
                                filters.collegeId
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
                  <div className="col-md-6">
                    <div className="form-group">
                      <label>
                        Pickup Area / Stop
                      </label>
                      <input
                        className="form-control"
                        placeholder="Example: Sarnath"
                        value={
                          preview.areaName
                        }
                        onChange={
                          e =>
                            setPreview(
                              previous => ({
                                ...previous,
                                areaName:
                                  e.target.value
                              })
                            )
                        }
                      />
                    </div>
                  </div>
                  <div className="col-md-3">
                    <div className="form-group">
                      <label>
                        Distance
                      </label>
                      <div className="input-group">
                        <input
                          type="number"
                          className="form-control"
                          value={
                            preview.distanceKm
                          }
                          onChange={
                            e =>
                              setPreview(
                                previous => ({
                                  ...previous,
                                  distanceKm:
                                    e.target.value
                                })
                              )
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
                        Direction
                      </label>
                      <select
                        className="form-control"
                        value={
                          preview.direction
                        }
                        onChange={
                          e =>
                            setPreview(
                              previous => ({
                                ...previous,
                                direction:
                                  e.target.value
                              })
                            )
                        }
                      >
                        <option value="both">
                          Both Way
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
                </div>
                <hr />
                {previewResult.found ? (
                  <div className="alert alert-success mb-0">
                    <div className="row align-items-center">
                      <div className="col-md-8">
                        <strong>
                          Matched Fee Rule
                        </strong>
                        <h6 className="mt-2">
                          {
                            previewResult.rule.title
                          }
                        </h6>
                        <div>
                          {
                            getModeLabel(
                              previewResult
                                .rule
                                .pricingMode
                            )
                          }
                          {" | "}
                          {
                            getPricingCondition(
                              previewResult.rule
                            )
                          }
                          {" | "}
                          {
                            getBillingLabel(
                              previewResult
                                .rule
                                .billingCycle
                            )
                          }
                        </div>
                      </div>
                      <div className="col-md-4 text-center">
                        <small>
                          Applicable Fee
                        </small>
                        <h2 className="mb-0">
                          ₹
                          {
                            money(
                              previewResult.amount
                            )
                          }
                        </h2>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="alert alert-warning mb-0">
                    No active transport fee rule matched the
                    selected Route / Area / Distance / User Type.
                  </div>
                )}
              </div>
              <div className="modal-footer flex-wrap">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setShowPreview(
                      false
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
        .transport-fees-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .transport-fees-page .modal-header,
        .transport-fees-page .modal-footer {
          flex: 0 0 auto;
        }
        .transport-fees-page .modal-footer {
          gap: 6px;
          padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
        }
        @media (max-width: 767px) {
          .transport-fees-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }
          .transport-fees-page .form-control,
          .transport-fees-page .btn {
            min-width: 0;
          }
          .transport-fees-page .btn {
            white-space: normal;
          }
          .transport-fees-page .card-body {
            overflow-wrap: anywhere;
          }
          .transport-fees-page .modal-dialog {
            width: calc(100% - 20px) !important;
            margin: 0 auto !important;
            height: calc(100dvh - 20px) !important;
          }
          .transport-fees-page .modal-content {
            max-height: calc(100dvh - 20px);
          }
        }
      `}</style>
    </div>
  );
};
export default TransportFees;
import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  doc,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import { auth, db } from "../firebase/firebase";

import { usePagePermissions } from "../hooks/usePagePermissions";


/* ============================================================
   HELPERS
============================================================ */

const normalizeRole = (value) => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");
};

const modalOverlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 1055,
  backgroundColor: "rgba(0,0,0,0.55)",
  padding: "12px",
  overflow: "hidden",
};

const modalDialogStyle = {
  width: "100%",
  maxWidth: "900px",
  height: "calc(100vh - 24px)",
  maxHeight: "calc(100dvh - 24px)",
  margin: "0 auto",
  display: "flex",
};

const modalContentStyle = {
  width: "100%",
  height: "100%",
  maxHeight: "100%",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const modalHeaderStyle = {
  flex: "0 0 auto",
};

const modalBodyStyle = {
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
  overflowX: "hidden",
  WebkitOverflowScrolling: "touch",
};

const modalFooterStyle = {
  flex: "0 0 auto",
  position: "sticky",
  bottom: 0,
  zIndex: 3,
  background: "#fff",
  paddingBottom: "max(12px, env(safe-area-inset-bottom))",
};

const closeButtonStyle = {
  border: "none",
  background: "transparent",
  color: "inherit",
  fontSize: "28px",
  fontWeight: "700",
  lineHeight: "1",
  padding: "0 4px",
  cursor: "pointer",
};


/* ============================================================
   COMPONENT
============================================================ */

export const StudentNotes = () => {
  /* ============================================================
     PAGE PERMISSIONS

     Permission context always follows the role currently
     selected from the ERP top navbar.
  ============================================================ */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canDownload,
  } = usePagePermissions();

  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";

  const isStudent =
    normalizeRole(activeRole) === "student";


  /* ============================================================
     BASIC STATE
  ============================================================ */

  const [loading, setLoading] = useState(false);

  const [currentUserData, setCurrentUserData] =
    useState(null);

  const [currentUserLoading, setCurrentUserLoading] =
    useState(true);

  const [scopeError, setScopeError] =
    useState("");


  /* ============================================================
     MASTER DATA
  ============================================================ */

  const [colleges, setColleges] =
    useState([]);

  const [departments, setDepartments] =
    useState([]);

  const [branches, setBranches] =
    useState([]);

  const [sessions, setSessions] =
    useState([]);


  /* ============================================================
     NOTES DATA
  ============================================================ */

  const [allMappings, setAllMappings] =
    useState([]);

  const [allNotes, setAllNotes] =
    useState([]);

  const [selectedSubject, setSelectedSubject] =
    useState(null);


  /* ============================================================
     FILTERS
  ============================================================ */

  const [filters, setFilters] =
    useState({
      collegeId: "",
      departmentId: "",
      branchId: "",
      schemeType: "",
      schemeValue: "",
      search: "",
    });


  /* ============================================================
     CURRENT USER COLLEGE
  ============================================================ */

  const currentUserCollegeId =
    currentUserData?.collegeId ||
    currentUserData?.college ||
    "";


  /* ============================================================
     LOAD LOGGED-IN ERP USER
  ============================================================ */

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setCurrentUserLoading(true);
        setScopeError("");

        if (!firebaseUser) {
          setCurrentUserData(null);
          setCurrentUserLoading(false);
          return;
        }

        try {
          let userData = null;

          /*
           * First:
           * users/{uid}
           */
          const directSnapshot = await getDoc(
            doc(
              db,
              "users",
              firebaseUser.uid
            )
          );

          if (directSnapshot.exists()) {
            userData = {
              id: directSnapshot.id,
              ...directSnapshot.data(),
            };
          }

          /*
           * Fallback:
           * search by email
           */
          if (
            !userData &&
            firebaseUser.email
          ) {
            const userQuery = query(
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
              await getDocs(userQuery);

            if (!userSnapshot.empty) {
              userData = {
                id: userSnapshot.docs[0].id,
                ...userSnapshot.docs[0].data(),
              };
            }
          }

          setCurrentUserData(userData);
        } catch (error) {
          console.error(
            "StudentNotes current ERP user:",
            error
          );

          setCurrentUserData(null);

          setScopeError(
            "Unable to determine the logged-in user's ERP profile."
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


  /* ============================================================
     LOAD PAGE WHEN ACTIVE ROLE / SCOPE CHANGES
  ============================================================ */

  useEffect(() => {
    if (
      permissionLoading ||
      currentUserLoading
    ) {
      return;
    }

    if (!canView) {
      setColleges([]);
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setAllMappings([]);
      setAllNotes([]);
      return;
    }

    if (
      !isSuperAdmin &&
      !currentUserCollegeId
    ) {
      setScopeError(
        "No college is assigned to your ERP user account."
      );

      setColleges([]);
      setDepartments([]);
      setBranches([]);
      setSessions([]);
      setAllMappings([]);
      setAllNotes([]);

      return;
    }

    initPage();
  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    isStudent,
    currentUserCollegeId,
  ]);


  /* ============================================================
     INITIALIZE PAGE
  ============================================================ */

  const initPage = async () => {
    try {
      setLoading(true);
      setScopeError("");
      setSelectedSubject(null);

      const masterData =
        await fetchMasterData();

      await Promise.all([
        fetchMappings(),
        fetchNotes(),
      ]);

      /*
       * Student:
       * lock everything to the student's own academic profile.
       */
      if (isStudent) {
        setFilters({
          collegeId:
            currentUserCollegeId,

          departmentId:
            currentUserData?.departmentId ||
            "",

          branchId:
            currentUserData?.branchId ||
            "",

          schemeType:
            currentUserData?.schemeType ||
            currentUserData?.academicMode ||
            "",

          schemeValue:
            String(
              currentUserData?.schemeValue ||
              currentUserData?.semesterOrYear ||
              currentUserData?.semester ||
              currentUserData?.year ||
              ""
            ),

          search: "",
        });

        return;
      }

      /*
       * Non-SuperAdmin staff:
       * college is locked, rest can be filtered.
       */
      if (!isSuperAdmin) {
        setFilters({
          collegeId:
            currentUserCollegeId,

          departmentId: "",
          branchId: "",
          schemeType: "",
          schemeValue: "",
          search: "",
        });

        return;
      }

      /*
       * SuperAdmin:
       * may select any college.
       */
      setFilters({
        collegeId: "",
        departmentId: "",
        branchId: "",
        schemeType: "",
        schemeValue: "",
        search: "",
      });

      /*
       * Silence unused warning if someone later
       * extends init with returned master data.
       */
      void masterData;
    } catch (error) {
      console.error(
        "StudentNotes Error:",
        error
      );

      setScopeError(
        error.message ||
        "Unable to load lecture notes."
      );
    } finally {
      setLoading(false);
    }
  };


  /* ============================================================
     LOAD ONE COLLEGE WITHOUT EXPOSING ALL COLLEGES
  ============================================================ */

  const fetchOwnCollege = async (
    collegeId
  ) => {
    if (!collegeId) {
      return [];
    }

    /*
     * First assume collegeId is the college document ID.
     */
    const directSnapshot = await getDoc(
      doc(
        db,
        "colleges",
        collegeId
      )
    );

    if (directSnapshot.exists()) {
      return [
        {
          id: directSnapshot.id,
          ...directSnapshot.data(),
        },
      ];
    }

    /*
     * Fallback for installations where the user profile
     * stores the college code rather than the document ID.
     */
    const codeQuery = query(
      collection(
        db,
        "colleges"
      ),
      where(
        "code",
        "==",
        collegeId
      )
    );

    const codeSnapshot =
      await getDocs(codeQuery);

    return codeSnapshot.docs.map(
      (document) => ({
        id: document.id,
        ...document.data(),
      })
    );
  };


  /* ============================================================
     FETCH MASTER DATA

     superAdmin:
       all colleges / departments / branches / sessions

     all other roles:
       only their assigned college hierarchy
  ============================================================ */

  const fetchMasterData = async () => {
    try {
      /*
       * ================= SUPER ADMIN =================
       */
      if (isSuperAdmin) {
        const [
          collegeSnap,
          depSnap,
          branchSnap,
          sessionSnap,
        ] = await Promise.all([
          getDocs(
            collection(
              db,
              "colleges"
            )
          ),

          getDocs(
            collection(
              db,
              "departments"
            )
          ),

          getDocs(
            collection(
              db,
              "branches"
            )
          ),

          getDocs(
            collection(
              db,
              "sessions"
            )
          ),
        ]);

        const collegeList =
          collegeSnap.docs.map(
            (document) => ({
              id: document.id,
              ...document.data(),
            })
          );

        const departmentList =
          depSnap.docs.map(
            (document) => ({
              id: document.id,
              ...document.data(),
            })
          );

        const branchList =
          branchSnap.docs.map(
            (document) => ({
              id: document.id,
              ...document.data(),
            })
          );

        const sessionList =
          sessionSnap.docs.map(
            (document) => ({
              id: document.id,
              ...document.data(),
            })
          );

        setColleges(collegeList);
        setDepartments(departmentList);
        setBranches(branchList);
        setSessions(sessionList);

        return {
          colleges: collegeList,
          departments: departmentList,
          branches: branchList,
          sessions: sessionList,
        };
      }


      /*
       * ================= COLLEGE SCOPED USER =================
       */

      const ownColleges =
        await fetchOwnCollege(
          currentUserCollegeId
        );

      const departmentQuery = query(
        collection(
          db,
          "departments"
        ),
        where(
          "collegeId",
          "==",
          currentUserCollegeId
        )
      );

      const departmentSnap =
        await getDocs(
          departmentQuery
        );

      const departmentList =
        departmentSnap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data(),
          })
        );

      /*
       * Branches are loaded by department to keep the data
       * restricted even if some older branch records do not
       * contain a collegeId field.
       */
      const branchGroups =
        await Promise.all(
          departmentList.map(
            async (department) => {
              const branchQuery = query(
                collection(
                  db,
                  "branches"
                ),
                where(
                  "departmentId",
                  "==",
                  department.id
                )
              );

              const branchSnap =
                await getDocs(
                  branchQuery
                );

              return branchSnap.docs.map(
                (document) => ({
                  id: document.id,
                  ...document.data(),
                })
              );
            }
          )
        );

      const branchList =
        branchGroups.flat();

      /*
       * Sessions are loaded only for the branches
       * available inside the current college.
       */
      const sessionGroups =
        await Promise.all(
          branchList.map(
            async (branch) => {
              const sessionQuery = query(
                collection(
                  db,
                  "sessions"
                ),
                where(
                  "branchId",
                  "==",
                  branch.id
                )
              );

              const sessionSnap =
                await getDocs(
                  sessionQuery
                );

              return sessionSnap.docs.map(
                (document) => ({
                  id: document.id,
                  ...document.data(),
                })
              );
            }
          )
        );

      const sessionList =
        sessionGroups.flat();

      setColleges(ownColleges);
      setDepartments(departmentList);
      setBranches(branchList);
      setSessions(sessionList);

      return {
        colleges: ownColleges,
        departments: departmentList,
        branches: branchList,
        sessions: sessionList,
      };
    } catch (error) {
      console.error(
        "Master data error:",
        error
      );

      setColleges([]);
      setDepartments([]);
      setBranches([]);
      setSessions([]);

      throw error;
    }
  };


  /* ============================================================
     FETCH SUBJECT MAPPINGS

     superAdmin:
       all mappings

     student:
       own college + own department + own branch

     other roles:
       own college only
  ============================================================ */

  const fetchMappings = async () => {
    try {
      let snap;

      if (isSuperAdmin) {
        snap = await getDocs(
          collection(
            db,
            "faculty_subject_mapping"
          )
        );
      } else {
        const mappingQuery = query(
          collection(
            db,
            "faculty_subject_mapping"
          ),
          where(
            "collegeId",
            "==",
            currentUserCollegeId
          )
        );

        snap =
          await getDocs(
            mappingQuery
          );
      }

      let data =
        snap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data(),
          })
        );

      /*
       * Student sees only mappings matching the
       * student's own department / branch.
       */
      if (isStudent) {
        data = data.filter(
          (mapping) => {
            const departmentMatch =
              !currentUserData?.departmentId ||
              mapping.departmentId ===
                currentUserData.departmentId;

            const branchMatch =
              !currentUserData?.branchId ||
              mapping.branchId ===
                currentUserData.branchId;

            return (
              departmentMatch &&
              branchMatch
            );
          }
        );
      }

      setAllMappings(data);

      return data;
    } catch (error) {
      console.error(
        "Mapping Error:",
        error
      );

      setAllMappings([]);

      return [];
    }
  };


  /* ============================================================
     FETCH NOTES
  ============================================================ */

  const fetchNotes = async () => {
    try {
      const snap = await getDocs(
        query(
          collection(
            db,
            "lecture_notes"
          ),
          orderBy(
            "createdAt",
            "desc"
          )
        )
      );

      const data =
        snap.docs.map(
          (document) => ({
            id: document.id,
            ...document.data(),
          })
        );

      setAllNotes(data);

      return data;
    } catch (error) {
      /*
       * Fallback if createdAt index/order is not available.
       */
      try {
        const snap = await getDocs(
          collection(
            db,
            "lecture_notes"
          )
        );

        const data =
          snap.docs.map(
            (document) => ({
              id: document.id,
              ...document.data(),
            })
          );

        setAllNotes(data);

        return data;
      } catch (fallbackError) {
        console.error(
          "Lecture notes error:",
          fallbackError
        );

        setAllNotes([]);

        return [];
      }
    }
  };


  /* ============================================================
     CURRENT COLLEGE NAME
  ============================================================ */

  const currentCollegeName =
    useMemo(() => {
      if (isSuperAdmin) {
        return "All Colleges";
      }

      return (
        colleges.find(
          (college) =>
            college.id ===
            currentUserCollegeId
        )?.collegeName ||

        colleges.find(
          (college) =>
            college.id ===
            currentUserCollegeId
        )?.name ||

        currentUserData?.collegeName ||

        "-"
      );
    }, [
      colleges,
      currentUserCollegeId,
      currentUserData,
      isSuperAdmin,
    ]);


  /* ============================================================
     FILTERED MASTER DATA
  ============================================================ */

  const filteredDepartments =
    useMemo(() => {
      return departments.filter(
        (department) =>
          filters.collegeId
            ? department.collegeId ===
              filters.collegeId
            : true
      );
    }, [
      departments,
      filters.collegeId,
    ]);


  const filteredBranches =
    useMemo(() => {
      return branches.filter(
        (branch) => {
          const departmentMatch =
            filters.departmentId
              ? branch.departmentId ===
                filters.departmentId
              : true;

          const collegeMatch =
            isSuperAdmin
              ? true
              : (
                  !branch.collegeId ||
                  branch.collegeId ===
                    currentUserCollegeId
                );

          return (
            departmentMatch &&
            collegeMatch
          );
        }
      );
    }, [
      branches,
      filters.departmentId,
      isSuperAdmin,
      currentUserCollegeId,
    ]);


  /* ============================================================
     AVAILABLE SCHEME TYPES
  ============================================================ */

  const availableSchemeTypes =
    useMemo(() => {
      const types =
        new Set();

      sessions.forEach(
        (session) => {
          const branchMatch =
            filters.branchId
              ? session.branchId ===
                filters.branchId
              : true;

          if (
            branchMatch &&
            session.schemeType
          ) {
            types.add(
              session.schemeType
            );
          }
        }
      );

      allMappings.forEach(
        (mapping) => {
          const branchMatch =
            filters.branchId
              ? mapping.branchId ===
                filters.branchId
              : true;

          if (
            branchMatch &&
            mapping.schemeType
          ) {
            types.add(
              mapping.schemeType
            );
          }
        }
      );

      return Array.from(types);
    }, [
      sessions,
      allMappings,
      filters.branchId,
    ]);


  /* ============================================================
     AVAILABLE SCHEME VALUES
  ============================================================ */

  const availableSchemeValues =
    useMemo(() => {
      const values =
        new Set();

      sessions.forEach(
        (session) => {
          const branchMatch =
            filters.branchId
              ? session.branchId ===
                filters.branchId
              : true;

          const typeMatch =
            filters.schemeType
              ? session.schemeType ===
                filters.schemeType
              : true;

          if (
            branchMatch &&
            typeMatch
          ) {
            if (
              Array.isArray(
                session.schemeValue
              )
            ) {
              session.schemeValue.forEach(
                (value) =>
                  values.add(
                    String(value)
                  )
              );
            }

            if (
              Array.isArray(
                session.schemeValues
              )
            ) {
              session.schemeValues.forEach(
                (value) =>
                  values.add(
                    String(value)
                  )
              );
            }

            if (
              session.schemeValue &&
              !Array.isArray(
                session.schemeValue
              )
            ) {
              values.add(
                String(
                  session.schemeValue
                )
              );
            }
          }
        }
      );

      allMappings.forEach(
        (mapping) => {
          const branchMatch =
            filters.branchId
              ? mapping.branchId ===
                filters.branchId
              : true;

          const typeMatch =
            filters.schemeType
              ? mapping.schemeType ===
                filters.schemeType
              : true;

          if (
            branchMatch &&
            typeMatch &&
            mapping.schemeValue
          ) {
            values.add(
              String(
                mapping.schemeValue
              )
            );
          }
        }
      );

      return Array.from(values)
        .sort((a, b) => {
          const aNumber =
            Number(a);

          const bNumber =
            Number(b);

          if (
            Number.isNaN(aNumber) ||
            Number.isNaN(bNumber)
          ) {
            return String(a).localeCompare(
              String(b)
            );
          }

          return aNumber - bNumber;
        });
    }, [
      sessions,
      allMappings,
      filters.branchId,
      filters.schemeType,
    ]);


  /* ============================================================
     SUBJECT LIST
  ============================================================ */

  const subjectList =
    useMemo(() => {
      if (!filters.collegeId) {
        return [];
      }

      const map =
        new Map();

      allMappings.forEach(
        (item) => {
          /*
           * Hard college scope:
           * non-superAdmin can never render another college.
           */
          if (
            !isSuperAdmin &&
            item.collegeId !==
              currentUserCollegeId
          ) {
            return;
          }

          const collegeMatch =
            filters.collegeId
              ? item.collegeId ===
                filters.collegeId
              : true;

          const departmentMatch =
            filters.departmentId
              ? item.departmentId ===
                filters.departmentId
              : true;

          const branchMatch =
            filters.branchId
              ? item.branchId ===
                filters.branchId
              : true;

          const schemeTypeMatch =
            filters.schemeType
              ? item.schemeType ===
                filters.schemeType
              : true;

          const schemeValueMatch =
            filters.schemeValue
              ? String(
                  item.schemeValue
                ) ===
                String(
                  filters.schemeValue
                )
              : true;

          /*
           * Student profile remains locked even if somebody
           * tries to alter the component state manually.
           */
          const studentDepartmentMatch =
            !isStudent ||
            !currentUserData?.departmentId ||
            item.departmentId ===
              currentUserData.departmentId;

          const studentBranchMatch =
            !isStudent ||
            !currentUserData?.branchId ||
            item.branchId ===
              currentUserData.branchId;

          if (
            !collegeMatch ||
            !departmentMatch ||
            !branchMatch ||
            !schemeTypeMatch ||
            !schemeValueMatch ||
            !studentDepartmentMatch ||
            !studentBranchMatch
          ) {
            return;
          }

          item.subjects?.forEach(
            (subject) => {
              if (
                !subject.subjectId
              ) {
                return;
              }

              if (
                !map.has(
                  subject.subjectId
                )
              ) {
                map.set(
                  subject.subjectId,
                  {
                    subjectId:
                      subject.subjectId,

                    subjectName:
                      subject.subjectName,

                    subjectCode:
                      subject.subjectCode,

                    collegeId:
                      item.collegeId,

                    collegeName:
                      item.collegeName,

                    departmentId:
                      item.departmentId,

                    departmentName:
                      item.departmentName,

                    branchId:
                      item.branchId,

                    branchName:
                      item.branchName,

                    schemeType:
                      item.schemeType,

                    schemeValue:
                      item.schemeValue,

                    facultyNames:
                      new Set(),

                    notes: [],
                  }
                );
              }

              if (
                item.facultyName
              ) {
                map
                  .get(
                    subject.subjectId
                  )
                  .facultyNames
                  .add(
                    item.facultyName
                  );
              }
            }
          );
        }
      );

      return Array.from(
        map.values()
      )
        .map((subject) => ({
          ...subject,

          facultyNames:
            Array.from(
              subject.facultyNames
            ),

          notes:
            allNotes.filter(
              (note) =>
                note.subjectId ===
                subject.subjectId
            ),
        }))
        .filter((subject) => {
          const search =
            filters.search
              .toLowerCase()
              .trim();

          if (!search) {
            return true;
          }

          return (
            subject.subjectName
              ?.toLowerCase()
              .includes(search) ||

            subject.subjectCode
              ?.toLowerCase()
              .includes(search) ||

            subject.branchName
              ?.toLowerCase()
              .includes(search) ||

            subject.departmentName
              ?.toLowerCase()
              .includes(search) ||

            subject.facultyNames
              ?.join(" ")
              .toLowerCase()
              .includes(search)
          );
        })
        .sort((a, b) =>
          String(
            a.subjectName || ""
          ).localeCompare(
            String(
              b.subjectName || ""
            )
          )
        );
    }, [
      allMappings,
      allNotes,
      filters,
      isSuperAdmin,
      isStudent,
      currentUserCollegeId,
      currentUserData,
    ]);


  /* ============================================================
     SUMMARY
  ============================================================ */

  const totalSubjects =
    subjectList.length;

  const subjectsWithNotes =
    subjectList.filter(
      (subject) =>
        subject.notes.length > 0
    ).length;

  const totalNotes =
    subjectList.reduce(
      (
        total,
        subject
      ) =>
        total +
        subject.notes.length,
      0
    );


  /* ============================================================
     FORMAT DATE
  ============================================================ */

  const formatDate = (date) => {
    if (!date) {
      return "N/A";
    }

    try {
      if (date.toDate) {
        return date
          .toDate()
          .toLocaleDateString(
            "en-IN",
            {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }
          );
      }

      return new Date(
        date
      ).toLocaleDateString(
        "en-IN",
        {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }
      );
    } catch {
      return "N/A";
    }
  };


  /* ============================================================
     COLLEGE CHANGE

     Only SuperAdmin can change college.
  ============================================================ */

  const handleCollegeChange =
    (value) => {
      if (!isSuperAdmin) {
        return;
      }

      setFilters(
        (previous) => ({
          ...previous,

          collegeId:
            value,

          departmentId:
            "",

          branchId:
            "",

          schemeType:
            "",

          schemeValue:
            "",
        })
      );

      setSelectedSubject(null);
    };


  /* ============================================================
     RESET FILTERS
  ============================================================ */

  const resetFilters = () => {
    /*
     * Student:
     * restore complete academic profile.
     */
    if (isStudent) {
      setFilters({
        collegeId:
          currentUserCollegeId,

        departmentId:
          currentUserData?.departmentId ||
          "",

        branchId:
          currentUserData?.branchId ||
          "",

        schemeType:
          currentUserData?.schemeType ||
          currentUserData?.academicMode ||
          "",

        schemeValue:
          String(
            currentUserData?.schemeValue ||
            currentUserData?.semesterOrYear ||
            currentUserData?.semester ||
            currentUserData?.year ||
            ""
          ),

        search: "",
      });

      setSelectedSubject(null);

      return;
    }

    /*
     * College scoped staff:
     * college must never be cleared.
     */
    if (!isSuperAdmin) {
      setFilters({
        collegeId:
          currentUserCollegeId,

        departmentId: "",
        branchId: "",
        schemeType: "",
        schemeValue: "",
        search: "",
      });

      setSelectedSubject(null);

      return;
    }

    /*
     * Super Admin.
     */
    setFilters({
      collegeId: "",
      departmentId: "",
      branchId: "",
      schemeType: "",
      schemeValue: "",
      search: "",
    });

    setSelectedSubject(null);
  };


  /* ============================================================
     LOADING
  ============================================================ */

  if (
    permissionLoading ||
    currentUserLoading
  ) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Student
            </li>

            <li className="breadcrumb-item active">
              Lecture Notes
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-body text-center p-4">
                  <div
                    className="spinner-border text-primary"
                    role="status"
                  />

                  <div className="mt-2 text-muted">
                    Loading permissions and college scope...
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }


  /* ============================================================
     VIEW DENIED
  ============================================================ */

  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">
              Student
            </li>

            <li className="breadcrumb-item active">
              Lecture Notes
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="row gutters">
            <div className="col-12">
              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <u>
                      Access Restricted
                    </u>
                  </div>
                </div>

                <div className="card-body">
                  <div className="alert alert-danger">
                    You do not have View permission for this page.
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
        </div>
      </div>
    );
  }


  /* ============================================================
     UI
  ============================================================ */

  return (
    <div className="container-fluid">
      {/* ========================================================
          PAGE HEADER
      ======================================================== */}

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">
            Student
          </li>

          <li className="breadcrumb-item active">
            Lecture Notes
          </li>
        </ol>
      </div>


      <div className="content-wrapper">
        {/* ======================================================
            COLLEGE SCOPE
        ====================================================== */}

        {!isSuperAdmin &&
          currentUserCollegeId && (
            <div className="row gutters">
              <div className="col-12">
                <div className="alert alert-info">
                  Showing lecture notes only for{" "}
                  <strong>
                    {currentCollegeName}
                  </strong>
                  .

                  {isStudent && (
                    <>
                      {" "}
                      Your academic filters are locked to your student profile.
                    </>
                  )}
                </div>
              </div>
            </div>
          )}


        {scopeError && (
          <div className="row gutters">
            <div className="col-12">
              <div className="alert alert-danger">
                {scopeError}
              </div>
            </div>
          </div>
        )}


        {/* ======================================================
            SUMMARY CARDS
        ====================================================== */}

        <div className="row gutters">
          <div className="col-xl-4 col-lg-4 col-md-4 col-sm-12">
            <div className="card mb-3">
              <div className="card-body">
                <h3 className="mb-1">
                  {totalSubjects}
                </h3>

                <p className="text-muted mb-0">
                  Total Subjects
                </p>
              </div>
            </div>
          </div>


          <div className="col-xl-4 col-lg-4 col-md-4 col-sm-12">
            <div className="card mb-3">
              <div className="card-body">
                <h3 className="mb-1">
                  {subjectsWithNotes}
                </h3>

                <p className="text-muted mb-0">
                  Subjects With Notes
                </p>
              </div>
            </div>
          </div>


          <div className="col-xl-4 col-lg-4 col-md-4 col-sm-12">
            <div className="card mb-3">
              <div className="card-body">
                <h3 className="mb-1">
                  {totalNotes}
                </h3>

                <p className="text-muted mb-0">
                  Total Notes Uploaded
                </p>
              </div>
            </div>
          </div>
        </div>


        {/* ======================================================
            FILTER NOTES
        ====================================================== */}

        <div className="card mb-3">
          <div className="card-header">
            <div className="d-flex flex-wrap align-items-center">
              <strong>
                Filter Notes
              </strong>

              {isStudent && (
                <span className="badge badge-info ml-2 mt-1 mt-sm-0">
                  Student view is locked to your academic profile
                </span>
              )}

              {!isStudent &&
                !isSuperAdmin && (
                  <span className="badge badge-info ml-2 mt-1 mt-sm-0">
                    College fixed to {currentCollegeName}
                  </span>
                )}
            </div>
          </div>


          <div className="card-body">
            <div className="row gutters">
              {/* =================================================
                  COLLEGE

                  SuperAdmin:
                  dropdown

                  Everyone else:
                  read-only own college
              ================================================= */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">
                <label>
                  College
                </label>

                {isSuperAdmin ? (
                  <select
                    className="form-control"
                    value={
                      filters.collegeId
                    }
                    onChange={(
                      event
                    ) =>
                      handleCollegeChange(
                        event.target.value
                      )
                    }
                  >
                    <option value="">
                      Select College
                    </option>

                    {colleges.map(
                      (college) => (
                        <option
                          key={
                            college.id
                          }
                          value={
                            college.id
                          }
                        >
                          {
                            college.collegeName ||
                            college.name
                          }
                        </option>
                      )
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    className="form-control"
                    value={
                      currentCollegeName
                    }
                    readOnly
                  />
                )}
              </div>


              {/* DEPARTMENT */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">
                <label>
                  Department
                </label>

                {isStudent ? (
                  <input
                    type="text"
                    className="form-control"
                    value={
                      filteredDepartments.find(
                        (department) =>
                          department.id ===
                          filters.departmentId
                      )?.departmentName ||

                      filteredDepartments.find(
                        (department) =>
                          department.id ===
                          filters.departmentId
                      )?.name ||

                      currentUserData?.departmentName ||

                      "-"
                    }
                    readOnly
                  />
                ) : (
                  <select
                    className="form-control"
                    disabled={
                      !filters.collegeId
                    }
                    value={
                      filters.departmentId
                    }
                    onChange={(
                      event
                    ) =>
                      setFilters(
                        (previous) => ({
                          ...previous,

                          departmentId:
                            event.target.value,

                          branchId:
                            "",

                          schemeType:
                            "",

                          schemeValue:
                            "",
                        })
                      )
                    }
                  >
                    <option value="">
                      All Departments
                    </option>

                    {filteredDepartments.map(
                      (department) => (
                        <option
                          key={
                            department.id
                          }
                          value={
                            department.id
                          }
                        >
                          {
                            department.departmentName ||
                            department.name
                          }
                        </option>
                      )
                    )}
                  </select>
                )}
              </div>


              {/* BRANCH */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">
                <label>
                  Branch
                </label>

                {isStudent ? (
                  <input
                    type="text"
                    className="form-control"
                    value={
                      filteredBranches.find(
                        (branch) =>
                          branch.id ===
                          filters.branchId
                      )?.branchName ||

                      filteredBranches.find(
                        (branch) =>
                          branch.id ===
                          filters.branchId
                      )?.name ||

                      currentUserData?.branchName ||

                      "-"
                    }
                    readOnly
                  />
                ) : (
                  <select
                    className="form-control"
                    disabled={
                      !filters.departmentId
                    }
                    value={
                      filters.branchId
                    }
                    onChange={(
                      event
                    ) =>
                      setFilters(
                        (previous) => ({
                          ...previous,

                          branchId:
                            event.target.value,

                          schemeType:
                            "",

                          schemeValue:
                            "",
                        })
                      )
                    }
                  >
                    <option value="">
                      All Branches
                    </option>

                    {filteredBranches.map(
                      (branch) => (
                        <option
                          key={
                            branch.id
                          }
                          value={
                            branch.id
                          }
                        >
                          {
                            branch.branchName ||
                            branch.name
                          }
                        </option>
                      )
                    )}
                  </select>
                )}
              </div>


              {/* SCHEME TYPE */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">
                <label>
                  Scheme Type
                </label>

                {isStudent ? (
                  <input
                    type="text"
                    className="form-control"
                    value={
                      filters.schemeType ||
                      "-"
                    }
                    readOnly
                  />
                ) : (
                  <select
                    className="form-control"
                    disabled={
                      !filters.branchId
                    }
                    value={
                      filters.schemeType
                    }
                    onChange={(
                      event
                    ) =>
                      setFilters(
                        (previous) => ({
                          ...previous,

                          schemeType:
                            event.target.value,

                          schemeValue:
                            "",
                        })
                      )
                    }
                  >
                    <option value="">
                      Select Scheme Type
                    </option>

                    {availableSchemeTypes.map(
                      (type) => (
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
                )}
              </div>


              {/* SCHEME VALUE */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3">
                <label>
                  Scheme Value
                </label>

                {isStudent ? (
                  <input
                    type="text"
                    className="form-control"
                    value={
                      filters.schemeValue
                        ? `${
                            filters.schemeType ||
                            ""
                          } ${
                            filters.schemeValue
                          }`.trim()
                        : "-"
                    }
                    readOnly
                  />
                ) : (
                  <select
                    className="form-control"
                    disabled={
                      !filters.schemeType
                    }
                    value={
                      filters.schemeValue
                    }
                    onChange={(
                      event
                    ) =>
                      setFilters(
                        (previous) => ({
                          ...previous,

                          schemeValue:
                            event.target.value,
                        })
                      )
                    }
                  >
                    <option value="">
                      Select Scheme Value
                    </option>

                    {availableSchemeValues.map(
                      (value) => (
                        <option
                          key={
                            value
                          }
                          value={
                            value
                          }
                        >
                          {
                            filters.schemeType
                          }{" "}
                          {value}
                        </option>
                      )
                    )}
                  </select>
                )}
              </div>


              {/* SEARCH */}

              <div className="col-xl-6 col-lg-6 col-md-6 col-sm-12 mb-3">
                <label>
                  Search
                </label>

                <input
                  className="form-control"
                  value={
                    filters.search
                  }
                  placeholder="Search subject, code, branch, department or faculty"
                  onChange={(
                    event
                  ) =>
                    setFilters(
                      (previous) => ({
                        ...previous,

                        search:
                          event.target.value,
                      })
                    )
                  }
                />
              </div>


              {/* RESET */}

              <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12 mb-3 d-flex align-items-end">
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={
                    resetFilters
                  }
                >
                  Reset Filter
                </button>
              </div>
            </div>
          </div>
        </div>


        {/* ======================================================
            DATA
        ====================================================== */}

        {loading ? (
          <div className="card">
            <div className="card-body text-center p-4">
              <div
                className="spinner-border text-primary"
                role="status"
              />

              <div className="mt-2">
                <strong>
                  Loading notes...
                </strong>
              </div>
            </div>
          </div>
        ) : isSuperAdmin &&
          !filters.collegeId ? (
          <div className="card">
            <div className="card-body text-center">
              <h5>
                Select College First
              </h5>

              <p className="text-muted mb-0">
                Please select a college to load subjects and uploaded notes.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* =================================================
                SUBJECT CARDS
            ================================================= */}

            <div className="row gutters">
              {subjectList.length ===
              0 ? (
                <div className="col-12">
                  <div className="card">
                    <div className="card-body text-center">
                      <h5>
                        No Notes Found
                      </h5>

                      <p className="text-muted mb-0">
                        Notes will appear here after faculty uploads lecture notes.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                subjectList.map(
                  (subject) => (
                    <div
                      className="col-xl-4 col-lg-4 col-md-6 col-sm-12 mb-3"
                      key={
                        subject.subjectId
                      }
                    >
                      <div className="card h-100">
                        <div className="card-body">
                          <span className="badge badge-primary mb-2">
                            {
                              subject.subjectCode ||
                              "N/A"
                            }
                          </span>

                          <h5>
                            {
                              subject.subjectName
                            }
                          </h5>

                          <p className="mb-1">
                            <strong>
                              College:
                            </strong>{" "}
                            {
                              subject.collegeName ||
                              currentCollegeName ||
                              "N/A"
                            }
                          </p>

                          <p className="mb-1">
                            <strong>
                              Department:
                            </strong>{" "}
                            {
                              subject.departmentName ||
                              "N/A"
                            }
                          </p>

                          <p className="mb-1">
                            <strong>
                              Branch:
                            </strong>{" "}
                            {
                              subject.branchName ||
                              "N/A"
                            }
                          </p>

                          <p className="mb-1">
                            <strong>
                              Scheme:
                            </strong>{" "}
                            {
                              subject.schemeType ||
                              "-"
                            }{" "}
                            -{" "}
                            {
                              subject.schemeValue ||
                              "-"
                            }
                          </p>

                          <p className="mb-2">
                            <strong>
                              Faculty:
                            </strong>{" "}
                            {subject
                              .facultyNames
                              ?.length
                              ? subject.facultyNames.join(
                                  ", "
                                )
                              : "Not Assigned"}
                          </p>

                          {subject.notes.length >
                          0 ? (
                            <span className="badge badge-success">
                              {
                                subject.notes.length
                              }{" "}
                              Notes Available
                            </span>
                          ) : (
                            <span className="badge badge-danger">
                              No Notes Uploaded
                            </span>
                          )}

                          <div className="mt-3">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                setSelectedSubject(
                                  subject
                                )
                              }
                            >
                              View Notes
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                )
              )}
            </div>


            {/* =================================================
                COMPLETE REPORT TABLE
            ================================================= */}

            <div className="card mt-3">
              <div className="card-header">
                <div className="d-flex justify-content-between align-items-center flex-wrap">
                  <strong>
                    Complete Notes Report
                  </strong>

                  <span className="badge badge-info mt-1 mt-sm-0">
                    {
                      subjectList.length
                    }{" "}
                    Subjects
                  </span>
                </div>
              </div>

              <div className="card-body p-0">
                <div
                  className="table-responsive"
                  style={{
                    overflowX:
                      "auto",
                  }}
                >
                  <table
                    className="table table-bordered table-hover mb-0"
                    style={{
                      minWidth:
                        "1050px",
                    }}
                  >
                    <thead>
                      <tr>
                        <th>
                          #
                        </th>

                        <th>
                          Subject
                        </th>

                        <th>
                          Code
                        </th>

                        <th>
                          College
                        </th>

                        <th>
                          Department
                        </th>

                        <th>
                          Branch
                        </th>

                        <th>
                          Scheme
                        </th>

                        <th>
                          Faculty
                        </th>

                        <th>
                          Notes
                        </th>

                        <th>
                          Action
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {subjectList.map(
                        (
                          subject,
                          index
                        ) => (
                          <tr
                            key={
                              subject.subjectId
                            }
                          >
                            <td>
                              {index + 1}
                            </td>

                            <td>
                              <strong>
                                {
                                  subject.subjectName
                                }
                              </strong>
                            </td>

                            <td>
                              {
                                subject.subjectCode ||
                                "N/A"
                              }
                            </td>

                            <td>
                              {
                                subject.collegeName ||
                                currentCollegeName ||
                                "N/A"
                              }
                            </td>

                            <td>
                              {
                                subject.departmentName ||
                                "N/A"
                              }
                            </td>

                            <td>
                              {
                                subject.branchName ||
                                "N/A"
                              }
                            </td>

                            <td>
                              {
                                subject.schemeType ||
                                "-"
                              }{" "}
                              -{" "}
                              {
                                subject.schemeValue ||
                                "-"
                              }
                            </td>

                            <td>
                              {subject
                                .facultyNames
                                ?.join(
                                  ", "
                                ) ||
                                "N/A"}
                            </td>

                            <td>
                              {subject.notes
                                .length >
                              0 ? (
                                <span className="badge badge-success">
                                  {
                                    subject.notes.length
                                  }{" "}
                                  Uploaded
                                </span>
                              ) : (
                                <span className="badge badge-danger">
                                  Not Uploaded
                                </span>
                              )}
                            </td>

                            <td>
                              <button
                                type="button"
                                className="btn btn-outline-primary btn-sm"
                                onClick={() =>
                                  setSelectedSubject(
                                    subject
                                  )
                                }
                              >
                                Open
                              </button>
                            </td>
                          </tr>
                        )
                      )}

                      {subjectList.length ===
                        0 && (
                        <tr>
                          <td
                            colSpan="10"
                            className="text-center p-4"
                          >
                            No subjects found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>


      {/* ========================================================
          NOTES MODAL

          MOBILE SAFE:
          - header stays visible
          - proper × close button
          - only body scrolls
          - footer always visible
      ======================================================== */}

      {selectedSubject && (
        <div
          className="modal d-block"
          tabIndex="-1"
          role="dialog"
          style={
            modalOverlayStyle
          }
        >
          <div
            className="modal-dialog modal-lg"
            role="document"
            style={
              modalDialogStyle
            }
          >
            <div
              className="modal-content"
              style={
                modalContentStyle
              }
            >
              {/* HEADER */}

              <div
                className="modal-header"
                style={
                  modalHeaderStyle
                }
              >
                <div
                  style={{
                    minWidth: 0,
                    paddingRight:
                      "10px",
                  }}
                >
                  <h5 className="modal-title">
                    {
                      selectedSubject.subjectName
                    }
                  </h5>

                  <small className="text-muted d-block">
                    {
                      selectedSubject.subjectCode
                    }{" "}
                    |{" "}
                    {
                      selectedSubject.branchName
                    }{" "}
                    |{" "}
                    {
                      selectedSubject.schemeType
                    }{" "}
                    -{" "}
                    {
                      selectedSubject.schemeValue
                    }
                  </small>
                </div>

                <button
                  type="button"
                  aria-label="Close"
                  style={
                    closeButtonStyle
                  }
                  onClick={() =>
                    setSelectedSubject(
                      null
                    )
                  }
                >
                  ×
                </button>
              </div>


              {/* BODY */}

              <div
                className="modal-body"
                style={
                  modalBodyStyle
                }
              >
                {selectedSubject.notes
                  .length === 0 ? (
                  <div className="alert alert-warning mb-0">
                    No lecture notes uploaded for this subject yet.
                  </div>
                ) : (
                  selectedSubject.notes.map(
                    (
                      note,
                      index
                    ) => (
                      <div
                        className="card mb-2"
                        key={
                          note.id
                        }
                      >
                        <div className="card-body">
                          <div className="row align-items-center">
                            <div className="col-lg-8 col-md-7 col-sm-12 mb-2 mb-md-0">
                              <strong>
                                {index +
                                  1}
                                .{" "}
                                {
                                  note.fileName ||
                                  "Lecture Note"
                                }
                              </strong>

                              <br />

                              <small className="text-muted">
                                Uploaded On:{" "}
                                {
                                  formatDate(
                                    note.createdAt
                                  )
                                }
                              </small>
                            </div>

                            <div className="col-lg-4 col-md-5 col-sm-12">
                              <div className="d-flex flex-wrap justify-content-md-end">
                                {note.url ? (
                                  <>
                                    <a
                                      href={
                                        note.url
                                      }
                                      target="_blank"
                                      rel="noreferrer"
                                      className="btn btn-outline-secondary btn-sm mr-2 mb-1"
                                    >
                                      Preview
                                    </a>

                                    {canDownload && (
                                      <a
                                        href={
                                          note.url
                                        }
                                        download
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-success btn-sm mb-1"
                                      >
                                        Download
                                      </a>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-muted">
                                    File URL unavailable
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  )
                )}

                {!canDownload &&
                  selectedSubject.notes
                    .length > 0 && (
                    <div className="alert alert-info mt-3 mb-0">
                      You can preview lecture notes, but Download permission is disabled for the selected role.
                    </div>
                  )}
              </div>


              {/* FOOTER - ALWAYS VISIBLE */}

              <div
                className="modal-footer"
                style={
                  modalFooterStyle
                }
              >
                <div className="d-flex flex-wrap justify-content-end w-100">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      setSelectedSubject(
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
        </div>
      )}
    </div>
  );
};


export default StudentNotes;

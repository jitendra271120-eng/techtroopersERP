import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { createPortal } from "react-dom";

import { auth, db } from "../firebase/firebase";

import { onAuthStateChanged } from "firebase/auth";

import { usePagePermissions } from "../hooks/usePagePermissions";

import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
  serverTimestamp
} from "firebase/firestore";


/* =========================================================
   DEFAULT ACTIVITIES
========================================================= */

const DEFAULT_ACTIVITY_OPTIONS = [
  {
    key: "__LUNCH__",
    label: "LUNCH",
    slotType: "LUNCH"
  },
  {
    key: "__ACTIVITY_MMM__",
    label: "MMM",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_LIBRARY__",
    label: "LIBRARY",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_SPORTS__",
    label: "SPORTS",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_TUTORIAL__",
    label: "TUTORIAL",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_SEMINAR__",
    label: "SEMINAR",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_WORKSHOP__",
    label: "WORKSHOP",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_PROJECT__",
    label: "PROJECT / MINI PROJECT",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_CLUB__",
    label: "CLUB ACTIVITY",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_TRAINING__",
    label: "TRAINING",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_REMEDIAL__",
    label: "REMEDIAL CLASS",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_COUNSELLING__",
    label: "COUNSELLING",
    slotType: "ACTIVITY"
  },
  {
    key: "__ACTIVITY_PLACEMENT__",
    label: "PLACEMENT ACTIVITY",
    slotType: "ACTIVITY"
  }
];


/* =========================================================
   SEARCHABLE TIMETABLE DROPDOWN
========================================================= */

const SearchableTimetableDropdown = ({
  value,
  activityOptions,
  lectureOptions,
  roomNo,
  defaultRoom,
  onChange,
  disabled = false
}) => {

  const [open, setOpen] = useState(false);

  const [search, setSearch] = useState("");

  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    width: 470
  });


  const buttonRef = useRef(null);

  const popupRef = useRef(null);


  /* =========================================================
     ROOM
  ========================================================= */

  const roomText =
    String(
      roomNo ||
      defaultRoom ||
      ""
    ).trim() ||
    "Optional";


  /* =========================================================
     SELECTED OPTION
  ========================================================= */

  const selectedActivity =
    activityOptions.find(
      item =>
        item.key ===
        value
    );


  const selectedLecture =
    lectureOptions.find(
      item =>
        item.key ===
        value
    );


  const selectedLabel =
    useMemo(() => {

      if (selectedActivity) {

        return (
          `${selectedActivity.label} | Room: ${roomText}`
        );

      }


      if (selectedLecture) {

        return (
          `${selectedLecture.subjectCode} - ` +
          `${selectedLecture.subjectName} | ` +
          `Room: ${roomText} | ` +
          `Faculty: ${selectedLecture.facultyName}`
        );

      }


      return "-- Select Lecture / Activity --";

    }, [
      selectedActivity,
      selectedLecture,
      roomText
    ]);


  /* =========================================================
     FILTER ACTIVITIES
  ========================================================= */

  const filteredActivities =
    useMemo(() => {

      const text =
        String(search || "")
          .trim()
          .toLowerCase();


      if (!text) {

        return activityOptions;

      }


      return activityOptions.filter(
        item =>
          [
            item.label,
            roomText
          ]
            .join(" ")
            .toLowerCase()
            .includes(text)
      );

    }, [
      activityOptions,
      search,
      roomText
    ]);


  /* =========================================================
     FILTER SUBJECTS
  ========================================================= */

  const filteredLectures =
    useMemo(() => {

      const text =
        String(search || "")
          .trim()
          .toLowerCase();


      if (!text) {

        return lectureOptions;

      }


      return lectureOptions.filter(
        item => {

          return [

            item.subjectCode,

            item.subjectName,

            item.facultyName,

            item.facultyCode,

            item.type,

            item.credits,

            roomText

          ]
            .join(" ")
            .toLowerCase()
            .includes(text);

        }
      );

    }, [
      lectureOptions,
      search,
      roomText
    ]);


  /* =========================================================
     POSITION POPUP
  ========================================================= */

  const updatePopupPosition = () => {

    if (!buttonRef.current) {

      return;

    }


    const rect =
      buttonRef.current.getBoundingClientRect();


    const viewportWidth =
      window.innerWidth;


    const viewportHeight =
      window.innerHeight;


    const desiredWidth =
      Math.max(
        rect.width,
        480
      );


    const finalWidth =
      Math.min(
        desiredWidth,
        viewportWidth - 24
      );


    let left =
      rect.left;


    if (
      left +
      finalWidth >
      viewportWidth -
      12
    ) {

      left =
        viewportWidth -
        finalWidth -
        12;

    }


    if (left < 12) {

      left = 12;

    }


    /*
     * Popup roughly:
     * search 60
     * body 285
     * footer 32
     */

    const estimatedHeight =
      380;


    let top =
      rect.bottom +
      5;


    /*
     * Open upward when bottom space is small.
     */

    if (
      viewportHeight -
      rect.bottom <
        estimatedHeight &&
      rect.top >
        estimatedHeight
    ) {

      top =
        rect.top -
        estimatedHeight -
        5;

    }


    if (top < 10) {

      top = 10;

    }


    setPosition({
      top,
      left,
      width:
        finalWidth
    });

  };


  /* =========================================================
     OPEN / CLOSE
  ========================================================= */

  const openDropdown = () => {

    if (disabled) {

      return;

    }


    updatePopupPosition();

    setSearch("");

    setOpen(true);

  };


  const closeDropdown = () => {

    setOpen(false);

    setSearch("");

  };


  const selectOption = key => {

    onChange(key);

    closeDropdown();

  };


  /* =========================================================
     CLICK OUTSIDE
  ========================================================= */

  useEffect(() => {

    if (!open) {

      return;

    }


    const handleOutside =
      event => {

        const inButton =
          buttonRef.current?.contains(
            event.target
          );


        const inPopup =
          popupRef.current?.contains(
            event.target
          );


        if (
          !inButton &&
          !inPopup
        ) {

          closeDropdown();

        }

      };


    document.addEventListener(
      "mousedown",
      handleOutside
    );


    return () => {

      document.removeEventListener(
        "mousedown",
        handleOutside
      );

    };

  }, [open]);


  /* =========================================================
     REPOSITION
  ========================================================= */

  useEffect(() => {

    if (!open) {

      return;

    }


    const reposition = () => {

      updatePopupPosition();

    };


    window.addEventListener(
      "resize",
      reposition
    );


    window.addEventListener(
      "scroll",
      reposition,
      true
    );


    return () => {

      window.removeEventListener(
        "resize",
        reposition
      );


      window.removeEventListener(
        "scroll",
        reposition,
        true
      );

    };

  }, [open]);


  /* =========================================================
     ESCAPE
  ========================================================= */

  useEffect(() => {

    if (!open) {

      return;

    }


    const handleEscape =
      event => {

        if (
          event.key ===
          "Escape"
        ) {

          closeDropdown();

        }

      };


    document.addEventListener(
      "keydown",
      handleEscape
    );


    return () => {

      document.removeEventListener(
        "keydown",
        handleEscape
      );

    };

  }, [open]);


  return (

    <>

      <button
        ref={buttonRef}
        type="button"
        className={`tt-search-select ${
          open
            ? "tt-search-select-open"
            : ""
        }`}
        disabled={disabled}
        title={selectedLabel}
        onClick={() => {

          if (open) {

            closeDropdown();

          } else {

            openDropdown();

          }

        }}
      >

        <span className="tt-search-select-text">

          {selectedLabel}

        </span>


        <span className="tt-search-select-arrow">

          {open
            ? "▲"
            : "▼"
          }

        </span>

      </button>


      {open &&
        createPortal(

          <div
            ref={popupRef}
            className="tt-search-dropdown"
            style={{
              top:
                `${position.top}px`,

              left:
                `${position.left}px`,

              width:
                `${position.width}px`
            }}
          >


            {/* SEARCH */}

            <div className="tt-search-dropdown-header">

              <div className="tt-dropdown-search-wrapper">

                <span className="tt-dropdown-search-icon">
                  🔍
                </span>


                <input
                  type="text"
                  autoFocus
                  className="tt-dropdown-search-input"
                  placeholder="Search subject, faculty, code or activity..."
                  value={search}
                  onChange={e =>
                    setSearch(
                      e.target.value
                    )
                  }
                />


                {search && (

                  <button
                    type="button"
                    className="tt-dropdown-clear-search"
                    onClick={() =>
                      setSearch("")
                    }
                  >
                    ×
                  </button>

                )}

              </div>

            </div>


            {/* OPTIONS */}

            <div className="tt-search-dropdown-body">


              {/* CLEAR */}

              <button
                type="button"
                className={`tt-dropdown-option ${
                  !value
                    ? "tt-dropdown-option-selected"
                    : ""
                }`}
                onClick={() =>
                  selectOption("")
                }
              >

                <div className="tt-option-main">

                  -- Clear / No Lecture --

                </div>


                {!value && (

                  <span className="tt-option-check">
                    ✓
                  </span>

                )}

              </button>


              {/* ACTIVITIES */}

              {filteredActivities.length >
                0 && (

                <>

                  <div className="tt-dropdown-group">

                    <span>
                      Other Activities
                    </span>

                    <span className="tt-dropdown-count">

                      {
                        filteredActivities.length
                      }

                    </span>

                  </div>


                  {filteredActivities.map(
                    activity => {

                      const selected =
                        activity.key ===
                        value;


                      return (

                        <button
                          key={
                            activity.key
                          }
                          type="button"
                          className={`tt-dropdown-option ${
                            selected
                              ? "tt-dropdown-option-selected"
                              : ""
                          }`}
                          onClick={() =>
                            selectOption(
                              activity.key
                            )
                          }
                        >

                          <div className="tt-option-content">

                            <div className="tt-option-main">

                              {
                                activity.label
                              }

                            </div>


                            <div className="tt-option-extra">

                              Room: {roomText}

                            </div>

                          </div>


                          {selected && (

                            <span className="tt-option-check">
                              ✓
                            </span>

                          )}

                        </button>

                      );

                    }
                  )}

                </>

              )}


              {/* SUBJECTS */}

              {filteredLectures.length >
                0 && (

                <>

                  <div className="tt-dropdown-group">

                    <span>
                      Mapped Subjects
                    </span>

                    <span className="tt-dropdown-count">

                      {
                        filteredLectures.length
                      }

                    </span>

                  </div>


                  {filteredLectures.map(
                    lecture => {

                      const selected =
                        lecture.key ===
                        value;


                      return (

                        <button
                          key={
                            lecture.key
                          }
                          type="button"
                          className={`tt-dropdown-option ${
                            selected
                              ? "tt-dropdown-option-selected"
                              : ""
                          }`}
                          onClick={() =>
                            selectOption(
                              lecture.key
                            )
                          }
                        >

                          <div className="tt-option-content">

                            <div className="tt-option-main">

                              <strong>
                                {
                                  lecture.subjectCode
                                }
                              </strong>

                              {" - "}

                              {
                                lecture.subjectName
                              }

                            </div>


                            <div className="tt-option-details">

                              <span className="tt-option-faculty">

                                Faculty:{" "}

                                <strong>

                                  {
                                    lecture.facultyName ||
                                    "Not Mapped"
                                  }

                                </strong>

                              </span>


                              <span className="tt-option-room">

                                Room:{" "}

                                {
                                  roomText
                                }

                              </span>

                            </div>

                          </div>


                          {selected && (

                            <span className="tt-option-check">
                              ✓
                            </span>

                          )}

                        </button>

                      );

                    }
                  )}

                </>

              )}


              {/* NO RESULTS */}

              {filteredActivities.length ===
                0 &&
                filteredLectures.length ===
                  0 && (

                <div className="tt-dropdown-no-result">

                  <div
                    style={{
                      fontSize: "20px",
                      marginBottom: "6px"
                    }}
                  >
                    🔎
                  </div>

                  No result found for{" "}

                  <strong>
                    "{search}"
                  </strong>

                </div>

              )}

            </div>


            {/* FOOTER */}

            <div className="tt-search-dropdown-footer">

              <span>

                {
                  filteredActivities.length +
                  filteredLectures.length
                }

                {" option(s)"}

              </span>


              <span>
                ESC to close
              </span>

            </div>

          </div>,

          document.body

        )
      }

    </>

  );

};


/* =========================================================
   ROLE HELPER
========================================================= */

const normalizeRole = value =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");


/* =========================================================
   MAIN COMPONENT
========================================================= */

const AdminTimeTableCreationPage = () => {

  /* =========================================================
     PAGE PERMISSIONS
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
    canPrint
  } = usePagePermissions();

  const isSuperAdmin =
    normalizeRole(activeRole) === "superadmin";


  /* =========================================================
     CURRENT ERP USER / COLLEGE SCOPE
  ========================================================= */

  const [currentERPUser, setCurrentERPUser] =
    useState(null);

  const [currentUserLoading, setCurrentUserLoading] =
    useState(true);

  const [scopeError, setScopeError] =
    useState("");

  const [scopedCollegeId, setScopedCollegeId] =
    useState("");

  const currentUserCollegeKey =
    currentERPUser?.collegeId ||
    currentERPUser?.college?.id ||
    currentERPUser?.college?.value ||
    currentERPUser?.collegeCode ||
    (
      typeof currentERPUser?.college === "string"
        ? currentERPUser.college
        : ""
    ) ||
    currentERPUser?.collegeName ||
    "";



  /* =========================================================
     MASTER DATA
  ========================================================= */

  const [colleges, setColleges] = useState([]);

  const [
    allDepartments,
    setAllDepartments
  ] = useState([]);

  const [
    departments,
    setDepartments
  ] = useState([]);

  const [
    allBranches,
    setAllBranches
  ] = useState([]);

  const [
    branches,
    setBranches
  ] = useState([]);

  const [
    sessions,
    setSessions
  ] = useState([]);

  const [
    sessionDocuments,
    setSessionDocuments
  ] = useState([]);

  const [
    schemeType,
    setSchemeType
  ] = useState("");

  const [
    schemeValues,
    setSchemeValues
  ] = useState([]);

  const [
    sections,
    setSections
  ] = useState([]);


  /* =========================================================
     FORM
  ========================================================= */

  const [form, setForm] = useState({

    collegeId: "",

    departmentId: "",

    branchId: "",

    session: "",

    schemeValue: "",

    section: ""

  });


  /* =========================================================
     STRUCTURES
  ========================================================= */

  const [
    structures,
    setStructures
  ] = useState([]);

  const [
    timetableStructure,
    setTimetableStructure
  ] = useState(null);


  /* =========================================================
     FACULTY MAPPING
  ========================================================= */

  const [
    facultyMappings,
    setFacultyMappings
  ] = useState([]);


  /* =========================================================
     TIMETABLE DATA
  ========================================================= */

  const [
    timetable,
    setTimetable
  ] = useState({});


  /* =========================================================
     ROOM
  ========================================================= */

  const [
    defaultRoom,
    setDefaultRoom
  ] = useState("");


  /* =========================================================
     CUSTOM ACTIVITIES
  ========================================================= */

  const [
    customActivities,
    setCustomActivities
  ] = useState(() => {

    try {

      const saved =
        localStorage.getItem(
          "erp_timetable_custom_activities"
        );


      return saved
        ? JSON.parse(saved)
        : [];

    } catch {

      return [];

    }

  });


  const [
    newActivityName,
    setNewActivityName
  ] = useState("");


  /* =========================================================
     SAVED RECORDS
  ========================================================= */

  const [
    records,
    setRecords
  ] = useState([]);

  const [
    editId,
    setEditId
  ] = useState(null);

  const [
    isAlreadyExists,
    setIsAlreadyExists
  ] = useState(false);


  /* =========================================================
     FORM PERMISSION
  ========================================================= */

  const canManageForm =
    editId
      ? canEdit
      : canAdd;


  /* =========================================================
     SEARCH / SORT
  ========================================================= */

  const [
    recordSearch,
    setRecordSearch
  ] = useState("");

  const [
    recordSort,
    setRecordSort
  ] = useState("NEWEST");


  /* =========================================================
     MASTER MAPS
  ========================================================= */

  const [
    collegeMap,
    setCollegeMap
  ] = useState({});

  const [
    departmentMap,
    setDepartmentMap
  ] = useState({});

  const [
    branchMap,
    setBranchMap
  ] = useState({});


  /* =========================================================
     SAVE
  ========================================================= */

  const [
    saving,
    setSaving
  ] = useState(false);


  /* =========================================================
     CLASH
  ========================================================= */

  const [
    clashError,
    setClashError
  ] = useState("");

  const [
    clashedCells,
    setClashedCells
  ] = useState([]);

  const [
    clashDetails,
    setClashDetails
  ] = useState([]);


  /* =========================================================
     HELPERS
  ========================================================= */

  const normalize = value =>
    String(value || "")
      .trim()
      .toLowerCase();


  const sameValue = (a, b) =>
    normalize(a) ===
    normalize(b);


  const uniqueArray = values => [

    ...new Set(
      (values || [])
        .filter(Boolean)
    )

  ];


  const getSessionValue = data => {

    return (
      data?.session ||
      data?.sessionName ||
      data?.name ||
      data?.value ||
      ""
    );

  };


  const createActivityKey = label => {

    return `__CUSTOM_ACTIVITY_${String(
      label ||
      ""
    )
      .trim()
      .toUpperCase()
      .replace(
        /[^A-Z0-9]+/g,
        "_"
      )}__`;

  };


  /* =========================================================
     CUSTOM ACTIVITIES LOCAL STORAGE
  ========================================================= */

  useEffect(() => {

    try {

      localStorage.setItem(

        "erp_timetable_custom_activities",

        JSON.stringify(
          customActivities
        )

      );

    } catch (error) {

      console.error(
        error
      );

    }

  }, [customActivities]);


  /* =========================================================
     ACTIVITY OPTIONS
  ========================================================= */

  const activityOptions =
    useMemo(() => {

      const map =
        new Map();


      DEFAULT_ACTIVITY_OPTIONS.forEach(
        item => {

          map.set(
            normalize(
              item.label
            ),
            item
          );

        }
      );


      customActivities.forEach(
        label => {

          const text =
            String(
              label ||
              ""
            ).trim();


          if (!text) {

            return;

          }


          const key =
            normalize(text);


          if (
            !map.has(
              key
            )
          ) {

            map.set(
              key,
              {
                key:
                  createActivityKey(
                    text
                  ),

                label:
                  text.toUpperCase(),

                slotType:
                  "ACTIVITY",

                custom:
                  true
              }
            );

          }

        }
      );


      return Array.from(
        map.values()
      );

    }, [customActivities]);


  /* =========================================================
     ADD ACTIVITY
  ========================================================= */

  const addCustomActivity = () => {

    if (!canManageForm) {
      return;
    }


    const value =
      String(
        newActivityName ||
        ""
      ).trim();


    if (!value) {

      alert(
        "Please enter activity name."
      );

      return;

    }


    const exists =
      activityOptions.some(
        item =>
          sameValue(
            item.label,
            value
          )
      );


    if (exists) {

      alert(
        "This activity already exists."
      );

      return;

    }


    setCustomActivities(
      prev =>
        uniqueArray([
          ...prev,
          value.toUpperCase()
        ])
    );


    setNewActivityName("");

  };


  /* =========================================================
     REMOVE CUSTOM ACTIVITY
  ========================================================= */

  const removeCustomActivity =
    label => {

      if (!canManageForm) {
        return;
      }


      const used =
        Object.values(
          timetable
        ).some(
          value => {

            const cell =
              normalizeCell(
                value
              );


            return (
              cell.slotType ===
                "ACTIVITY" &&
              sameValue(
                cell.activityName,
                label
              )
            );

          }
        );


      if (used) {

        alert(
          "This activity is currently used in the timetable."
        );

        return;

      }


      setCustomActivities(
        prev =>
          prev.filter(
            item =>
              !sameValue(
                item,
                label
              )
          )
      );

    };


  /* =========================================================
     SECTION MATCH
  ========================================================= */

  const sectionMatches = (
    mappingSection,
    selectedSection
  ) => {

    if (!selectedSection) {

      return true;

    }


    if (!mappingSection) {

      return true;

    }


    if (
      Array.isArray(
        mappingSection
      )
    ) {

      return (

        mappingSection.some(
          section =>
            sameValue(
              section,
              selectedSection
            )
        ) ||

        mappingSection.some(
          section =>
            [
              "all",
              "both",
              "all sections"
            ].includes(
              normalize(
                section
              )
            )
        )

      );

    }


    const raw =
      normalize(
        mappingSection
      );


    if (
      raw === "all" ||
      raw === "both" ||
      raw === "all sections"
    ) {

      return true;

    }


    const sections =
      String(
        mappingSection
      )
        .split(/[,/&|]+/)
        .map(
          item =>
            normalize(item)
        )
        .filter(Boolean);


    return sections.includes(
      normalize(
        selectedSection
      )
    );

  };


  /* =========================================================
     SUBJECT KEY
  ========================================================= */

  const subjectKey = (
    code,
    name,
    section
  ) => {

    return [

      normalize(code),

      normalize(name),

      normalize(section)

    ].join("|");

  };


  /* =========================================================
     NORMALIZE CELL
  ========================================================= */

  const normalizeCell = value => {

    const blank = {

      slotType:
        "EMPTY",

      activityName:
        "",

      subjectId:
        "",

      subjectCode:
        "",

      subjectName:
        "",

      facultyId:
        "",

      facultyName:
        "",

      facultyCode:
        "",

      mappingId:
        "",

      section:
        "",

      roomNo:
        ""

    };


    if (!value) {

      return blank;

    }


    /* OBJECT */

    if (
      typeof value ===
      "object"
    ) {

      const type =
        String(
          value.slotType ||
          ""
        ).toUpperCase();


      /* LUNCH */

      if (
        type ===
          "LUNCH" ||
        normalize(
          value.activityName
        ) ===
          "lunch" ||
        normalize(
          value.subjectName
        ) ===
          "lunch"
      ) {

        return {

          ...blank,

          slotType:
            "LUNCH",

          activityName:
            "LUNCH",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      /* ACTIVITY */

      if (
        type ===
        "ACTIVITY"
      ) {

        return {

          ...blank,

          slotType:
            "ACTIVITY",

          activityName:
            value.activityName ||
            value.subjectName ||
            "",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      /* LECTURE */

      if (
        value.subjectCode ||
        value.subjectName
      ) {

        return {

          ...blank,

          slotType:
            "LECTURE",

          subjectId:
            value.subjectId ||
            "",

          subjectCode:
            value.subjectCode ||
            "",

          subjectName:
            value.subjectName ||
            "",

          facultyId:
            value.facultyId ||
            "",

          facultyName:
            value.facultyName ||
            "",

          facultyCode:
            value.facultyCode ||
            "",

          mappingId:
            value.mappingId ||
            "",

          section:
            value.section ||
            "",

          roomNo:
            value.roomNo ||
            value.room ||
            ""

        };

      }


      return {

        ...blank,

        roomNo:
          value.roomNo ||
          value.room ||
          ""

      };

    }


    /* OLD STRING FORMAT */

    const text =
      String(value)
        .trim();


    const activity =
      DEFAULT_ACTIVITY_OPTIONS.find(
        item =>
          sameValue(
            item.label,
            text
          )
      );


    if (activity) {

      return {

        ...blank,

        slotType:
          activity.slotType,

        activityName:
          activity.label

      };

    }


    const match =
      text.match(
        /\((.*?)\)/
      );


    const code =
      match
        ? match[1].trim()
        : "";


    const name =
      text
        .replace(
          /\((.*?)\)/,
          ""
        )
        .trim();


    return {

      ...blank,

      slotType:
        "LECTURE",

      subjectCode:
        code,

      subjectName:
        name

    };

  };


  /* =========================================================
     CELL HELPERS
  ========================================================= */

  const isLectureCell = value => {

    const cell =
      normalizeCell(
        value
      );


    return (
      cell.slotType ===
        "LECTURE" &&
      Boolean(
        cell.subjectCode ||
        cell.subjectName
      )
    );

  };


  const isLunchCell = value => {

    return (
      normalizeCell(
        value
      ).slotType ===
      "LUNCH"
    );

  };


  const isActivityCell = value => {

    return (
      normalizeCell(
        value
      ).slotType ===
      "ACTIVITY"
    );

  };


  const hasTimetableEntry = value => {

    const cell =
      normalizeCell(
        value
      );


    return (
      cell.slotType ===
        "LUNCH" ||

      cell.slotType ===
        "ACTIVITY" ||

      (
        cell.slotType ===
          "LECTURE" &&
        Boolean(
          cell.subjectCode ||
          cell.subjectName
        )
      )
    );

  };


  /* =========================================================
     CURRENT ERP USER
  ========================================================= */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        async firebaseUser => {

          setCurrentUserLoading(true);
          setScopeError("");

          if (!firebaseUser) {

            setCurrentERPUser(null);
            setCurrentUserLoading(false);

            return;

          }


          try {

            let userData = null;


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


            setCurrentERPUser(null);

            setScopeError(
              "Unable to determine the logged-in user's ERP profile."
            );

          } finally {

            setCurrentUserLoading(false);

          }

        }
      );


    return () =>
      unsubscribe();

  }, []);


  /* =========================================================
     INITIAL / ACTIVE ROLE LOAD
  ========================================================= */

  useEffect(() => {

    if (
      permissionLoading ||
      currentUserLoading
    ) {

      return;

    }


    if (!canView) {

      setRecords([]);
      setStructures([]);
      setFacultyMappings([]);

      return;

    }


    if (
      !isSuperAdmin &&
      !currentUserCollegeKey
    ) {

      setScopeError(
        "No college is assigned to your ERP user account."
      );

      setColleges([]);
      setAllDepartments([]);
      setDepartments([]);
      setAllBranches([]);
      setBranches([]);
      setRecords([]);
      setStructures([]);
      setFacultyMappings([]);

      return;

    }


    loadInitialData();

  }, [
    permissionLoading,
    currentUserLoading,
    canView,
    activeRole,
    isSuperAdmin,
    currentUserCollegeKey
  ]);


  /* =========================================================
     ROLE / PERMISSION CHANGE WHILE EDITING
  ========================================================= */

  useEffect(() => {

    if (
      editId &&
      !canEdit &&
      !permissionLoading
    ) {

      setEditId(null);
      setTimetable({});
      setDefaultRoom("");
      resetClash();

    }

  }, [
    activeRole,
    editId,
    canEdit,
    permissionLoading
  ]);


  const loadInitialData =
    async () => {

      try {

        setScopeError("");


        const master =
          await fetchMasterData();


        if (
          !isSuperAdmin &&
          !master.allowedCollegeId
        ) {

          setScopeError(
            "Your assigned college could not be matched with the Colleges master."
          );

          setRecords([]);
          setStructures([]);
          setFacultyMappings([]);

          return;

        }


        await Promise.all([

          fetchStructures(
            master.allowedCollegeId
          ),

          fetchFacultyMappings(
            master.allowedCollegeId
          ),

          fetchSavedTimetables(
            master.allowedCollegeId
          )

        ]);


        setEditId(null);
        setTimetable({});
        setDefaultRoom("");
        resetClash();


        if (isSuperAdmin) {

          setForm({
            collegeId: "",
            departmentId: "",
            branchId: "",
            session: "",
            schemeValue: "",
            section: ""
          });

          setDepartments([]);
          setBranches([]);

        } else {

          setForm({
            collegeId:
              master.allowedCollegeId,
            departmentId: "",
            branchId: "",
            session: "",
            schemeValue: "",
            section: ""
          });

          setDepartments(
            master.departmentList
          );

          setBranches([]);

        }

      } catch (error) {

        console.error(
          "Initial Load:",
          error
        );


        setScopeError(
          error.message ||
          "Unable to load timetable data."
        );

      }

    };


  /* =========================================================
     MASTER DATA / COLLEGE SCOPE
  ========================================================= */

  const resolveOwnCollege =
    async () => {

      if (!currentUserCollegeKey) {
        return null;
      }

      try {
        const directSnapshot =
          await getDoc(
            doc(
              db,
              "colleges",
              String(currentUserCollegeKey)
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
          "Direct college lookup failed:",
          error
        );
      }

      const searchFields = [
        "code",
        "collegeCode",
        "collegeId",
        "name",
        "collegeName"
      ];

      for (const field of searchFields) {
        try {
          const collegeQuery =
            query(
              collection(db, "colleges"),
              where(
                field,
                "==",
                currentUserCollegeKey
              )
            );

          const snapshot =
            await getDocs(collegeQuery);

          if (!snapshot.empty) {
            return {
              id: snapshot.docs[0].id,
              ...snapshot.docs[0].data()
            };
          }
        } catch (error) {
          console.warn(
            `College lookup by ${field}:`,
            error
          );
        }
      }

      return null;
    };


  const fetchMasterData =
    async () => {

      if (isSuperAdmin) {
        const [
          collegeSnap,
          departmentSnap,
          branchSnap
        ] =
          await Promise.all([
            getDocs(
              collection(db, "colleges")
            ),
            getDocs(
              collection(db, "departments")
            ),
            getDocs(
              collection(db, "branches")
            )
          ]);

        const collegeList =
          collegeSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        const departmentList =
          departmentSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        const branchList =
          branchSnap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        setScopedCollegeId("");
        setColleges(collegeList);
        setAllDepartments(departmentList);
        setAllBranches(branchList);

        setCollegeMap(
          Object.fromEntries(
            collegeList.map(item => [
              item.id,
              item.name
            ])
          )
        );

        setDepartmentMap(
          Object.fromEntries(
            departmentList.map(item => [
              item.id,
              item.name
            ])
          )
        );

        setBranchMap(
          Object.fromEntries(
            branchList.map(item => [
              item.id,
              item.name
            ])
          )
        );

        return {
          allowedCollegeId: "",
          collegeList,
          departmentList,
          branchList
        };
      }


      const ownCollege =
        await resolveOwnCollege();

      if (!ownCollege) {
        setScopedCollegeId("");
        setColleges([]);
        setAllDepartments([]);
        setAllBranches([]);
        setCollegeMap({});
        setDepartmentMap({});
        setBranchMap({});

        return {
          allowedCollegeId: "",
          collegeList: [],
          departmentList: [],
          branchList: []
        };
      }


      const allowedCollegeId =
        ownCollege.id;

      let departmentQuery =
        query(
          collection(db, "departments"),
          where(
            "collegeId",
            "==",
            allowedCollegeId
          )
        );

      let departmentSnap =
        await getDocs(departmentQuery);

      if (
        departmentSnap.empty &&
        String(currentUserCollegeKey) !==
          String(allowedCollegeId)
      ) {
        departmentQuery =
          query(
            collection(db, "departments"),
            where(
              "collegeId",
              "==",
              currentUserCollegeKey
            )
          );

        departmentSnap =
          await getDocs(departmentQuery);
      }

      const departmentList =
        departmentSnap.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      const branchGroups =
        await Promise.all(
          departmentList.map(
            async department => {
              const branchQuery =
                query(
                  collection(db, "branches"),
                  where(
                    "departmentId",
                    "==",
                    department.id
                  )
                );

              const branchSnap =
                await getDocs(branchQuery);

              return branchSnap.docs.map(d => ({
                id: d.id,
                ...d.data()
              }));
            }
          )
        );

      const branchList =
        branchGroups
          .flat()
          .filter(
            branch =>
              !branch.collegeId ||
              branch.collegeId ===
                allowedCollegeId ||
              branch.collegeId ===
                currentUserCollegeKey
          );

      setScopedCollegeId(
        allowedCollegeId
      );

      setColleges([ownCollege]);
      setAllDepartments(departmentList);
      setAllBranches(branchList);

      setCollegeMap({
        [allowedCollegeId]:
          ownCollege.name ||
          ownCollege.collegeName ||
          currentERPUser?.collegeName ||
          ""
      });

      setDepartmentMap(
        Object.fromEntries(
          departmentList.map(item => [
            item.id,
            item.name
          ])
        )
      );

      setBranchMap(
        Object.fromEntries(
          branchList.map(item => [
            item.id,
            item.name
          ])
        )
      );

      return {
        allowedCollegeId,
        collegeList: [ownCollege],
        departmentList,
        branchList
      };
    };


  /* =========================================================
     STRUCTURES
  ========================================================= */

  const fetchStructures =
    async (
      targetCollegeId =
        scopedCollegeId
    ) => {

      try {

        let snap;

        if (
          isSuperAdmin &&
          !targetCollegeId
        ) {
          snap =
            await getDocs(
              collection(
                db,
                "timetable_configs"
              )
            );
        } else {
          if (!targetCollegeId) {
            setStructures([]);
            return [];
          }

          const structureQuery =
            query(
              collection(
                db,
                "timetable_configs"
              ),
              where(
                "collegeId",
                "==",
                targetCollegeId
              )
            );

          snap =
            await getDocs(
              structureQuery
            );
        }

        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        setStructures(list);
        return list;

      } catch (error) {

        console.error(
          "Structure Error:",
          error
        );

        setStructures([]);
        return [];
      }

    };


  /* =========================================================
     FACULTY MAPPINGS
  ========================================================= */

  const fetchFacultyMappings =
    async (
      targetCollegeId =
        scopedCollegeId
    ) => {

      try {

        let snap;

        if (
          isSuperAdmin &&
          !targetCollegeId
        ) {
          snap =
            await getDocs(
              collection(
                db,
                "faculty_subject_mapping"
              )
            );
        } else {
          if (!targetCollegeId) {
            setFacultyMappings([]);
            return [];
          }

          const mappingQuery =
            query(
              collection(
                db,
                "faculty_subject_mapping"
              ),
              where(
                "collegeId",
                "==",
                targetCollegeId
              )
            );

          snap =
            await getDocs(
              mappingQuery
            );
        }

        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        setFacultyMappings(list);
        return list;

      } catch (error) {

        console.error(
          "Mapping Error:",
          error
        );

        setFacultyMappings([]);
        return [];
      }

    };


  /* =========================================================
     SAVED TIMETABLES
  ========================================================= */

  const fetchSavedTimetables =
    async (
      targetCollegeId =
        scopedCollegeId
    ) => {

      if (!canView) {
        setRecords([]);
        return [];
      }

      try {

        let snap;

        if (
          isSuperAdmin &&
          !targetCollegeId
        ) {
          snap =
            await getDocs(
              collection(
                db,
                "timetables"
              )
            );
        } else {
          if (!targetCollegeId) {
            setRecords([]);
            return [];
          }

          const timetableQuery =
            query(
              collection(
                db,
                "timetables"
              ),
              where(
                "collegeId",
                "==",
                targetCollegeId
              )
            );

          snap =
            await getDocs(
              timetableQuery
            );
        }

        const list =
          snap.docs.map(d => ({
            id: d.id,
            ...d.data()
          }));

        setRecords(list);
        return list;

      } catch (error) {

        console.error(
          "Timetable Error:",
          error
        );

        setRecords([]);
        return [];
      }

    };


  /* =========================================================
     SESSIONS
  ========================================================= */

  const loadSessions =
    async targetBranchId => {

      if (!targetBranchId) {

        setSessions([]);

        setSessionDocuments([]);

        return [];

      }


      try {

        const sessionQuery =
          query(

            collection(
              db,
              "sessions"
            ),

            where(
              "branchId",
              "==",
              targetBranchId
            )

          );


        const snap =
          await getDocs(
            sessionQuery
          );


        let docs =
          snap.docs.map(
            d => ({
              id:
                d.id,
              ...d.data()
            })
          );


        /* FALLBACK */

        if (
          docs.length ===
          0
        ) {

          const allSnap =
            await getDocs(
              collection(
                db,
                "sessions"
              )
            );


          docs =
            allSnap.docs
              .map(
                d => ({
                  id:
                    d.id,
                  ...d.data()
                })
              )
              .filter(
                item =>
                  sameValue(
                    item.branchId ||
                    item.branchID,
                    targetBranchId
                  )
              );

        }


        setSessionDocuments(
          docs
        );


        const values =
          uniqueArray(

            docs.map(
              item =>
                getSessionValue(
                  item
                )
            )

          );


        setSessions(
          values
        );


        return docs;

      } catch (error) {

        console.error(
          "Session Error:",
          error
        );


        setSessions([]);

        setSessionDocuments([]);


        return [];

      }

    };


  /* =========================================================
     SECTIONS
  ========================================================= */

  const loadSections = async (
    targetSession,
    targetSchemeValue,
    docs = sessionDocuments,
    targetBranchId = form.branchId,
    targetSchemeType = schemeType
  ) => {

    if (
      !targetBranchId ||
      !targetSession ||
      !targetSchemeValue
    ) {

      setSections([]);

      return [];

    }


    let source =
      docs ||
      [];


    if (
      source.length ===
      0
    ) {

      source =
        await loadSessions(
          targetBranchId
        );

    }


    let matching =
      source.filter(
        item => {

          const sessionMatch =
            sameValue(
              getSessionValue(
                item
              ),
              targetSession
            );


          const typeMatch =
            !item.schemeType ||
            !targetSchemeType ||
            sameValue(
              item.schemeType,
              targetSchemeType
            );


          const valueMatch =
            !item.schemeValue ||
            sameValue(
              item.schemeValue,
              targetSchemeValue
            );


          return (
            sessionMatch &&
            typeMatch &&
            valueMatch
          );

        }
      );


    if (
      matching.length ===
      0
    ) {

      matching =
        source.filter(
          item =>
            sameValue(
              getSessionValue(
                item
              ),
              targetSession
            )
        );

    }


    const result =
      uniqueArray(

        matching.flatMap(
          item => {

            if (
              Array.isArray(
                item.sections
              )
            ) {

              return item.sections;

            }


            if (
              item.section
            ) {

              return [
                item.section
              ];

            }


            return [];

          }
        )

      );


    setSections(
      result
    );


    return result;

  };


  /* =========================================================
     RESET CLASH
  ========================================================= */

  const resetClash = () => {

    setClashError("");

    setClashedCells([]);

    setClashDetails([]);

  };


  const resetCellClash =
    key => {

      setClashedCells(
        prev =>
          prev.filter(
            item =>
              item !==
              key
          )
      );


      setClashError("");

    };


  /* =========================================================
     FILTER CHANGE
  ========================================================= */

  const handleChange =
    async event => {

      if (!canManageForm) {
        return;
      }


      const {
        name,
        value
      } =
        event.target;


      /* COLLEGE */

      if (
        name ===
        "collegeId"
      ) {

        if (!isSuperAdmin) {
          return;
        }


        setForm({

          collegeId:
            value,

          departmentId:
            "",

          branchId:
            "",

          session:
            "",

          schemeValue:
            "",

          section:
            ""

        });


        setDepartments(

          allDepartments.filter(
            item =>
              item.collegeId ===
              value
          )

        );


        setBranches([]);

        setSessions([]);

        setSessionDocuments([]);

        setSections([]);

        setSchemeType("");

        setSchemeValues([]);

        setTimetable({});

        setEditId(null);

        resetClash();


        return;

      }


      /* DEPARTMENT */

      if (
        name ===
        "departmentId"
      ) {

        const department =
          allDepartments.find(
            item =>
              item.id ===
              value
          );


        setForm(
          prev => ({

            ...prev,

            departmentId:
              value,

            branchId:
              "",

            session:
              "",

            schemeValue:
              "",

            section:
              ""

          })
        );


        setBranches(

          allBranches.filter(
            item =>
              item.departmentId ===
              value
          )

        );


        setSchemeType(
          department?.schemeType ||
          ""
        );


        setSchemeValues(

          Array.isArray(
            department?.schemeValues
          )
            ? department.schemeValues
            : []

        );


        setSessions([]);

        setSessionDocuments([]);

        setSections([]);

        setTimetable({});


        return;

      }


      /* BRANCH */

      if (
        name ===
        "branchId"
      ) {

        setForm(
          prev => ({

            ...prev,

            branchId:
              value,

            session:
              "",

            schemeValue:
              "",

            section:
              ""

          })
        );


        setSessions([]);

        setSessionDocuments([]);

        setSections([]);

        setTimetable({});


        if (value) {

          await loadSessions(
            value
          );

        }


        return;

      }


      /* SESSION */

      if (
        name ===
        "session"
      ) {

        setForm(
          prev => ({

            ...prev,

            session:
              value,

            schemeValue:
              "",

            section:
              ""

          })
        );


        setSections([]);

        setTimetable({});


        return;

      }


      /* SEMESTER */

      if (
        name ===
        "schemeValue"
      ) {

        setForm(
          prev => ({

            ...prev,

            schemeValue:
              value,

            section:
              ""

          })
        );


        setSections([]);

        setTimetable({});


        if (
          value &&
          form.session &&
          form.branchId
        ) {

          await loadSections(

            form.session,

            value,

            sessionDocuments,

            form.branchId,

            schemeType

          );

        }


        return;

      }


      /* SECTION */

      if (
        name ===
        "section"
      ) {

        setForm(
          prev => ({

            ...prev,

            section:
              value

          })
        );


        setTimetable({});

        resetClash();

      }

    };


  /* =========================================================
     STRUCTURE
  ========================================================= */

  useEffect(() => {

    if (
      !form.collegeId ||
      !form.departmentId ||
      !form.branchId ||
      !form.session ||
      !form.schemeValue
    ) {

      setTimetableStructure(
        null
      );

      return;

    }


    const found =
      structures.find(
        item => (

          item.collegeId ===
            form.collegeId &&

          item.departmentId ===
            form.departmentId &&

          item.branchId ===
            form.branchId &&

          sameValue(
            item.session,
            form.session
          ) &&

          sameValue(
            item.schemeValue,
            form.schemeValue
          )

        )
      );


    setTimetableStructure(
      found ||
      null
    );


  }, [

    form.collegeId,

    form.departmentId,

    form.branchId,

    form.session,

    form.schemeValue,

    structures

  ]);


  /* =========================================================
     DUPLICATE TIMETABLE
  ========================================================= */

  useEffect(() => {

    if (
      !form.collegeId ||
      !form.departmentId ||
      !form.branchId ||
      !form.session ||
      !form.schemeValue ||
      !form.section
    ) {

      setIsAlreadyExists(
        false
      );

      return;

    }


    const exists =
      records.some(
        item => {

          if (
            editId &&
            item.id ===
              editId
          ) {

            return false;

          }


          return (

            item.collegeId ===
              form.collegeId &&

            item.departmentId ===
              form.departmentId &&

            item.branchId ===
              form.branchId &&

            sameValue(
              item.session,
              form.session
            ) &&

            sameValue(
              item.schemeValue,
              form.schemeValue
            ) &&

            sameValue(
              item.section,
              form.section
            )

          );

        }
      );


    setIsAlreadyExists(
      exists
    );


  }, [
    form,
    records,
    editId
  ]);


  /* =========================================================
     MAPPED SUBJECT OPTIONS
  ========================================================= */

  const lectureOptions =
    useMemo(() => {

      if (
        !form.collegeId ||
        !form.departmentId ||
        !form.branchId ||
        !form.session ||
        !form.schemeValue ||
        !form.section
      ) {

        return [];

      }


      let mappings =
        facultyMappings.filter(
          mapping => {

            const active =
              mapping.isActive !==
              false;


            const collegeMatch =
              !mapping.collegeId ||
              mapping.collegeId ===
                form.collegeId;


            const departmentMatch =
              !mapping.departmentId ||
              mapping.departmentId ===
                form.departmentId;


            const branchMatch =
              mapping.branchId ===
              form.branchId;


            const sessionMatch =
              !mapping.session ||
              sameValue(
                mapping.session,
                form.session
              );


            const typeMatch =
              !mapping.schemeType ||
              !schemeType ||
              sameValue(
                mapping.schemeType,
                schemeType
              );


            const valueMatch =
              sameValue(
                mapping.schemeValue,
                form.schemeValue
              );


            const sectionMatch =
              sectionMatches(
                mapping.section,
                form.section
              );


            return (

              active &&

              collegeMatch &&

              departmentMatch &&

              branchMatch &&

              sessionMatch &&

              typeMatch &&

              valueMatch &&

              sectionMatch

            );

          }
        );


      /*
       * Exact section mapping first.
       */

      mappings = [
        ...mappings
      ].sort(
        (a, b) => {

          const aExact =
            sameValue(
              a.section,
              form.section
            )
              ? 1
              : 0;


          const bExact =
            sameValue(
              b.section,
              form.section
            )
              ? 1
              : 0;


          return (
            bExact -
            aExact
          );

        }
      );


      const unique =
        new Map();


      mappings.forEach(
        mapping => {

          const subjects =
            Array.isArray(
              mapping.subjects
            )
              ? mapping.subjects
              : [];


          subjects.forEach(
            subject => {

              const code =
                subject.subjectCode ||
                "";


              const name =
                subject.subjectName ||
                "";


              if (
                !code &&
                !name
              ) {

                return;

              }


              /*
               * SAME CODE + NAME + CURRENT SECTION
               * appears once.
               */

              const key =
                subjectKey(
                  code,
                  name,
                  form.section
                );


              if (
                unique.has(
                  key
                )
              ) {

                return;

              }


              unique.set(
                key,
                {

                  key,

                  subjectId:
                    subject.subjectId ||
                    "",

                  subjectCode:
                    code,

                  subjectName:
                    name,

                  credits:
                    subject.credits ??
                    "",

                  type:
                    subject.type ||
                    "",


                  facultyId:
                    mapping.facultyId ||
                    "",

                  facultyName:
                    mapping.facultyName ||
                    "Faculty Not Mapped",

                  facultyCode:
                    mapping.facultyCode ||
                    "",


                  mappingId:
                    mapping.id,

                  section:
                    form.section

                }
              );

            }
          );

        }
      );


      return Array.from(
        unique.values()
      ).sort(
        (a, b) =>
          String(
            a.subjectCode ||
            ""
          ).localeCompare(
            String(
              b.subjectCode ||
              ""
            )
          )
      );


    }, [

      facultyMappings,

      form.collegeId,

      form.departmentId,

      form.branchId,

      form.session,

      form.schemeValue,

      form.section,

      schemeType

    ]);


  /* =========================================================
     GET SELECT KEY
  ========================================================= */

  const getOptionKeyForCell =
    rawCell => {

      const cell =
        normalizeCell(
          rawCell
        );


      /* ACTIVITY */

      if (
        cell.slotType ===
          "LUNCH" ||
        cell.slotType ===
          "ACTIVITY"
      ) {

        const activity =
          activityOptions.find(
            item =>
              sameValue(
                item.label,
                cell.activityName
              )
          );


        return (
          activity?.key ||
          ""
        );

      }


      /* SUBJECT */

      if (
        cell.slotType ===
        "LECTURE"
      ) {

        const subject =
          lectureOptions.find(
            item =>

              sameValue(
                item.subjectCode,
                cell.subjectCode
              ) &&

              sameValue(
                item.subjectName,
                cell.subjectName
              )

          );


        return (
          subject?.key ||
          ""
        );

      }


      return "";

    };


  /* =========================================================
     SLOT CHANGE
  ========================================================= */

  const handleSlotChange = (
    day,
    period,
    selectedKey
  ) => {

    if (!canManageForm) {
      return;
    }


    const cellKey =
      `${day}_${period}`;


    const oldCell =
      normalizeCell(
        timetable[
          cellKey
        ]
      );


    /* CLEAR */

    if (!selectedKey) {

      setTimetable(
        prev => ({

          ...prev,

          [cellKey]: {

            slotType:
              "EMPTY",

            activityName:
              "",

            subjectId:
              "",

            subjectCode:
              "",

            subjectName:
              "",

            facultyId:
              "",

            facultyName:
              "",

            facultyCode:
              "",

            mappingId:
              "",

            section:
              form.section,

            /*
             * Keep entered room.
             */
            roomNo:
              oldCell.roomNo ||
              ""

          }

        })
      );


      resetCellClash(
        cellKey
      );


      return;

    }


    /* ACTIVITY */

    const activity =
      activityOptions.find(
        item =>
          item.key ===
          selectedKey
      );


    if (activity) {

      setTimetable(
        prev => ({

          ...prev,

          [cellKey]: {

            slotType:
              activity.slotType,

            activityName:
              activity.label,

            subjectId:
              "",

            subjectCode:
              "",

            subjectName:
              "",

            facultyId:
              "",

            facultyName:
              "",

            facultyCode:
              "",

            mappingId:
              "",

            section:
              form.section,

            /*
             * Optional room.
             */
            roomNo:
              oldCell.roomNo ||
              defaultRoom ||
              ""

          }

        })
      );


      resetCellClash(
        cellKey
      );


      return;

    }


    /* SUBJECT */

    const lecture =
      lectureOptions.find(
        item =>
          item.key ===
          selectedKey
      );


    if (!lecture) {

      return;

    }


    setTimetable(
      prev => ({

        ...prev,

        [cellKey]: {

          slotType:
            "LECTURE",

          activityName:
            "",


          subjectId:
            lecture.subjectId ||
            "",

          subjectCode:
            lecture.subjectCode,

          subjectName:
            lecture.subjectName,


          facultyId:
            lecture.facultyId,

          facultyName:
            lecture.facultyName,

          facultyCode:
            lecture.facultyCode,


          mappingId:
            lecture.mappingId,


          section:
            form.section,


          roomNo:
            oldCell.roomNo ||
            defaultRoom ||
            ""

        }

      })
    );


    resetCellClash(
      cellKey
    );

  };


  /* =========================================================
     ROOM
  ========================================================= */

  const handleRoomChange = (
    day,
    period,
    roomNo
  ) => {

    if (!canManageForm) {
      return;
    }


    const key =
      `${day}_${period}`;


    setTimetable(
      prev => ({

        ...prev,

        [key]: {

          ...normalizeCell(
            prev[key]
          ),

          section:
            form.section,

          roomNo

        }

      })
    );


    resetCellClash(
      key
    );

  };


  /* =========================================================
     APPLY DEFAULT ROOM
  ========================================================= */

  const applyDefaultRoom = () => {

    if (!canManageForm) {
      return;
    }


    if (
      !defaultRoom.trim()
    ) {

      alert(
        "Enter Default Room first."
      );

      return;

    }


    const updated = {
      ...timetable
    };


    Object.entries(
      updated
    ).forEach(
      ([key, value]) => {

        const cell =
          normalizeCell(
            value
          );


        if (
          hasTimetableEntry(
            cell
          )
        ) {

          updated[key] = {

            ...cell,

            roomNo:
              defaultRoom.trim()

          };

        }

      }
    );


    setTimetable(
      updated
    );

  };


  /* =========================================================
     CLEAR GRID
  ========================================================= */

  const clearGrid = () => {

    if (!canManageForm) {
      return;
    }


    if (
      !window.confirm(
        "Clear current timetable?"
      )
    ) {

      return;

    }


    setTimetable({});

    resetClash();

  };


  /* =========================================================
     COUNTERS
  ========================================================= */

  const lectureCount =
    useMemo(() => {

      return Object.values(
        timetable
      ).filter(
        value =>
          isLectureCell(
            value
          )
      ).length;

    }, [timetable]);


  const lunchCount =
    useMemo(() => {

      return Object.values(
        timetable
      ).filter(
        value =>
          isLunchCell(
            value
          )
      ).length;

    }, [timetable]);


  const activityCount =
    useMemo(() => {

      return Object.values(
        timetable
      ).filter(
        value =>
          isActivityCell(
            value
          )
      ).length;

    }, [timetable]);


  const totalFilledCount =
    lectureCount +
    lunchCount +
    activityCount;


  /* =========================================================
     SAVE
  ========================================================= */

  const handleSave =
    async () => {

      const editing =
        Boolean(editId);


      if (
        editing &&
        !canEdit
      ) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !editing &&
        !canAdd
      ) {

        alert(
          "You do not have Add permission for this page."
        );

        return;

      }


      if (
        !isSuperAdmin &&
        (
          !scopedCollegeId ||
          form.collegeId !==
            scopedCollegeId
        )
      ) {

        alert(
          "You cannot save a timetable for another college."
        );

        return;

      }


      if (
        !form.collegeId ||
        !form.departmentId ||
        !form.branchId ||
        !form.session ||
        !form.schemeValue ||
        !form.section
      ) {

        alert(
          "Please select all academic details."
        );

        return;

      }


      if (!timetableStructure) {

        alert(
          "Timetable structure is not configured."
        );

        return;

      }


      const filledEntries =
        Object.entries(
          timetable
        ).filter(
          ([, value]) =>
            hasTimetableEntry(
              value
            )
        );


      if (
        filledEntries.length ===
        0
      ) {

        alert(
          "Cannot save an empty timetable."
        );

        return;

      }


      /*
       * NO ROOM VALIDATION.
       * ROOM IS OPTIONAL.
       */


      try {

        setSaving(true);

        resetClash();


        const timetableQuery =
          query(
            collection(
              db,
              "timetables"
            ),
            where(
              "collegeId",
              "==",
              form.collegeId
            )
          );


        const snap =
          await getDocs(
            timetableQuery
          );


        const allTimetables =
          snap.docs.map(
            item => ({
              id:
                item.id,
              ...item.data()
            })
          );


        /* =====================================================
           DUPLICATE CLASS TIMETABLE
        ===================================================== */

        const duplicate =
          allTimetables.find(
            record => {

              if (
                editId &&
                record.id ===
                  editId
              ) {

                return false;

              }


              return (

                record.collegeId ===
                  form.collegeId &&

                record.departmentId ===
                  form.departmentId &&

                record.branchId ===
                  form.branchId &&

                sameValue(
                  record.session,
                  form.session
                ) &&

                sameValue(
                  record.schemeValue,
                  form.schemeValue
                ) &&

                sameValue(
                  record.section,
                  form.section
                )

              );

            }
          );


        if (duplicate) {

          alert(
            "Timetable already exists for selected Class / Section."
          );

          return;

        }


        /* =====================================================
           FACULTY / ROOM CONFLICT
        ===================================================== */

        const conflicts = [];


        allTimetables.forEach(
          record => {

            if (
              editId &&
              record.id ===
                editId
            ) {

              return;

            }


            if (
              record.collegeId !==
                form.collegeId
            ) {

              return;

            }


            if (
              !sameValue(
                record.session,
                form.session
              )
            ) {

              return;

            }


            filledEntries.forEach(
              ([
                cellKey,
                rawNewCell
              ]) => {

                const newCell =
                  normalizeCell(
                    rawNewCell
                  );


                const existingRaw =
                  record.timetable?.[
                    cellKey
                  ];


                if (!existingRaw) {

                  return;

                }


                const existingCell =
                  normalizeCell(
                    existingRaw
                  );


                if (
                  !hasTimetableEntry(
                    existingCell
                  )
                ) {

                  return;

                }


                /* =========================================
                   FACULTY CLASH
                   only academic lectures
                ========================================= */

                if (
                  newCell.slotType ===
                    "LECTURE" &&
                  existingCell.slotType ===
                    "LECTURE"
                ) {

                  let facultySame =
                    false;


                  if (
                    newCell.facultyId &&
                    existingCell.facultyId
                  ) {

                    facultySame =
                      newCell.facultyId ===
                      existingCell.facultyId;

                  } else if (
                    newCell.facultyCode &&
                    existingCell.facultyCode
                  ) {

                    facultySame =
                      sameValue(
                        newCell.facultyCode,
                        existingCell.facultyCode
                      );

                  } else if (
                    newCell.facultyName &&
                    existingCell.facultyName
                  ) {

                    facultySame =
                      sameValue(
                        newCell.facultyName,
                        existingCell.facultyName
                      );

                  }


                  if (facultySame) {

                    conflicts.push({

                      type:
                        "Faculty",

                      key:
                        cellKey,

                      value:
                        newCell.facultyName ||
                        newCell.facultyCode,

                      record

                    });

                  }

                }


                /* =========================================
                   ROOM CLASH

                   Only if both have room values.
                ========================================= */

                if (
                  String(
                    newCell.roomNo ||
                    ""
                  ).trim() &&

                  String(
                    existingCell.roomNo ||
                    ""
                  ).trim() &&

                  sameValue(
                    newCell.roomNo,
                    existingCell.roomNo
                  )
                ) {

                  conflicts.push({

                    type:
                      "Room",

                    key:
                      cellKey,

                    value:
                      newCell.roomNo,

                    record

                  });

                }

              }
            );

          }
        );


        if (
          conflicts.length >
          0
        ) {

          setClashedCells(

            uniqueArray(
              conflicts.map(
                item =>
                  item.key
              )
            )

          );


          setClashDetails(
            conflicts
          );


          const first =
            conflicts[0];


          if (
            first.type ===
            "Faculty"
          ) {

            setClashError(

              `Faculty Clash: ${first.value} is already scheduled at ${first.key.replace(
                "_",
                " Period "
              )} for ${first.record.branchName || ""} Section ${first.record.section || ""}.`

            );

          } else {

            setClashError(

              `Room Clash: Room ${first.value} is already occupied at ${first.key.replace(
                "_",
                " Period "
              )} by ${first.record.branchName || ""} Section ${first.record.section || ""}.`

            );

          }


          return;

        }


        /* CLEAN TIMETABLE */

        const cleanTimetable = {};


        filledEntries.forEach(
          ([key, value]) => {

            cleanTimetable[key] =
              normalizeCell(
                value
              );

          }
        );


        const payload = {

          structureId:
            timetableStructure.id,


          collegeId:
            form.collegeId,

          collegeName:
            collegeMap[
              form.collegeId
            ] ||
            "",


          departmentId:
            form.departmentId,

          departmentName:
            departmentMap[
              form.departmentId
            ] ||
            "",


          branchId:
            form.branchId,

          branchName:
            branchMap[
              form.branchId
            ] ||
            "",


          session:
            form.session,

          schemeType,

          schemeValue:
            form.schemeValue,

          section:
            form.section,


          defaultRoom:
            defaultRoom ||
            "",


          customActivities:
            customActivities,


          timetable:
            cleanTimetable,


          updatedAt:
            serverTimestamp()

        };


        if (editId) {

          await updateDoc(

            doc(
              db,
              "timetables",
              editId
            ),

            payload

          );

        } else {

          await addDoc(

            collection(
              db,
              "timetables"
            ),

            {

              ...payload,

              createdAt:
                serverTimestamp()

            }

          );

        }


        alert(
          editId
            ? "Timetable updated successfully."
            : "Timetable saved successfully."
        );


        setTimetable({});

        setEditId(null);

        setDefaultRoom("");

        resetClash();


        await fetchSavedTimetables();

      } catch (error) {

        console.error(
          "Save Error:",
          error
        );


        alert(
          error.message ||
          "Unable to save timetable."
        );

      } finally {

        setSaving(false);

      }

    };


  /* =========================================================
     EDIT
  ========================================================= */

  const handleEdit =
    async record => {

      if (!canEdit) {

        alert(
          "You do not have Edit permission for this page."
        );

        return;

      }


      if (
        !isSuperAdmin &&
        record.collegeId !==
          scopedCollegeId
      ) {

        alert(
          "You cannot edit a timetable from another college."
        );

        return;

      }


      try {

        setEditId(
          record.id
        );


        setDepartments(

          isSuperAdmin
            ? allDepartments.filter(
                item =>
                  item.collegeId ===
                  record.collegeId
              )
            : allDepartments

        );


        const department =
          allDepartments.find(
            item =>
              item.id ===
              record.departmentId
          );


        const loadedSchemeType =
          department?.schemeType ||
          record.schemeType ||
          "";


        setSchemeType(
          loadedSchemeType
        );


        setSchemeValues(

          Array.isArray(
            department?.schemeValues
          )
            ? department.schemeValues
            : []

        );


        setBranches(

          allBranches.filter(
            item =>
              item.departmentId ===
              record.departmentId
          )

        );


        const docs =
          await loadSessions(
            record.branchId
          );


        const loadedSections =
          await loadSections(

            record.session,

            record.schemeValue,

            docs,

            record.branchId,

            loadedSchemeType

          );


        if (
          record.section &&
          !loadedSections.some(
            section =>
              sameValue(
                section,
                record.section
              )
          )
        ) {

          setSections(
            prev =>
              uniqueArray([
                ...prev,
                record.section
              ])
          );

        }


        setForm({

          collegeId:
            record.collegeId,

          departmentId:
            record.departmentId,

          branchId:
            record.branchId,

          session:
            record.session,

          schemeValue:
            record.schemeValue,

          section:
            record.section

        });


        const converted = {};


        Object.entries(
          record.timetable ||
          {}
        ).forEach(
          ([key, value]) => {

            converted[key] =
              normalizeCell(
                value
              );

          }
        );


        setTimetable(
          converted
        );


        setDefaultRoom(
          record.defaultRoom ||
          record.room ||
          ""
        );


        if (
          Array.isArray(
            record.customActivities
          )
        ) {

          setCustomActivities(
            prev =>
              uniqueArray([
                ...prev,
                ...record.customActivities
              ])
          );

        }


        resetClash();


        window.scrollTo({
          top: 0,
          behavior: "smooth"
        });

      } catch (error) {

        console.error(
          "Edit Error:",
          error
        );


        alert(
          "Unable to load timetable."
        );

      }

    };


  /* =========================================================
     DELETE
  ========================================================= */

  const handleDelete =
    async record => {

      if (!canDelete) {

        alert(
          "You do not have Delete permission for this page."
        );

        return;

      }


      if (
        !isSuperAdmin &&
        record?.collegeId !==
          scopedCollegeId
      ) {

        alert(
          "You cannot delete a timetable from another college."
        );

        return;

      }


      if (
        !window.confirm(
          "Delete this timetable permanently?"
        )
      ) {

        return;

      }


      try {

        await deleteDoc(

          doc(
            db,
            "timetables",
            record.id
          )

        );


        await fetchSavedTimetables();


        alert(
          "Timetable deleted successfully."
        );

      } catch (error) {

        console.error(
          "Delete Error:",
          error
        );


        alert(
          "Unable to delete timetable."
        );

      }

    };


  /* =========================================================
     RECORD META
  ========================================================= */

  const getRecordMeta =
    record => {

      const cells =
        Object.values(
          record.timetable ||
          {}
        ).map(
          value =>
            normalizeCell(
              value
            )
        );


      const lectures =
        cells.filter(
          cell =>
            isLectureCell(
              cell
            )
        );


      const lunches =
        cells.filter(
          cell =>
            cell.slotType ===
            "LUNCH"
        );


      const activities =
        cells.filter(
          cell =>
            cell.slotType ===
            "ACTIVITY"
        );


      return {

        lectures:
          lectures.length,


        lunches:
          lunches.length,


        activities:
          activities.length,


        faculty:
          uniqueArray(

            lectures.map(
              cell =>
                cell.facultyName
            )

          ),


        rooms:
          uniqueArray(

            cells.map(
              cell =>
                cell.roomNo
            )

          ),


        subjects:
          uniqueArray(

            lectures.map(
              cell =>
                `${cell.subjectCode} ${cell.subjectName}`
            )

          ),


        activityNames:
          uniqueArray(

            activities.map(
              cell =>
                cell.activityName
            )

          )

      };

    };


  /* =========================================================
     TIMESTAMP
  ========================================================= */

  const timestampToMillis =
    value => {

      if (!value) {

        return 0;

      }


      if (
        typeof value.toMillis ===
        "function"
      ) {

        return value.toMillis();

      }


      if (
        value.seconds
      ) {

        return (
          value.seconds *
          1000
        );

      }


      const date =
        new Date(
          value
        );


      return Number.isNaN(
        date.getTime()
      )
        ? 0
        : date.getTime();

    };


  /* =========================================================
     FILTER SAVED RECORDS
  ========================================================= */

  const filteredRecords =
    useMemo(() => {

      const text =
        normalize(
          recordSearch
        );


      let list =
        records.filter(
          record => {

            if (
              !isSuperAdmin &&
              record.collegeId !==
                scopedCollegeId
            ) {

              return false;

            }


            if (!text) {

              return true;

            }


            const meta =
              getRecordMeta(
                record
              );


            return [

              record.collegeName,

              record.departmentName,

              record.branchName,

              record.session,

              record.schemeValue,

              record.section,

              ...meta.subjects,

              ...meta.activityNames,

              ...meta.faculty,

              ...meta.rooms

            ]
              .join(" ")
              .toLowerCase()
              .includes(
                text
              );

          }
        );


      list = [
        ...list
      ];


      if (
        recordSort ===
        "NEWEST"
      ) {

        list.sort(
          (a, b) =>

            timestampToMillis(
              b.updatedAt ||
              b.createdAt
            ) -

            timestampToMillis(
              a.updatedAt ||
              a.createdAt
            )
        );

      }


      if (
        recordSort ===
        "COLLEGE"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.collegeName ||
              ""
            ).localeCompare(
              String(
                b.collegeName ||
                ""
              )
            )
        );

      }


      if (
        recordSort ===
        "BRANCH"
      ) {

        list.sort(
          (a, b) =>
            String(
              a.branchName ||
              ""
            ).localeCompare(
              String(
                b.branchName ||
                ""
              )
            )
        );

      }


      if (
        recordSort ===
        "SESSION"
      ) {

        list.sort(
          (a, b) =>
            String(
              b.session ||
              ""
            ).localeCompare(
              String(
                a.session ||
                ""
              )
            )
        );

      }


      return list;

    }, [
      records,
      recordSearch,
      recordSort,
      isSuperAdmin,
      scopedCollegeId
    ]);


  /* =========================================================
     EXPORT
  ========================================================= */

  const exportTimetables = () => {

    if (!canExport) {

      alert(
        "You do not have Export permission for this page."
      );

      return;

    }


    if (
      filteredRecords.length ===
      0
    ) {

      alert(
        "No timetable data available."
      );

      return;

    }


    let html = `

      <table border="1">

        <thead>

          <tr>

            <th>College</th>
            <th>Department</th>
            <th>Branch</th>
            <th>Session</th>
            <th>Scheme</th>
            <th>Section</th>

            <th>Day</th>
            <th>Period</th>
            <th>Time</th>

            <th>Slot Type</th>
            <th>Activity</th>

            <th>Subject Code</th>
            <th>Subject Name</th>

            <th>Faculty Code</th>
            <th>Faculty Name</th>

            <th>Room Number</th>

          </tr>

        </thead>

        <tbody>

    `;


    filteredRecords.forEach(
      record => {

        const structure =
          structures.find(
            item =>
              item.id ===
              record.structureId
          );


        Object.entries(
          record.timetable ||
          {}
        ).forEach(
          ([key, value]) => {

            const cell =
              normalizeCell(
                value
              );


            if (
              !hasTimetableEntry(
                cell
              )
            ) {

              return;

            }


            const last =
              key.lastIndexOf(
                "_"
              );


            const day =
              last >= 0
                ? key.substring(
                    0,
                    last
                  )
                : key;


            const period =
              last >= 0
                ? key.substring(
                    last + 1
                  )
                : "";


            const periodConfig =
              structure?.periods?.find(
                item =>
                  String(
                    item.period
                  ) ===
                  String(
                    period
                  )
              );


            const timing =
              periodConfig
                ? `${periodConfig.from || ""}-${periodConfig.to || ""}`
                : "";


            html += `

              <tr>

                <td>${record.collegeName || ""}</td>

                <td>${record.departmentName || ""}</td>

                <td>${record.branchName || ""}</td>

                <td>${record.session || ""}</td>

                <td>${record.schemeType || ""} ${record.schemeValue || ""}</td>

                <td>${record.section || ""}</td>

                <td>${day}</td>

                <td>${period}</td>

                <td>${timing}</td>

                <td>${cell.slotType}</td>

                <td>${
                  cell.slotType ===
                    "LUNCH" ||
                  cell.slotType ===
                    "ACTIVITY"
                    ? cell.activityName || ""
                    : ""
                }</td>

                <td>${
                  cell.slotType ===
                  "LECTURE"
                    ? cell.subjectCode || ""
                    : ""
                }</td>

                <td>${
                  cell.slotType ===
                  "LECTURE"
                    ? cell.subjectName || ""
                    : ""
                }</td>

                <td>${
                  cell.slotType ===
                  "LECTURE"
                    ? cell.facultyCode || ""
                    : ""
                }</td>

                <td>${
                  cell.slotType ===
                  "LECTURE"
                    ? cell.facultyName || ""
                    : ""
                }</td>

                <td>${cell.roomNo || ""}</td>

              </tr>

            `;

          }
        );

      }
    );


    html += `

        </tbody>

      </table>

    `;


    const blob =
      new Blob(
        [html],
        {
          type:
            "application/vnd.ms-excel"
        }
      );


    const url =
      URL.createObjectURL(
        blob
      );


    const link =
      document.createElement(
        "a"
      );


    link.href =
      url;


    link.download =
      "Timetable_Report.xls";


    link.click();


    URL.revokeObjectURL(
      url
    );

  };


  /* =========================================================
     ESCAPE HTML
  ========================================================= */

  const escapeHtml = value => {

    return String(
      value ??
      ""
    )
      .replace(
        /&/g,
        "&amp;"
      )
      .replace(
        /</g,
        "&lt;"
      )
      .replace(
        />/g,
        "&gt;"
      )
      .replace(
        /"/g,
        "&quot;"
      )
      .replace(
        /'/g,
        "&#039;"
      );

  };


  /* =========================================================
     VIEW / PRINT
  ========================================================= */

  const viewSavedTimetable =
    record => {

      if (!canPrint) {

        alert(
          "You do not have Print permission for this page."
        );

        return;

      }


      if (
        !isSuperAdmin &&
        record?.collegeId !==
          scopedCollegeId
      ) {

        alert(
          "You cannot print a timetable from another college."
        );

        return;

      }


      const structure =
        structures.find(
          item =>
            item.id ===
            record.structureId
        );


      if (!structure) {

        alert(
          "Timetable structure missing."
        );

        return;

      }


      const html = `

        <html>

        <head>

          <title>
            Timetable
          </title>

          <style>

            @page {
              size: A4 landscape;
              margin: 10mm;
            }

            body {
              font-family: Arial, sans-serif;
            }

            h2,
            h3,
            p {
              text-align: center;
              margin: 5px 0;
            }

            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 18px;
            }

            th,
            td {
              border: 1px solid #333;
              padding: 7px;
              text-align: center;
              vertical-align: middle;
              font-size: 10px;
            }

            th {
              background: #f0f3f6;
            }

            .subject {
              font-weight: bold;
              font-size: 11px;
            }

            .faculty {
              margin-top: 4px;
            }

            .room {
              margin-top: 4px;
              font-weight: bold;
            }

            .lunch {
              background: #fff4d4;
              font-size: 14px;
              font-weight: bold;
            }

            .activity {
              background: #edf7ff;
              font-size: 12px;
              font-weight: bold;
            }

          </style>

        </head>


        <body>

          <h2>
            ${escapeHtml(
              record.collegeName
            )}
          </h2>


          <h3>

            ${escapeHtml(
              record.departmentName
            )}

            -

            ${escapeHtml(
              record.branchName
            )}

          </h3>


          <p>

            Session:

            <b>
              ${escapeHtml(
                record.session
              )}
            </b>

            &nbsp; | &nbsp;

            ${
              record.schemeType ===
              "year"
                ? "Year"
                : "Semester"
            }:

            <b>
              ${escapeHtml(
                record.schemeValue
              )}
            </b>

            &nbsp; | &nbsp;

            Section:

            <b>
              ${escapeHtml(
                record.section
              )}
            </b>

          </p>


          <table>

            <thead>

              <tr>

                <th>
                  Day
                </th>


                ${structure.periods
                  .map(
                    period => `

                      <th>

                        P${escapeHtml(
                          period.period
                        )}

                        <br/>

                        ${escapeHtml(
                          period.from
                        )}

                        -

                        ${escapeHtml(
                          period.to
                        )}

                      </th>

                    `
                  )
                  .join("")}

              </tr>

            </thead>


            <tbody>


              ${structure.workingDays
                .map(
                  day => `

                    <tr>

                      <td>

                        <b>
                          ${escapeHtml(
                            day
                          )}
                        </b>

                      </td>


                      ${structure.periods
                        .map(
                          period => {

                            const cell =
                              normalizeCell(

                                record.timetable?.[
                                  `${day}_${period.period}`
                                ]

                              );


                            if (
                              !hasTimetableEntry(
                                cell
                              )
                            ) {

                              return "<td>-</td>";

                            }


                            if (
                              cell.slotType ===
                              "LUNCH"
                            ) {

                              return `

                                <td class="lunch">

                                  LUNCH

                                  ${
                                    cell.roomNo
                                      ? `
                                        <div class="room">
                                          Room: ${escapeHtml(cell.roomNo)}
                                        </div>
                                      `
                                      : ""
                                  }

                                </td>

                              `;

                            }


                            if (
                              cell.slotType ===
                              "ACTIVITY"
                            ) {

                              return `

                                <td class="activity">

                                  ${escapeHtml(
                                    cell.activityName
                                  )}

                                  ${
                                    cell.roomNo
                                      ? `
                                        <div class="room">
                                          Room: ${escapeHtml(cell.roomNo)}
                                        </div>
                                      `
                                      : ""
                                  }

                                </td>

                              `;

                            }


                            return `

                              <td>

                                <div class="subject">

                                  ${escapeHtml(
                                    cell.subjectName
                                  )}

                                </div>

                                <div>

                                  (${escapeHtml(
                                    cell.subjectCode
                                  )})

                                </div>

                                <div class="faculty">

                                  Faculty:

                                  ${escapeHtml(
                                    cell.facultyName ||
                                    "-"
                                  )}

                                </div>

                                ${
                                  cell.roomNo
                                    ? `
                                      <div class="room">
                                        Room: ${escapeHtml(cell.roomNo)}
                                      </div>
                                    `
                                    : ""
                                }

                              </td>

                            `;

                          }
                        )
                        .join("")}

                    </tr>

                  `
                )
                .join("")}

            </tbody>

          </table>

        </body>

        </html>

      `;


      const win =
        window.open(
          "",
          "_blank"
        );


      if (!win) {

        alert(
          "Please allow popup to print timetable."
        );

        return;

      }


      win.document.write(
        html
      );


      win.document.close();


      win.focus();


      setTimeout(
        () =>
          win.print(),
        300
      );

    };


  /* =========================================================
     CURRENT COLLEGE NAME
  ========================================================= */

  const currentCollegeName =
    isSuperAdmin
      ? "All Colleges"
      : (
          collegeMap[
            scopedCollegeId
          ] ||
          currentERPUser?.collegeName ||
          "-"
        );


  /* =========================================================
     LOADING
  ========================================================= */

  if (
    permissionLoading ||
    currentUserLoading
  ) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Time Table Creation
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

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

    );

  }


  /* =========================================================
     VIEW DENIED
  ========================================================= */

  if (!canView) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Time Table Creation
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="card">

            <div className="card-header">
              <div className="card-title">
                <u>Access Restricted</u>
              </div>
            </div>

            <div className="card-body">

              <div className="alert alert-danger">
                You do not have View permission for this page.
              </div>

              <small className="d-block">
                Active Role:{" "}
                <strong>
                  {activeRole || "-"}
                </strong>
              </small>

              <small className="d-block">
                Page:{" "}
                <strong>
                  {pagePath || "-"}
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


  /* =========================================================
     UI
  ========================================================= */

  return (

    <div className="container-fluid">


      <style>

        {`

          .tt-page {
            font-size: 13px;
            color: #26364a;
          }

          .tt-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #ffffff;
            box-shadow: 0 3px 12px rgba(36, 56, 87, .05);
          }

          .tt-card-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }

          .tt-title {
            color: #18283e;
            font-size: 15px;
            font-weight: 700;
          }

          .tt-subtitle {
            color: #718096;
            font-size: 11px;
            margin-top: 3px;
          }

          .tt-label {
            display: block;
            font-size: 12px;
            color: #34455d;
            font-weight: 600;
            margin-bottom: 5px;
          }

          .tt-control {
            min-height: 39px;
            border-color: #ccd8e6;
            font-size: 13px;
          }

          .tt-toolbar {
            background: #f7faff;
            border: 1px solid #e0e8f1;
            padding: 12px;
          }

          .tt-summary-chip {
            display: inline-block;
            padding: 4px 7px;
            margin: 2px;
            font-size: 10px;
            border: 1px solid #d8e4ee;
            background: #f4f8fc;
            color: #49657d;
            border-radius: 3px;
          }

          .tt-lunch-chip {
            background: #fff6dc;
            border-color: #ead79e;
            color: #76571b;
          }

          .tt-activity-chip {
            background: #eef7ff;
            border-color: #cee3f3;
            color: #3c6684;
          }

          .mapped-subject-wrapper {
            background: #fbfdff;
            border: 1px solid #e1e8f0;
            padding: 10px;
          }

          .mapped-subject-chip {
            display: inline-block;
            margin: 3px;
            padding: 6px 8px;
            background: #eef7ff;
            border: 1px solid #cde2f2;
            color: #315d7c;
            font-size: 11px;
            border-radius: 4px;
          }

          .activity-option-chip {
            display: inline-flex;
            align-items: center;
            margin: 3px;
            padding: 5px 8px;
            background: #fff8e9;
            border: 1px solid #e9d8af;
            color: #755a24;
            border-radius: 4px;
            font-size: 11px;
          }

          .activity-remove {
            margin-left: 7px;
            border: 0;
            background: transparent;
            color: #a34e4e;
            font-weight: bold;
            padding: 0;
          }

          .timetable-table {
            min-width: 1250px;
            margin-bottom: 0;
          }

          .timetable-table thead th {
            background: #f5f8fc;
            color: #24364e;
            text-align: center;
            vertical-align: middle;
            font-size: 11px;
            white-space: nowrap;
          }

          .timetable-table tbody td {
            vertical-align: top;
          }

          .timetable-day {
            width: 100px;
            min-width: 100px;
            background: #fafcff;
            font-weight: 700;
            text-align: center;
            vertical-align: middle !important;
          }

          .lecture-cell {
            min-width: 265px;
            width: 265px;
            padding: 8px !important;
            background: #fff;
          }

          .lecture-cell-clash {
            background: #fff0f0 !important;
            box-shadow: inset 0 0 0 2px #edbcbc;
          }

          .lecture-cell-lunch {
            background: #fffaf0 !important;
          }

          .lecture-cell-activity {
            background: #f8fcff !important;
          }

          .lecture-room {
            font-size: 11px;
            min-height: 34px;
            margin-bottom: 6px;
          }

          .lecture-info {
            margin-top: 6px;
            background: #f6faff;
            border: 1px solid #dce9f4;
            padding: 6px;
            font-size: 10px;
            line-height: 1.5;
          }

          .lecture-subject-name {
            color: #23435e;
            font-weight: 700;
          }

          .lecture-faculty {
            color: #53718a;
          }

          .lecture-room-info {
            color: #7c5c1e;
            font-weight: 600;
          }

          .special-slot-info {
            margin-top: 6px;
            padding: 9px;
            text-align: center;
            font-weight: 700;
          }

          .lunch-slot-info {
            background: #fff5d9;
            border: 1px solid #ecd79f;
            color: #745516;
          }

          .activity-slot-info {
            background: #edf7ff;
            border: 1px solid #cee3f2;
            color: #345f7d;
          }

          .soft-save {
            background: #edf9f1;
            border: 1px solid #bfdfca;
            color: #34734b;
          }

          .soft-save:hover {
            background: #e1f5e8;
            color: #2a603d;
          }

          .soft-reset {
            background: #f3f6f9;
            border: 1px solid #d4dee8;
            color: #53657b;
          }

          .soft-export {
            background: #eef8f2;
            border: 1px solid #c4dfce;
            color: #397353;
          }

          .soft-edit {
            background: #fff7e8;
            border: 1px solid #ead5a8;
            color: #80601d;
          }

          .soft-danger {
            background: #fff1f1;
            border: 1px solid #ecc9c9;
            color: #964242;
          }

          .soft-view {
            background: #eef6fd;
            border: 1px solid #c9deef;
            color: #365f7d;
          }

          .soft-info {
            background: #f0f7fd;
            border: 1px solid #d1e4f2;
            color: #466a84;
          }

          .saved-table thead th {
            background: #f5f8fc;
            color: #273a51;
            font-size: 12px;
            vertical-align: middle;
            white-space: nowrap;
          }

          .saved-table tbody td {
            vertical-align: middle;
            font-size: 12px;
          }

          .mini-chip {
            display: inline-block;
            padding: 3px 6px;
            margin: 2px;
            font-size: 10px;
            border-radius: 3px;
            background: #f2f7fb;
            border: 1px solid #dae6ef;
            color: #49657c;
          }

          .room-chip {
            background: #fff8e9;
            border-color: #ead9b6;
            color: #805f25;
          }

          .tt-warning {
            background: #fff9e9;
            border: 1px solid #eedaa8;
            color: #74571f;
            padding: 11px;
          }

          .tt-error {
            background: #fff1f1;
            border: 1px solid #edc8c8;
            color: #963e3e;
            padding: 11px;
          }

          .empty-message {
            text-align: center;
            padding: 25px !important;
            color: #748397;
          }


          /* =====================================================
             SEARCHABLE DROPDOWN BUTTON
          ===================================================== */

          .tt-search-select {
            width: 100%;
            min-height: 38px;
            background: #ffffff;
            border: 1px solid #cbd9e6;
            color: #28445e;
            display: flex;
            align-items: center;
            justify-content: space-between;
            text-align: left;
            padding: 7px 10px;
            font-size: 11px;
            cursor: pointer;
            transition: all .15s ease;
          }

          .tt-search-select:hover {
            background: #f7fbff;
            border-color: #adc9df;
          }

          .tt-search-select:disabled {
            cursor: not-allowed;
            background: #f5f7f9;
            color: #8996a5;
          }

          .tt-search-select-open {
            border-color: #82afd0;
            box-shadow: 0 0 0 2px rgba(130, 175, 208, .12);
          }

          .tt-search-select-text {
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
            padding-right: 8px;
            flex: 1;
          }

          .tt-search-select-arrow {
            color: #58728a;
            font-size: 8px;
            flex-shrink: 0;
          }


          /* =====================================================
             DROPDOWN POPUP
          ===================================================== */

          .tt-search-dropdown {
            position: fixed;
            z-index: 999999;
            background: #ffffff;
            border: 1px solid #cfdce8;
            box-shadow: 0 12px 35px rgba(34, 53, 78, .18);
            border-radius: 6px;
            overflow: hidden;
          }


          /* SEARCH */

          .tt-search-dropdown-header {
            background: #f7faff;
            border-bottom: 1px solid #dfe8f0;
            padding: 10px;
          }

          .tt-dropdown-search-wrapper {
            display: flex;
            align-items: center;
            position: relative;
          }

          .tt-dropdown-search-icon {
            position: absolute;
            left: 11px;
            font-size: 12px;
            pointer-events: none;
          }

          .tt-dropdown-search-input {
            width: 100%;
            height: 38px;
            border: 1px solid #cbd9e6;
            padding: 7px 36px 7px 35px;
            outline: none;
            font-size: 12px;
            color: #26394f;
            background: #ffffff;
          }

          .tt-dropdown-search-input:focus {
            border-color: #91b8d6;
            box-shadow: 0 0 0 2px rgba(145, 184, 214, .12);
          }

          .tt-dropdown-clear-search {
            position: absolute;
            right: 9px;
            top: 5px;
            width: 28px;
            height: 28px;
            border: 0;
            background: transparent;
            color: #8190a1;
            font-size: 18px;
          }


          /* =====================================================
             LIMITED DROPDOWN HEIGHT
          ===================================================== */

          .tt-search-dropdown-body {
            max-height: 285px;
            overflow-y: auto;
            overflow-x: hidden;
            overscroll-behavior: contain;
          }


          /* GROUP */

          .tt-dropdown-group {
            background: #f4f7fa;
            border-top: 1px solid #e3eaf1;
            border-bottom: 1px solid #e3eaf1;
            padding: 7px 11px;
            font-size: 10px;
            font-weight: 700;
            color: #53667c;
            text-transform: uppercase;
            letter-spacing: .3px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }

          .tt-dropdown-count {
            min-width: 24px;
            padding: 2px 6px;
            text-align: center;
            background: #e9f1f7;
            border: 1px solid #d5e2ec;
            color: #58748c;
            border-radius: 10px;
            font-size: 9px;
          }


          /* OPTION */

          .tt-dropdown-option {
            width: 100%;
            border: 0;
            border-bottom: 1px solid #edf1f5;
            background: #ffffff;
            text-align: left;
            padding: 9px 11px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            color: #26394e;
            cursor: pointer;
          }

          .tt-dropdown-option:hover {
            background: #f5faff;
          }

          .tt-dropdown-option-selected {
            background: #eef8f2 !important;
          }

          .tt-option-content {
            min-width: 0;
            flex: 1;
          }

          .tt-option-main {
            font-size: 11px;
            color: #22374c;
          }

          .tt-option-main strong {
            color: #173b58;
          }

          .tt-option-extra {
            color: #738296;
            font-size: 10px;
            margin-top: 3px;
          }

          .tt-option-details {
            display: flex;
            flex-wrap: wrap;
            gap: 5px 15px;
            margin-top: 4px;
            font-size: 10px;
          }

          .tt-option-faculty {
            color: #4e718b;
          }

          .tt-option-room {
            color: #816228;
          }

          .tt-option-check {
            flex-shrink: 0;
            margin-left: 10px;
            width: 21px;
            height: 21px;
            text-align: center;
            line-height: 19px;
            border-radius: 50%;
            background: #e2f4e9;
            border: 1px solid #b9dec7;
            color: #34734b;
            font-weight: 700;
          }

          .tt-dropdown-no-result {
            padding: 24px 15px;
            text-align: center;
            color: #768699;
            font-size: 11px;
          }

          .tt-search-dropdown-footer {
            min-height: 31px;
            padding: 7px 10px;
            background: #fafcff;
            border-top: 1px solid #e1e8f0;
            display: flex;
            justify-content: space-between;
            color: #7a8899;
            font-size: 9px;
          }


          .saved-table {
            min-width: 1380px;
          }

          .tt-card-header > .d-flex {
            gap: 8px;
          }


          @media (max-width: 767.98px) {

            .tt-card-header {
              padding: 12px;
            }

            .tt-card-header > .d-flex {
              align-items: flex-start !important;
              flex-direction: column;
            }

            .tt-toolbar {
              padding: 10px;
            }

            .tt-toolbar .btn,
            .tt-card-header .btn {
              width: 100%;
              white-space: normal;
            }

            .tt-search-dropdown {
              max-height: calc(100dvh - 20px);
            }

            .tt-search-dropdown-body {
              max-height: calc(100dvh - 145px);
            }

            .tt-search-dropdown-footer {
              position: sticky;
              bottom: 0;
              z-index: 3;
            }

            .lecture-cell {
              min-width: 235px;
              width: 235px;
            }

            .timetable-table {
              min-width: 1180px;
            }

          }

        `}

      </style>


      <div className="tt-page">


        {/* =====================================================
            HEADER
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Subject Hub
            </li>

            <li className="breadcrumb-item active">
              Time Table Creation
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {!isSuperAdmin &&
            scopedCollegeId && (

            <div className="alert alert-info">

              Showing timetable data only for{" "}

              <strong>
                {currentCollegeName}
              </strong>
              .

            </div>

          )}


          {scopeError && (

            <div className="alert alert-danger">

              {scopeError}

            </div>

          )}


          {/* =====================================================
              ACADEMIC FILTERS
          ===================================================== */}

          <div className="card tt-card mb-3">


            <div className="tt-card-header">

              <div className="d-flex justify-content-between align-items-center">

                <div>

                  <div className="tt-title">

                    {editId
                      ? "Edit Timetable"
                      : "Create Timetable"
                    }

                  </div>


                  <div className="tt-subtitle">

                    Create subject, faculty, activities and optional room schedule.

                  </div>

                </div>


                <div className="d-flex flex-wrap align-items-center">

                  <span className="badge badge-primary me-2 mb-1">
                    Role: {activeRole || "-"}
                  </span>

                  {editId && (

                    <span
                      style={{
                        padding: "5px 8px",
                        background: "#fff6e3",
                        border: "1px solid #ead39d",
                        color: "#765719",
                        fontSize: "11px"
                      }}
                    >
                      Editing Existing Timetable
                    </span>

                  )}

                </div>

              </div>

            </div>


            <div className="card-body">

              {!canAdd &&
                !editId &&
                canEdit && (

                <div className="alert alert-info">

                  Add permission is disabled. Use Edit from Saved Timetables to modify an existing timetable.

                </div>

              )}


              {!canAdd &&
                !canEdit && (

                <div className="alert alert-warning">

                  This role has view-only access to timetable creation.

                </div>

              )}


              <div className="row">


                {/* COLLEGE */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">
                    College
                  </label>

                  {isSuperAdmin ? (

                    <select
                      className="form-control tt-control"
                      name="collegeId"
                      value={form.collegeId}
                      disabled={!canManageForm}
                      onChange={handleChange}
                    >

                      <option value="">
                        Select College
                      </option>

                      {colleges.map(
                        item => (

                          <option
                            key={item.id}
                            value={item.id}
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  ) : (

                    <input
                      type="text"
                      className="form-control tt-control"
                      value={currentCollegeName}
                      readOnly
                    />

                  )}

                </div>


                {/* DEPARTMENT */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">
                    Department
                  </label>

                  <select
                    className="form-control tt-control"
                    name="departmentId"
                    value={form.departmentId}
                    disabled={
                      !canManageForm ||
                      !form.collegeId
                    }
                    onChange={handleChange}
                  >

                    <option value="">
                      Select Department
                    </option>

                    {departments.map(
                      item => (

                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* BRANCH */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">
                    Branch
                  </label>

                  <select
                    className="form-control tt-control"
                    name="branchId"
                    value={form.branchId}
                    disabled={
                      !canManageForm ||
                      !form.departmentId
                    }
                    onChange={handleChange}
                  >

                    <option value="">
                      Select Branch
                    </option>

                    {branches.map(
                      item => (

                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* SESSION */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">
                    Session
                  </label>

                  <select
                    className="form-control tt-control"
                    name="session"
                    value={form.session}
                    disabled={
                      !canManageForm ||
                      !form.branchId
                    }
                    onChange={handleChange}
                  >

                    <option value="">
                      Select Session
                    </option>

                    {sessions.map(
                      (
                        item,
                        index
                      ) => (

                        <option
                          key={index}
                          value={item}
                        >
                          {item}
                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* SEMESTER / YEAR */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">

                    {schemeType ===
                    "year"
                      ? "Year"
                      : "Semester"
                    }

                  </label>

                  <select
                    className="form-control tt-control"
                    name="schemeValue"
                    value={form.schemeValue}
                    disabled={
                      !canManageForm ||
                      !form.session
                    }
                    onChange={handleChange}
                  >

                    <option value="">

                      Select{" "}

                      {schemeType ===
                      "year"
                        ? "Year"
                        : "Semester"
                      }

                    </option>


                    {schemeValues.map(
                      (
                        item,
                        index
                      ) => (

                        <option
                          key={index}
                          value={item}
                        >
                          {item}
                        </option>

                      )
                    )}

                  </select>

                </div>


                {/* SECTION */}

                <div className="col-xl-4 col-lg-4 col-md-6 mb-3">

                  <label className="tt-label">
                    Section
                  </label>

                  <select
                    className="form-control tt-control"
                    name="section"
                    value={form.section}
                    disabled={
                      !canManageForm ||
                      !form.schemeValue
                    }
                    onChange={handleChange}
                  >

                    <option value="">
                      Select Section
                    </option>

                    {sections.map(
                      (
                        item,
                        index
                      ) => (

                        <option
                          key={index}
                          value={item}
                        >
                          {item}
                        </option>

                      )
                    )}

                  </select>

                </div>

              </div>

            </div>

          </div>


          {/* =====================================================
              WEEKLY SCHEDULE
          ===================================================== */}

          <div className="card tt-card mb-3">


            <div className="tt-card-header">

              <div className="d-flex justify-content-between align-items-center flex-wrap">

                <div>

                  <div className="tt-title">
                    Weekly Schedule
                  </div>

                  <div className="tt-subtitle">

                    Searchable lecture/activity selection with optional room numbers.

                  </div>

                </div>


                <div>

                  <span className="tt-summary-chip">
                    Lectures: {lectureCount}
                  </span>

                  <span className="tt-summary-chip tt-lunch-chip">
                    Lunch: {lunchCount}
                  </span>

                  <span className="tt-summary-chip tt-activity-chip">
                    Activities: {activityCount}
                  </span>

                  <span className="tt-summary-chip">
                    Filled: {totalFilledCount}
                  </span>

                </div>

              </div>

            </div>


            <div className="card-body">


              {/* =================================================
                  ADVANCED OPTIONS
              ================================================= */}

              <div className="tt-toolbar mb-3">

                <div className="row align-items-end">


                  {/* DEFAULT ROOM */}

                  <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                    <label className="tt-label">

                      Default Room

                      <span
                        style={{
                          fontWeight: 400,
                          color: "#738196"
                        }}
                      >
                        {" "}(Optional)
                      </span>

                    </label>

                    <input
                      type="text"
                      className="form-control tt-control"
                      placeholder="Example: R-101"
                      value={defaultRoom}
                      disabled={!canManageForm}
                      onChange={e =>
                        setDefaultRoom(
                          e.target.value
                        )
                      }
                    />

                  </div>


                  {/* APPLY ROOM */}

                  <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                    <label className="tt-label">
                      Bulk Room
                    </label>

                    <button
                      type="button"
                      className="btn soft-info w-100"
                      style={{
                        minHeight: "39px"
                      }}
                      disabled={
                        !canManageForm ||
                        !defaultRoom ||
                        totalFilledCount ===
                          0
                      }
                      onClick={
                        applyDefaultRoom
                      }
                    >
                      Apply to Filled Slots
                    </button>

                  </div>


                  {/* ADD ACTIVITY */}

                  <div className="col-xl-4 col-lg-4 col-md-8 mb-2">

                    <label className="tt-label">
                      Add Other Activity / Lecture Type
                    </label>

                    <input
                      type="text"
                      className="form-control tt-control"
                      placeholder="NSS, NCC, Yoga, PDP, Guest Lecture..."
                      value={newActivityName}
                      disabled={!canManageForm}
                      onChange={e =>
                        setNewActivityName(
                          e.target.value
                        )
                      }
                      onKeyDown={e => {

                        if (
                          e.key ===
                          "Enter"
                        ) {

                          e.preventDefault();

                          addCustomActivity();

                        }

                      }}
                    />

                  </div>


                  <div className="col-xl-2 col-lg-2 col-md-4 mb-2">

                    <label className="tt-label">
                      Action
                    </label>

                    <button
                      type="button"
                      className="btn soft-save w-100"
                      style={{
                        minHeight: "39px"
                      }}
                      disabled={!canManageForm}
                      onClick={
                        addCustomActivity
                      }
                    >
                      Add Activity
                    </button>

                  </div>

                </div>


                {customActivities.length >
                  0 && (

                  <div className="mt-2">

                    <label className="tt-label">
                      Custom Activities
                    </label>

                    {customActivities.map(
                      activity => (

                        <span
                          key={activity}
                          className="activity-option-chip"
                        >

                          {activity}

                          <button
                            type="button"
                            className="activity-remove"
                            disabled={!canManageForm}
                            onClick={() =>
                              removeCustomActivity(
                                activity
                              )
                            }
                          >
                            ×
                          </button>

                        </span>

                      )
                    )}

                  </div>

                )}

              </div>


              {/* =================================================
                  SUBJECT MAPPING PREVIEW
              ================================================= */}

              {form.section && (

                <div className="mb-3">

                  <label className="tt-label">
                    Faculty-Mapped Subjects
                  </label>

                  <div className="mapped-subject-wrapper">

                    {lectureOptions.length ===
                      0 ? (

                      <span
                        style={{
                          color: "#738196"
                        }}
                      >
                        No faculty-subject mapping found.
                      </span>

                    ) : (

                      lectureOptions.map(
                        option => (

                          <span
                            key={option.key}
                            className="mapped-subject-chip"
                          >

                            <strong>
                              {option.subjectCode}
                            </strong>

                            {" - "}

                            {option.subjectName}

                            {" | "}

                            <strong>
                              {option.facultyName}
                            </strong>

                          </span>

                        )
                      )

                    )}

                  </div>

                </div>

              )}


              {/* STRUCTURE MISSING */}

              {form.section &&
                !timetableStructure && (

                <div className="tt-warning mb-3">

                  Timetable structure is not configured for this Branch / Session / Semester.

                </div>

              )}


              {/* TIMETABLE EXISTS */}

              {isAlreadyExists &&
                !editId && (

                <div className="tt-warning mb-3">

                  Timetable already exists for this Class and Section. Edit it from Saved Timetables below.

                </div>

              )}


              {/* =================================================
                  TIMETABLE GRID
              ================================================= */}

              {timetableStructure &&
                (!isAlreadyExists ||
                  editId) && (

                <div className="table-responsive">

                  <table className="table table-bordered timetable-table">

                    <thead>

                      <tr>

                        <th>
                          Day
                        </th>

                        {timetableStructure.periods.map(
                          period => (

                            <th
                              key={
                                period.period
                              }
                            >

                              Period {period.period}

                              <br />

                              <span
                                style={{
                                  fontWeight: 400,
                                  color: "#718096"
                                }}
                              >

                                {period.from}

                                {" - "}

                                {period.to}

                              </span>

                            </th>

                          )
                        )}

                      </tr>

                    </thead>


                    <tbody>

                      {timetableStructure.workingDays.map(
                        day => (

                          <tr key={day}>

                            <td className="timetable-day">

                              {day}

                            </td>


                            {timetableStructure.periods.map(
                              period => {

                                const key =
                                  `${day}_${period.period}`;


                                const cell =
                                  normalizeCell(
                                    timetable[key]
                                  );


                                const selectValue =
                                  getOptionKeyForCell(
                                    cell
                                  );


                                const isClashed =
                                  clashedCells.includes(
                                    key
                                  );


                                return (

                                  <td
                                    key={
                                      period.period
                                    }
                                    className={`lecture-cell ${
                                      isClashed
                                        ? "lecture-cell-clash"
                                        : ""
                                    } ${
                                      cell.slotType ===
                                      "LUNCH"
                                        ? "lecture-cell-lunch"
                                        : ""
                                    } ${
                                      cell.slotType ===
                                      "ACTIVITY"
                                        ? "lecture-cell-activity"
                                        : ""
                                    }`}
                                  >


                                    {/* OPTIONAL ROOM */}

                                    <input
                                      type="text"
                                      className="form-control lecture-room"
                                      placeholder="Room No. (Optional)"
                                      value={
                                        cell.roomNo
                                      }
                                      disabled={!canManageForm}
                                      onChange={e =>
                                        handleRoomChange(

                                          day,

                                          period.period,

                                          e.target.value

                                        )
                                      }
                                    />


                                    {/* SEARCHABLE DROPDOWN */}

                                    <SearchableTimetableDropdown

                                      value={
                                        selectValue
                                      }

                                      activityOptions={
                                        activityOptions
                                      }

                                      lectureOptions={
                                        lectureOptions
                                      }

                                      roomNo={
                                        cell.roomNo
                                      }

                                      defaultRoom={
                                        defaultRoom
                                      }

                                      disabled={
                                        !canManageForm
                                      }

                                      onChange={selectedValue =>
                                        handleSlotChange(

                                          day,

                                          period.period,

                                          selectedValue

                                        )
                                      }

                                    />


                                    {/* LUNCH */}

                                    {cell.slotType ===
                                      "LUNCH" && (

                                      <div className="special-slot-info lunch-slot-info">

                                        LUNCH

                                        {cell.roomNo && (

                                          <div
                                            style={{
                                              marginTop: "4px",
                                              fontSize: "10px"
                                            }}
                                          >
                                            Room: {cell.roomNo}
                                          </div>

                                        )}

                                      </div>

                                    )}


                                    {/* ACTIVITY */}

                                    {cell.slotType ===
                                      "ACTIVITY" && (

                                      <div className="special-slot-info activity-slot-info">

                                        {cell.activityName}

                                        {cell.roomNo && (

                                          <div
                                            style={{
                                              marginTop: "4px",
                                              fontSize: "10px"
                                            }}
                                          >
                                            Room: {cell.roomNo}
                                          </div>

                                        )}

                                      </div>

                                    )}


                                    {/* LECTURE */}

                                    {cell.slotType ===
                                      "LECTURE" &&
                                      isLectureCell(
                                        cell
                                      ) && (

                                      <div className="lecture-info">

                                        <div className="lecture-subject-name">

                                          {cell.subjectCode}

                                          {" - "}

                                          {cell.subjectName}

                                        </div>


                                        <div className="lecture-faculty">

                                          Faculty:{" "}

                                          <strong>

                                            {
                                              cell.facultyName ||
                                              "-"
                                            }

                                          </strong>

                                        </div>


                                        {cell.roomNo && (

                                          <div className="lecture-room-info">

                                            Room: {cell.roomNo}

                                          </div>

                                        )}

                                      </div>

                                    )}

                                  </td>

                                );

                              }
                            )}

                          </tr>

                        )
                      )}

                    </tbody>

                  </table>

                </div>

              )}


              {/* CLASH */}

              {clashError && (

                <div className="tt-error mt-3">

                  <strong>
                    Scheduling Conflict:
                  </strong>

                  {" "}

                  {clashError}


                  {clashDetails.length >
                    1 && (

                    <div
                      style={{
                        marginTop: "5px",
                        fontSize: "11px"
                      }}
                    >
                      Total conflicts: {clashDetails.length}
                    </div>

                  )}

                </div>

              )}


              {/* SAVE */}

              {timetableStructure &&
                (!isAlreadyExists ||
                  editId) && (

                <div className="d-flex justify-content-between align-items-center flex-wrap mt-3">

                  <div>

                    <strong>
                      {lectureCount}
                    </strong>

                    {" lecture(s) | "}

                    <strong>
                      {lunchCount}
                    </strong>

                    {" lunch | "}

                    <strong>
                      {activityCount}
                    </strong>

                    {" activity slot(s)"}

                  </div>


                  <div>

                    <button
                      type="button"
                      className="btn soft-danger me-2"
                      disabled={
                        !canManageForm ||
                        totalFilledCount ===
                        0
                      }
                      onClick={
                        clearGrid
                      }
                    >
                      Clear Timetable
                    </button>


                    <button
                      type="button"
                      className="btn soft-save"
                      disabled={
                        !canManageForm ||
                        saving ||
                        totalFilledCount ===
                          0
                      }
                      onClick={
                        handleSave
                      }
                    >

                      {saving
                        ? "Saving..."
                        : editId
                          ? "Update Timetable"
                          : "Save Timetable"
                      }

                    </button>

                  </div>

                </div>

              )}

            </div>

          </div>


          {/* =====================================================
              SAVED TIMETABLES
          ===================================================== */}

          <div className="card tt-card">


            <div className="tt-card-header">

              <div className="d-flex justify-content-between align-items-center">

                <div>

                  <div className="tt-title">
                    Saved Timetables
                  </div>

                  <div className="tt-subtitle">

                    {filteredRecords.length} timetable(s)

                  </div>

                </div>


                {canExport && (

                  <button
                    type="button"
                    className="btn btn-sm soft-export"
                    disabled={
                      filteredRecords.length ===
                      0
                    }
                    onClick={
                      exportTimetables
                    }
                  >
                    Export Filtered Timetables
                  </button>

                )}

              </div>

            </div>


            <div className="card-body">


              {/* SEARCH + SORT */}

              <div className="tt-toolbar mb-3">

                <div className="row align-items-end">


                  <div className="col-xl-7 col-lg-7 col-md-12 mb-2">

                    <label className="tt-label">
                      Search Timetable
                    </label>

                    <input
                      type="text"
                      className="form-control tt-control"
                      placeholder="Search college, branch, session, subject, faculty, activity or room..."
                      value={
                        recordSearch
                      }
                      onChange={e =>
                        setRecordSearch(
                          e.target.value
                        )
                      }
                    />

                  </div>


                  <div className="col-xl-2 col-lg-2 col-md-6 mb-2">

                    <label className="tt-label">
                      Sort
                    </label>

                    <select
                      className="form-control tt-control"
                      value={
                        recordSort
                      }
                      onChange={e =>
                        setRecordSort(
                          e.target.value
                        )
                      }
                    >

                      <option value="NEWEST">
                        Latest
                      </option>

                      <option value="COLLEGE">
                        College
                      </option>

                      <option value="BRANCH">
                        Branch
                      </option>

                      <option value="SESSION">
                        Session
                      </option>

                    </select>

                  </div>


                  {canExport && (

                    <div className="col-xl-3 col-lg-3 col-md-6 mb-2">

                      <label className="tt-label">
                        Export
                      </label>

                      <button
                        type="button"
                        className="btn soft-export w-100"
                        style={{
                          minHeight: "39px"
                        }}
                        disabled={
                          filteredRecords.length ===
                          0
                        }
                        onClick={
                          exportTimetables
                        }
                      >
                        Export Excel
                      </button>

                    </div>

                  )}

                </div>

              </div>


              {/* TABLE */}

              <div className="table-responsive">

                <table className="table table-bordered table-hover saved-table">

                  <thead>

                    <tr>

                      <th>#</th>

                      <th>College</th>

                      <th>Department / Branch</th>

                      <th>Session</th>

                      <th>Sem / Year</th>

                      <th>Section</th>

                      <th>Lectures</th>

                      <th>Lunch</th>

                      <th>Activities</th>

                      <th>Faculty</th>

                      <th>Rooms</th>

                      <th style={{ minWidth: "210px" }}>
                        Actions
                      </th>

                    </tr>

                  </thead>


                  <tbody>

                    {filteredRecords.length ===
                      0 ? (

                      <tr>

                        <td
                          colSpan="12"
                          className="empty-message"
                        >
                          No timetable records found.
                        </td>

                      </tr>

                    ) : (

                      filteredRecords.map(
                        (
                          record,
                          index
                        ) => {

                          const meta =
                            getRecordMeta(
                              record
                            );


                          return (

                            <tr
                              key={
                                record.id
                              }
                            >

                              <td>
                                {index + 1}
                              </td>


                              <td>

                                <strong>

                                  {
                                    record.collegeName ||
                                    "-"
                                  }

                                </strong>

                              </td>


                              <td>

                                <strong>

                                  {
                                    record.departmentName ||
                                    "-"
                                  }

                                </strong>

                                <br />

                                <span
                                  style={{
                                    fontSize: "11px",
                                    color: "#728196"
                                  }}
                                >

                                  {
                                    record.branchName ||
                                    "-"
                                  }

                                </span>

                              </td>


                              <td>
                                {record.session || "-"}
                              </td>


                              <td>

                                {record.schemeType ===
                                "year"
                                  ? "Year"
                                  : "Semester"
                                }

                                {" "}

                                {
                                  record.schemeValue ||
                                  "-"
                                }

                              </td>


                              <td>

                                <span className="mini-chip">

                                  {
                                    record.section ||
                                    "-"
                                  }

                                </span>

                              </td>


                              <td>

                                <strong>
                                  {meta.lectures}
                                </strong>

                              </td>


                              <td>

                                <span className="mini-chip tt-lunch-chip">

                                  {meta.lunches}

                                </span>

                              </td>


                              <td
                                style={{
                                  minWidth: "160px"
                                }}
                              >

                                {meta.activityNames.length ===
                                  0 ? (

                                  "-"

                                ) : (

                                  meta.activityNames.map(
                                    (
                                      activity,
                                      activityIndex
                                    ) => (

                                      <span
                                        key={
                                          activityIndex
                                        }
                                        className="mini-chip tt-activity-chip"
                                      >

                                        {activity}

                                      </span>

                                    )
                                  )

                                )}

                              </td>


                              <td
                                style={{
                                  minWidth: "180px"
                                }}
                              >

                                {meta.faculty.length ===
                                  0 ? (

                                  "-"

                                ) : (

                                  meta.faculty.map(
                                    (
                                      faculty,
                                      facultyIndex
                                    ) => (

                                      <span
                                        key={
                                          facultyIndex
                                        }
                                        className="mini-chip"
                                      >

                                        {faculty}

                                      </span>

                                    )
                                  )

                                )}

                              </td>


                              <td
                                style={{
                                  minWidth: "130px"
                                }}
                              >

                                {meta.rooms.length ===
                                  0 ? (

                                  "-"

                                ) : (

                                  meta.rooms.map(
                                    (
                                      room,
                                      roomIndex
                                    ) => (

                                      <span
                                        key={
                                          roomIndex
                                        }
                                        className="mini-chip room-chip"
                                      >

                                        {room}

                                      </span>

                                    )
                                  )

                                )}

                              </td>


                              <td>

                                <div className="d-flex flex-wrap">

                                  {canEdit && (

                                    <button
                                      type="button"
                                      className="btn btn-sm soft-edit me-1 mb-1"
                                      onClick={() =>
                                        handleEdit(
                                          record
                                        )
                                      }
                                    >
                                      Edit
                                    </button>

                                  )}


                                  {canDelete && (

                                    <button
                                      type="button"
                                      className="btn btn-sm soft-danger me-1 mb-1"
                                      onClick={() =>
                                        handleDelete(
                                          record
                                        )
                                      }
                                    >
                                      Delete
                                    </button>

                                  )}


                                  {canPrint && (

                                    <button
                                      type="button"
                                      className="btn btn-sm soft-view mb-1"
                                      onClick={() =>
                                        viewSavedTimetable(
                                          record
                                        )
                                      }
                                    >
                                      View / Print
                                    </button>

                                  )}


                                  {!canEdit &&
                                    !canDelete &&
                                    !canPrint && (

                                    <span className="text-muted">
                                      No actions available
                                    </span>

                                  )}

                                </div>

                              </td>

                            </tr>

                          );

                        }
                      )

                    )}

                  </tbody>

                </table>

              </div>

            </div>

          </div>

        </div>

      </div>

    </div>

  );

};


export default AdminTimeTableCreationPage;
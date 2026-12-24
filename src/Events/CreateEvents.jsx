import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";

import { db } from "../firebase/firebase";
import { uid, role } from "../Login/AuthUser";

import * as XLSX from "xlsx";


/* =========================================================
   OPPORTUNITY TYPES
========================================================= */

const OPPORTUNITY_TYPES = [

  { value: "event", label: "General Event" },

  { value: "research", label: "Research Opportunity" },

  { value: "internship", label: "Internship" },

  { value: "job_drive", label: "Job Drive" },

  { value: "placement_drive", label: "Placement Drive" },

  { value: "hackathon", label: "Hackathon" },

  { value: "ideathon", label: "Ideathon" },

  { value: "innovation_challenge", label: "Innovation Challenge" },

  { value: "workshop", label: "Workshop" },

  { value: "seminar", label: "Seminar" },

  { value: "webinar", label: "Webinar" },

  { value: "conference", label: "Conference" },

  { value: "training", label: "Training Program" },

  { value: "bootcamp", label: "Bootcamp" },

  { value: "certification", label: "Certification Program" },

  { value: "competition", label: "Competition" },

  { value: "coding_contest", label: "Coding Contest" },

  { value: "quiz", label: "Quiz Competition" },

  { value: "paper_presentation", label: "Paper Presentation" },

  { value: "project_expo", label: "Project Expo" },

  { value: "startup_pitch", label: "Startup Pitch" },

  { value: "entrepreneurship", label: "Entrepreneurship Program" },

  { value: "fellowship", label: "Fellowship" },

  { value: "scholarship", label: "Scholarship" },

  { value: "industrial_visit", label: "Industrial Visit" },

  { value: "sports", label: "Sports Event" },

  { value: "cultural", label: "Cultural Event" },

  { value: "volunteering", label: "Volunteering Opportunity" },

  { value: "alumni_event", label: "Alumni Event" }

];


/* =========================================================
   TYPE-SPECIFIC EVENT FIELDS
========================================================= */

const EVENT_DETAIL_FIELDS = {

  research: [

    {
      key: "researchArea",
      label: "Research Area",
      type: "text"
    },

    {
      key: "researchGuide",
      label: "Research Guide / Mentor",
      type: "text"
    },

    {
      key: "duration",
      label: "Research Duration",
      type: "text"
    },

    {
      key: "publicationOpportunity",
      label: "Publication Opportunity",
      type: "text"
    }

  ],


  internship: [

    {
      key: "companyName",
      label: "Company / Organization",
      type: "text"
    },

    {
      key: "internshipDuration",
      label: "Internship Duration",
      type: "text"
    },

    {
      key: "stipend",
      label: "Stipend",
      type: "text"
    },

    {
      key: "skillsRequired",
      label: "Skills Required",
      type: "textarea"
    }

  ],


  job_drive: [

    {
      key: "companyName",
      label: "Company",
      type: "text"
    },

    {
      key: "jobRole",
      label: "Job Role",
      type: "text"
    },

    {
      key: "ctc",
      label: "CTC / Salary",
      type: "text"
    },

    {
      key: "jobLocation",
      label: "Job Location",
      type: "text"
    },

    {
      key: "selectionRounds",
      label: "Selection Rounds",
      type: "textarea"
    }

  ],


  placement_drive: [

    {
      key: "companyName",
      label: "Company",
      type: "text"
    },

    {
      key: "jobRole",
      label: "Job Role",
      type: "text"
    },

    {
      key: "ctc",
      label: "CTC",
      type: "text"
    },

    {
      key: "jobLocation",
      label: "Job Location",
      type: "text"
    },

    {
      key: "selectionRounds",
      label: "Selection Process",
      type: "textarea"
    }

  ],


  hackathon: [

    {
      key: "theme",
      label: "Hackathon Theme",
      type: "text"
    },

    {
      key: "minTeamSize",
      label: "Minimum Team Size",
      type: "number"
    },

    {
      key: "maxTeamSize",
      label: "Maximum Team Size",
      type: "number"
    },

    {
      key: "prize",
      label: "Prize / Rewards",
      type: "text"
    },

    {
      key: "problemStatementUrl",
      label: "Problem Statement URL",
      type: "url"
    }

  ],


  ideathon: [

    {
      key: "theme",
      label: "Theme",
      type: "text"
    },

    {
      key: "maxTeamSize",
      label: "Maximum Team Size",
      type: "number"
    },

    {
      key: "prize",
      label: "Prize",
      type: "text"
    }

  ],


  innovation_challenge: [

    {
      key: "theme",
      label: "Challenge Theme",
      type: "text"
    },

    {
      key: "problemStatementUrl",
      label: "Problem Statement URL",
      type: "url"
    },

    {
      key: "prize",
      label: "Prize / Grant",
      type: "text"
    }

  ],


  workshop: [

    {
      key: "topic",
      label: "Workshop Topic",
      type: "text"
    },

    {
      key: "speaker",
      label: "Trainer / Speaker",
      type: "text"
    },

    {
      key: "certificate",
      label: "Certificate Details",
      type: "text"
    }

  ],


  seminar: [

    {
      key: "topic",
      label: "Seminar Topic",
      type: "text"
    },

    {
      key: "speaker",
      label: "Speaker",
      type: "text"
    }

  ],


  webinar: [

    {
      key: "topic",
      label: "Webinar Topic",
      type: "text"
    },

    {
      key: "speaker",
      label: "Speaker",
      type: "text"
    },

    {
      key: "meetingPlatform",
      label: "Platform",
      type: "text"
    }

  ],


  conference: [

    {
      key: "conferenceTheme",
      label: "Conference Theme",
      type: "text"
    },

    {
      key: "publicationDetails",
      label: "Publication Details",
      type: "textarea"
    },

    {
      key: "paperSubmissionDeadline",
      label: "Paper Submission Deadline",
      type: "date"
    }

  ],


  training: [

    {
      key: "trainingTopic",
      label: "Training Topic",
      type: "text"
    },

    {
      key: "trainer",
      label: "Trainer",
      type: "text"
    },

    {
      key: "duration",
      label: "Duration",
      type: "text"
    }

  ],


  bootcamp: [

    {
      key: "bootcampTopic",
      label: "Bootcamp Topic",
      type: "text"
    },

    {
      key: "duration",
      label: "Duration",
      type: "text"
    },

    {
      key: "mentor",
      label: "Mentor / Trainer",
      type: "text"
    }

  ],


  certification: [

    {
      key: "certificationName",
      label: "Certification Name",
      type: "text"
    },

    {
      key: "issuingOrganization",
      label: "Issuing Organization",
      type: "text"
    },

    {
      key: "validity",
      label: "Validity",
      type: "text"
    }

  ],


  competition: [

    {
      key: "competitionCategory",
      label: "Competition Category",
      type: "text"
    },

    {
      key: "maxTeamSize",
      label: "Maximum Team Size",
      type: "number"
    },

    {
      key: "prize",
      label: "Prize",
      type: "text"
    },

    {
      key: "rulesUrl",
      label: "Rules URL",
      type: "url"
    }

  ],


  coding_contest: [

    {
      key: "platform",
      label: "Coding Platform",
      type: "text"
    },

    {
      key: "duration",
      label: "Contest Duration",
      type: "text"
    },

    {
      key: "prize",
      label: "Prize",
      type: "text"
    }

  ],


  quiz: [

    {
      key: "quizTopic",
      label: "Quiz Topic",
      type: "text"
    },

    {
      key: "teamSize",
      label: "Team Size",
      type: "number"
    },

    {
      key: "prize",
      label: "Prize",
      type: "text"
    }

  ],


  paper_presentation: [

    {
      key: "theme",
      label: "Presentation Theme",
      type: "text"
    },

    {
      key: "paperDeadline",
      label: "Paper Submission Deadline",
      type: "date"
    },

    {
      key: "publicationDetails",
      label: "Publication Details",
      type: "textarea"
    }

  ],


  project_expo: [

    {
      key: "projectTheme",
      label: "Project Theme",
      type: "text"
    },

    {
      key: "maxTeamSize",
      label: "Maximum Team Size",
      type: "number"
    },

    {
      key: "prize",
      label: "Prize",
      type: "text"
    }

  ],


  startup_pitch: [

    {
      key: "pitchTheme",
      label: "Pitch Theme",
      type: "text"
    },

    {
      key: "fundingOpportunity",
      label: "Funding Opportunity",
      type: "text"
    },

    {
      key: "maxTeamSize",
      label: "Maximum Team Size",
      type: "number"
    }

  ],


  fellowship: [

    {
      key: "fellowshipAmount",
      label: "Fellowship Amount",
      type: "text"
    },

    {
      key: "duration",
      label: "Duration",
      type: "text"
    }

  ],


  scholarship: [

    {
      key: "scholarshipAmount",
      label: "Scholarship Amount",
      type: "text"
    },

    {
      key: "scholarshipCriteria",
      label: "Scholarship Criteria",
      type: "textarea"
    }

  ],


  industrial_visit: [

    {
      key: "companyName",
      label: "Company / Industry",
      type: "text"
    },

    {
      key: "visitLocation",
      label: "Visit Location",
      type: "text"
    },

    {
      key: "availableSeats",
      label: "Available Seats",
      type: "number"
    }

  ],


  sports: [

    {
      key: "sportName",
      label: "Sport / Game",
      type: "text"
    },

    {
      key: "category",
      label: "Category",
      type: "text"
    },

    {
      key: "teamSize",
      label: "Team Size",
      type: "number"
    }

  ],


  cultural: [

    {
      key: "culturalCategory",
      label: "Cultural Category",
      type: "text"
    },

    {
      key: "teamSize",
      label: "Team Size",
      type: "number"
    }

  ],


  volunteering: [

    {
      key: "activity",
      label: "Volunteering Activity",
      type: "text"
    },

    {
      key: "hours",
      label: "Required Hours",
      type: "text"
    },

    {
      key: "responsibilities",
      label: "Responsibilities",
      type: "textarea"
    }

  ]

};


/* =========================================================
   TYPE-SPECIFIC APPLICATION FIELDS
========================================================= */

const APPLICATION_FIELDS = {

  research: [

    {
      key: "researchInterest",
      label: "Research Interest",
      type: "textarea",
      required: true
    },

    {
      key: "cvUrl",
      label: "CV / Resume URL",
      type: "url",
      required: true
    },

    {
      key: "previousResearchUrl",
      label: "Previous Research / Publication URL",
      type: "url"
    }

  ],


  internship: [

    {
      key: "resumeUrl",
      label: "Resume URL",
      type: "url",
      required: true
    },

    {
      key: "skills",
      label: "Your Skills",
      type: "textarea",
      required: true
    },

    {
      key: "portfolioUrl",
      label: "Portfolio URL",
      type: "url"
    },

    {
      key: "linkedinUrl",
      label: "LinkedIn URL",
      type: "url"
    }

  ],


  job_drive: [

    {
      key: "resumeUrl",
      label: "Resume URL",
      type: "url",
      required: true
    },

    {
      key: "linkedinUrl",
      label: "LinkedIn URL",
      type: "url"
    },

    {
      key: "skills",
      label: "Skills",
      type: "textarea"
    }

  ],


  placement_drive: [

    {
      key: "resumeUrl",
      label: "Resume URL",
      type: "url",
      required: true
    },

    {
      key: "linkedinUrl",
      label: "LinkedIn URL",
      type: "url"
    },

    {
      key: "skills",
      label: "Skills",
      type: "textarea"
    }

  ],


  hackathon: [

    {
      key: "teamName",
      label: "Team Name",
      type: "text",
      required: true
    },

    {
      key: "teamMembers",
      label: "Team Members",
      type: "textarea",
      required: true
    },

    {
      key: "githubUrl",
      label: "GitHub / Repository URL",
      type: "url"
    }

  ],


  ideathon: [

    {
      key: "ideaTitle",
      label: "Idea Title",
      type: "text",
      required: true
    },

    {
      key: "ideaSummary",
      label: "Idea Summary",
      type: "textarea",
      required: true
    },

    {
      key: "teamMembers",
      label: "Team Members",
      type: "textarea"
    }

  ],


  paper_presentation: [

    {
      key: "paperTitle",
      label: "Paper Title",
      type: "text",
      required: true
    },

    {
      key: "abstractUrl",
      label: "Abstract / Paper URL",
      type: "url",
      required: true
    }

  ],


  project_expo: [

    {
      key: "projectTitle",
      label: "Project Title",
      type: "text",
      required: true
    },

    {
      key: "projectDescription",
      label: "Project Description",
      type: "textarea",
      required: true
    },

    {
      key: "githubUrl",
      label: "Source Code / GitHub URL",
      type: "url"
    },

    {
      key: "demoUrl",
      label: "Demo URL",
      type: "url"
    }

  ],


  startup_pitch: [

    {
      key: "startupName",
      label: "Startup / Idea Name",
      type: "text",
      required: true
    },

    {
      key: "pitchDeckUrl",
      label: "Pitch Deck URL",
      type: "url",
      required: true
    },

    {
      key: "teamMembers",
      label: "Team Members",
      type: "textarea"
    }

  ],


  scholarship: [

    {
      key: "statement",
      label: "Statement / Reason for Application",
      type: "textarea",
      required: true
    },

    {
      key: "documentUrl",
      label: "Supporting Document URL",
      type: "url"
    }

  ],


  fellowship: [

    {
      key: "statement",
      label: "Statement of Purpose",
      type: "textarea",
      required: true
    },

    {
      key: "cvUrl",
      label: "CV URL",
      type: "url"
    }

  ]

};


/* =========================================================
   EMPTY EVENT
========================================================= */

const emptyEventForm = {

  title: "",

  type: "event",

  organizer: "",

  description: "",

  status: "published",

  mode: "offline",

  venue: "",

  startDateTime: "",

  endDateTime: "",

  applicationDeadline: "",

  eligibility: "",

  maxApplicants: "",

  bannerUrl: "",

  externalUrl: "",

  contactName: "",

  contactEmail: "",

  contactMobile: "",

  paymentRequired: false,

  paymentAmount: "",

  paymentUrl: "",

  targetCollegeId: "",

  targetDepartmentId: "",

  targetBranchId: "",

  targetSemester: "",

  details: {},

  customApplicationFields: []

};


/* =========================================================
   EXCEL IMPORT / EXPORT COLUMNS
========================================================= */

const EVENT_EXCEL_COLUMNS = [
  "Event ID",
  "Title",
  "Type",
  "Organizer",
  "Description",
  "Status",
  "Mode",
  "Venue",
  "Start Date Time",
  "End Date Time",
  "Application Deadline",
  "Eligibility",
  "Max Applicants",
  "Banner URL",
  "Official URL",
  "Contact Name",
  "Contact Email",
  "Contact Mobile",
  "Payment Required",
  "Payment Amount",
  "Payment URL",
  "Target College ID",
  "Target College",
  "Target Department ID",
  "Target Department",
  "Target Branch ID",
  "Target Branch",
  "Target Semester / Year",
  "Details JSON",
  "Custom Application Fields JSON"
];


/* =========================================================
   COMPONENT
========================================================= */

export const CreateEvents = () => {

  /* =======================================================
     ROLE
  ======================================================= */

  const normalizedRole =
    String(role || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]/g, "");


  const isAdmin = [

    "admin",

    "superadmin",

    "academicadmin",

    "hradmin",

    "placementadmin"

  ].includes(
    normalizedRole
  );


  const isStudent =
    normalizedRole ===
    "student";


  /* =======================================================
     MASTER DATA
  ======================================================= */

  const [
    colleges,
    setColleges
  ] = useState([]);


  const [
    departments,
    setDepartments
  ] = useState([]);


  const [
    branches,
    setBranches
  ] = useState([]);


  /* =======================================================
     USER
  ======================================================= */

  const [
    userProfile,
    setUserProfile
  ] = useState(null);


  /* =======================================================
     EVENTS
  ======================================================= */

  const [
    events,
    setEvents
  ] = useState([]);


  const [
    applications,
    setApplications
  ] = useState([]);


  const [
    editingEventId,
    setEditingEventId
  ] = useState("");


  const [
    eventForm,
    setEventForm
  ] = useState(
    emptyEventForm
  );


  /* =======================================================
     EVENT FILTER
  ======================================================= */

  const [
    eventSearch,
    setEventSearch
  ] = useState("");


  const [
    typeFilter,
    setTypeFilter
  ] = useState("");


  const [
    statusFilter,
    setStatusFilter
  ] = useState("");


  /* =======================================================
     APPLICATION POPUP
  ======================================================= */

  const [
    applicationEvent,
    setApplicationEvent
  ] = useState(null);


  const [
    applicationForm,
    setApplicationForm
  ] = useState({

    responses: {},

    paymentReference: "",

    paymentProofUrl: "",

    note: "",

    declaration: false

  });


  /* =======================================================
     ADMIN APPLICANT PANEL
  ======================================================= */

  const [
    openApplicantEvent,
    setOpenApplicantEvent
  ] = useState("");


  const [
    profileApplication,
    setProfileApplication
  ] = useState(null);


  /* =======================================================
     LOADING
  ======================================================= */

  const [
    loading,
    setLoading
  ] = useState(false);


  const [
    pageLoading,
    setPageLoading
  ] = useState(true);


  /* =======================================================
     EXCEL IMPORT / EXPORT
  ======================================================= */

  const importFileRef =
    useRef(null);


  const [
    importLoading,
    setImportLoading
  ] = useState(false);


  const [
    importResult,
    setImportResult
  ] = useState(null);


  /* =======================================================
     HELPERS
  ======================================================= */

  const clean = value =>
    String(
      value ?? ""
    ).trim();


  const lower = value =>
    clean(value)
      .toLowerCase();


  const same = (
    first,
    second
  ) =>
    lower(first) ===
    lower(second);


  const normalizeHeader =
    value =>
      clean(value)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "");


  const rowValue =
    (
      row,
      ...labels
    ) => {

      const normalized = {};


      Object.entries(
        row || {}
      ).forEach(
        ([key, value]) => {

          normalized[
            normalizeHeader(key)
          ] = value;

        }
      );


      for (
        const label of labels
      ) {

        const key =
          normalizeHeader(label);


        if (
          Object.prototype
            .hasOwnProperty.call(
              normalized,
              key
            )
        ) {

          return normalized[key];

        }

      }


      return "";

    };


  const parseBoolean =
    value => {

      if (
        typeof value ===
        "boolean"
      ) {

        return value;

      }


      const normalized =
        lower(value);


      return [
        "yes",
        "y",
        "true",
        "1",
        "required"
      ].includes(
        normalized
      );

    };


  const excelDateTime =
    value => {

      if (!value) {

        return "";

      }


      let date = null;


      if (
        value instanceof Date
      ) {

        date = value;

      } else if (
        typeof value ===
        "number"
      ) {

        const parsed =
          XLSX.SSF.parse_date_code(
            value
          );


        if (parsed) {

          date = new Date(
            parsed.y,
            parsed.m - 1,
            parsed.d,
            parsed.H || 0,
            parsed.M || 0,
            Math.floor(
              parsed.S || 0
            )
          );

        }

      } else {

        const text =
          clean(value);


        if (
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(
            text
          )
        ) {

          return text.slice(
            0,
            16
          );

        }


        const parsed =
          new Date(text);


        if (
          !Number.isNaN(
            parsed.getTime()
          )
        ) {

          date = parsed;

        } else {

          return text;

        }

      }


      if (!date) {

        return "";

      }


      const pad = number =>
        String(number)
          .padStart(2, "0");


      return `${date.getFullYear()}-${pad(
        date.getMonth() + 1
      )}-${pad(
        date.getDate()
      )}T${pad(
        date.getHours()
      )}:${pad(
        date.getMinutes()
      )}`;

    };


  const safeJsonParse =
    (
      value,
      fallback
    ) => {

      if (
        value === null ||
        value === undefined ||
        value === ""
      ) {

        return fallback;

      }


      if (
        typeof value ===
        "object"
      ) {

        return value;

      }


      try {

        return JSON.parse(
          String(value)
        );

      } catch {

        return fallback;

      }

    };


  const masterName =
    (
      list,
      id
    ) => {

      return (
        list.find(
          item =>
            item.id === id
        )?.name ||
        ""
      );

    };


  const resolveMasterId =
    (
      list,
      idValue,
      nameValue,
      parentKey = "",
      parentValue = ""
    ) => {

      const id =
        clean(idValue);


      if (
        id &&
        list.some(
          item =>
            item.id === id
        )
      ) {

        return id;

      }


      const name =
        clean(nameValue);


      if (!name) {

        return id;

      }


      const found =
        list.find(
          item => {

            const parentMatches =
              !parentKey ||
              !parentValue ||
              item[parentKey] ===
                parentValue;


            return (
              parentMatches &&
              same(
                item.name,
                name
              )
            );

          }
        );


      return found?.id || id;

    };


  const normalizeImportedType =
    value => {

      const raw =
        clean(value);


      if (!raw) {

        return "event";

      }


      const found =
        OPPORTUNITY_TYPES.find(
          item =>
            same(
              item.value,
              raw
            ) ||
            same(
              item.label,
              raw
            )
        );


      return found?.value || "";

    };


  const typeLabel =
    value => {

      return (

        OPPORTUNITY_TYPES.find(
          item =>
            item.value ===
            value
        )?.label ||

        value ||

        "Opportunity"

      );

    };


  const formatDateTime =
    value => {

      if (!value) {

        return "-";

      }


      try {

        let date;


        if (
          typeof value?.toDate ===
          "function"
        ) {

          date =
            value.toDate();

        } else {

          date =
            new Date(value);

        }


        if (
          Number.isNaN(
            date.getTime()
          )
        ) {

          return clean(value);

        }


        return date.toLocaleString(
          "en-IN",
          {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
          }
        );


      } catch {

        return clean(value);

      }

    };


  const isDeadlineExpired =
    event => {

      if (
        !event
          ?.applicationDeadline
      ) {

        return false;

      }


      const date =
        new Date(
          event.applicationDeadline
        );


      return (
        !Number.isNaN(
          date.getTime()
        ) &&
        date <
        new Date()
      );

    };


  const serializeValue =
    value => {

      if (
        value === undefined
      ) {

        return null;

      }


      if (
        value === null
      ) {

        return null;

      }


      if (
        typeof value?.toDate ===
        "function"
      ) {

        return value
          .toDate()
          .toISOString();

      }


      if (
        Array.isArray(value)
      ) {

        return value.map(
          serializeValue
        );

      }


      if (
        typeof value ===
        "object"
      ) {

        const result = {};


        Object.entries(
          value
        ).forEach(
          ([
            key,
            item
          ]) => {

            if (
              typeof item !==
              "function"
            ) {

              result[key] =
                serializeValue(
                  item
                );

            }

          }
        );


        return result;

      }


      return value;

    };


  const getStudentSemester =
    profile => {

      return (

        clean(
          profile
            ?.semesterOrYear
        ) ||

        clean(
          profile
            ?.schemeValue
        ) ||

        clean(
          profile
            ?.semester
        ) ||

        clean(
          profile
            ?.currentSemester
        ) ||

        clean(
          profile
            ?.year
        ) ||

        ""

      );

    };


  /* =======================================================
     INITIAL LOAD
  ======================================================= */

  useEffect(() => {

    loadPage();

  }, []);


  const loadPage =
    async () => {

      try {

        setPageLoading(true);


        await Promise.all([

          fetchMasterData(),

          fetchEvents()

        ]);


        const profile =
          await fetchCurrentUser();


        setUserProfile(
          profile
        );


        if (
          isAdmin
        ) {

          await fetchAllApplications();

        } else {

          await fetchOwnApplications();

        }


      } catch (error) {

        console.error(
          "Event page load:",
          error
        );


      } finally {

        setPageLoading(false);

      }

    };


  /* =======================================================
     CURRENT USER
  ======================================================= */

  const fetchCurrentUser =
    async () => {

      if (!uid) {

        return null;

      }


      try {

        const directSnap =
          await getDoc(

            doc(
              db,
              "users",
              uid
            )

          );


        if (
          directSnap.exists()
        ) {

          return {

            id:
              directSnap.id,

            ...directSnap.data()

          };

        }


      } catch (error) {

        console.warn(
          "Direct user:",
          error
        );

      }


      try {

        const snap =
          await getDocs(

            query(

              collection(
                db,
                "users"
              ),

              where(
                "uid",
                "==",
                uid
              )

            )

          );


        if (
          !snap.empty
        ) {

          return {

            id:
              snap.docs[0].id,

            ...snap.docs[0].data()

          };

        }


      } catch (error) {

        console.warn(
          "UID user:",
          error
        );

      }


      return null;

    };


  /* =======================================================
     MASTER DATA
  ======================================================= */

  const fetchMasterData =
    async () => {

      try {

        const [

          collegeSnap,

          departmentSnap,

          branchSnap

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
          )

        ]);


        setColleges(

          collegeSnap.docs
            .map(
              d => ({

                id:
                  d.id,

                ...d.data()

              })
            )
            .sort(
              (
                a,
                b
              ) =>
                clean(
                  a.name
                ).localeCompare(
                  clean(
                    b.name
                  )
                )
            )

        );


        setDepartments(

          departmentSnap.docs
            .map(
              d => ({

                id:
                  d.id,

                ...d.data()

              })
            )

        );


        setBranches(

          branchSnap.docs
            .map(
              d => ({

                id:
                  d.id,

                ...d.data()

              })
            )

        );


      } catch (error) {

        console.error(
          "Master data:",
          error
        );

      }

    };


  /* =======================================================
     EVENTS
  ======================================================= */

  const fetchEvents =
    async () => {

      try {

        const snap =
          await getDocs(

            collection(
              db,
              "events_opportunities"
            )

          );


        const rows =
          snap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          );


        rows.sort(
          (
            a,
            b
          ) => {

            const first =
              new Date(
                a.startDateTime ||
                0
              ).getTime();


            const second =
              new Date(
                b.startDateTime ||
                0
              ).getTime();


            return (
              second -
              first
            );

          }
        );


        setEvents(
          rows
        );


      } catch (error) {

        console.error(
          "Events:",
          error
        );

      }

    };


  /* =======================================================
     APPLICATIONS
  ======================================================= */

  const fetchAllApplications =
    async () => {

      try {

        const snap =
          await getDocs(

            collection(
              db,
              "event_applications"
            )

          );


        setApplications(

          snap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          )

        );


      } catch (error) {

        console.error(
          "Applications:",
          error
        );

      }

    };


  const fetchOwnApplications =
    async () => {

      if (!uid) {

        setApplications([]);

        return;

      }


      try {

        const snap =
          await getDocs(

            query(

              collection(
                db,
                "event_applications"
              ),

              where(
                "studentUid",
                "==",
                uid
              )

            )

          );


        setApplications(

          snap.docs.map(
            d => ({

              id:
                d.id,

              ...d.data()

            })
          )

        );


      } catch (error) {

        console.error(
          "Own applications:",
          error
        );

      }

    };


  /* =======================================================
     ADMIN TARGET OPTIONS
  ======================================================= */

  const targetDepartments =
    useMemo(
      () => {

        if (
          !eventForm
            .targetCollegeId
        ) {

          return departments;

        }


        return departments.filter(
          item =>
            item.collegeId ===
            eventForm.targetCollegeId
        );

      },
      [
        departments,
        eventForm.targetCollegeId
      ]
    );


  const targetBranches =
    useMemo(
      () => {

        if (
          !eventForm
            .targetDepartmentId
        ) {

          return [];

        }


        return branches.filter(
          item =>
            item.departmentId ===
            eventForm.targetDepartmentId
        );

      },
      [
        branches,
        eventForm.targetDepartmentId
      ]
    );


  const targetSemesterOptions =
    useMemo(
      () => {

        const department =
          departments.find(
            item =>
              item.id ===
              eventForm.targetDepartmentId
          );


        return Array.isArray(
          department?.schemeValues
        )
          ? department.schemeValues
          : [];

      },
      [
        departments,
        eventForm.targetDepartmentId
      ]
    );


  /* =======================================================
     EVENT FORM CHANGE
  ======================================================= */

  const handleEventFormChange =
    e => {

      const {
        name,
        value,
        checked,
        type
      } = e.target;


      if (
        name ===
        "targetCollegeId"
      ) {

        setEventForm(
          prev => ({

            ...prev,

            targetCollegeId:
              value,

            targetDepartmentId:
              "",

            targetBranchId:
              "",

            targetSemester:
              ""

          })
        );


        return;

      }


      if (
        name ===
        "targetDepartmentId"
      ) {

        setEventForm(
          prev => ({

            ...prev,

            targetDepartmentId:
              value,

            targetBranchId:
              "",

            targetSemester:
              ""

          })
        );


        return;

      }


      if (
        name ===
        "type"
      ) {

        setEventForm(
          prev => ({

            ...prev,

            type:
              value,

            details:
              {}

          })
        );


        return;

      }


      setEventForm(
        prev => ({

          ...prev,

          [name]:
            type ===
            "checkbox"
              ? checked
              : value

        })
      );

    };


  /* =======================================================
     TYPE DETAIL CHANGE
  ======================================================= */

  const updateDetail =
    (
      key,
      value
    ) => {

      setEventForm(
        prev => ({

          ...prev,

          details: {

            ...prev.details,

            [key]:
              value

          }

        })
      );

    };


  /* =======================================================
     CUSTOM APPLICATION FIELDS
  ======================================================= */

  const addCustomApplicationField =
    () => {

      setEventForm(
        prev => ({

          ...prev,

          customApplicationFields: [

            ...prev.customApplicationFields,

            {

              id:
                `custom_${Date.now()}`,

              key:
                `custom_${Date.now()}`,

              label: "",

              type: "text",

              required: false,

              options: ""

            }

          ]

        })
      );

    };


  const updateCustomApplicationField =
    (
      index,
      key,
      value
    ) => {

      setEventForm(
        prev => {

          const fields = [
            ...prev.customApplicationFields
          ];


          fields[index] = {

            ...fields[index],

            [key]:
              value

          };


          return {

            ...prev,

            customApplicationFields:
              fields

          };

        }
      );

    };


  const removeCustomApplicationField =
    index => {

      setEventForm(
        prev => ({

          ...prev,

          customApplicationFields:
            prev.customApplicationFields
              .filter(
                (
                  _,
                  currentIndex
                ) =>
                  currentIndex !==
                  index
              )

        })
      );

    };


  /* =======================================================
     DOWNLOAD IMPORT SAMPLE
  ======================================================= */

  const downloadEventSample =
    () => {

      if (!isAdmin) {

        return;

      }


      const samples = [

        {
          "Event ID": "",
          "Title": "AI & Innovation Hackathon 2026",
          "Type": "hackathon",
          "Organizer": "Innovation Cell",
          "Description": "24-hour innovation hackathon for students.",
          "Status": "published",
          "Mode": "offline",
          "Venue": "Main Auditorium",
          "Start Date Time": "2026-10-10T09:00",
          "End Date Time": "2026-10-11T17:00",
          "Application Deadline": "2026-10-05T23:59",
          "Eligibility": "Open to eligible students",
          "Max Applicants": 200,
          "Banner URL": "",
          "Official URL": "",
          "Contact Name": "Event Coordinator",
          "Contact Email": "coordinator@example.com",
          "Contact Mobile": "",
          "Payment Required": "No",
          "Payment Amount": 0,
          "Payment URL": "",
          "Target College ID": "",
          "Target College": "",
          "Target Department ID": "",
          "Target Department": "",
          "Target Branch ID": "",
          "Target Branch": "",
          "Target Semester / Year": "",
          "Details JSON": JSON.stringify({
            theme: "AI for Social Good",
            minTeamSize: 2,
            maxTeamSize: 4,
            prize: "₹25,000",
            problemStatementUrl: ""
          }),
          "Custom Application Fields JSON": JSON.stringify([
            {
              key: "teamCollege",
              label: "Team College Name",
              type: "text",
              required: true
            }
          ])
        },

        {
          "Event ID": "",
          "Title": "Frontend Developer Internship",
          "Type": "internship",
          "Organizer": "Demo Technologies Pvt. Ltd.",
          "Description": "Internship opportunity for web development students.",
          "Status": "published",
          "Mode": "hybrid",
          "Venue": "Lucknow",
          "Start Date Time": "2026-11-01T10:00",
          "End Date Time": "2027-01-31T18:00",
          "Application Deadline": "2026-10-20T23:59",
          "Eligibility": "Students with HTML, CSS and JavaScript knowledge",
          "Max Applicants": 50,
          "Banner URL": "",
          "Official URL": "",
          "Contact Name": "HR Team",
          "Contact Email": "hr@example.com",
          "Contact Mobile": "",
          "Payment Required": "No",
          "Payment Amount": 0,
          "Payment URL": "",
          "Target College ID": "",
          "Target College": "",
          "Target Department ID": "",
          "Target Department": "",
          "Target Branch ID": "",
          "Target Branch": "",
          "Target Semester / Year": "",
          "Details JSON": JSON.stringify({
            companyName: "Demo Technologies Pvt. Ltd.",
            internshipDuration: "3 Months",
            stipend: "₹10,000/month",
            skillsRequired: "HTML, CSS, JavaScript, React"
          }),
          "Custom Application Fields JSON": "[]"
        },

        {
          "Event ID": "",
          "Title": "Campus Placement Drive",
          "Type": "placement_drive",
          "Organizer": "Demo Software Ltd.",
          "Description": "Campus recruitment drive.",
          "Status": "published",
          "Mode": "offline",
          "Venue": "Placement Cell",
          "Start Date Time": "2026-12-05T09:30",
          "End Date Time": "2026-12-05T17:00",
          "Application Deadline": "2026-11-30T23:59",
          "Eligibility": "Final year students",
          "Max Applicants": 100,
          "Banner URL": "",
          "Official URL": "",
          "Contact Name": "Placement Officer",
          "Contact Email": "placement@example.com",
          "Contact Mobile": "",
          "Payment Required": "No",
          "Payment Amount": 0,
          "Payment URL": "",
          "Target College ID": "",
          "Target College": "",
          "Target Department ID": "",
          "Target Department": "",
          "Target Branch ID": "",
          "Target Branch": "",
          "Target Semester / Year": "",
          "Details JSON": JSON.stringify({
            companyName: "Demo Software Ltd.",
            jobRole: "Graduate Engineer Trainee",
            ctc: "₹4.5 LPA",
            jobLocation: "Noida",
            selectionRounds: "Aptitude, Technical, HR"
          }),
          "Custom Application Fields JSON": "[]"
        }

      ];


      const opportunitySheet =
        XLSX.utils.json_to_sheet(
          samples,
          {
            header:
              EVENT_EXCEL_COLUMNS
          }
        );


      opportunitySheet["!cols"] =
        EVENT_EXCEL_COLUMNS.map(
          header => ({
            wch:
              Math.max(
                18,
                Math.min(
                  45,
                  header.length + 4
                )
              )
          })
        );


      const typeRows =
        OPPORTUNITY_TYPES.map(
          item => ({
            "Type Value":
              item.value,
            "Display Label":
              item.label,
            "Type-specific Fields":
              (EVENT_DETAIL_FIELDS[
                item.value
              ] || [])
                .map(
                  field =>
                    `${field.key} (${field.type})`
                )
                .join(", ")
          })
        );


      const typeSheet =
        XLSX.utils.json_to_sheet(
          typeRows
        );


      typeSheet["!cols"] = [
        { wch: 28 },
        { wch: 32 },
        { wch: 90 }
      ];


      const instructions = [
        {
          Instruction:
            "Use the Opportunities sheet for import. Do not rename column headers."
        },
        {
          Instruction:
            "Type may be the Type Value (recommended) or the display label from Opportunity Types sheet."
        },
        {
          Instruction:
            "Date/time format recommended: YYYY-MM-DDTHH:mm, for example 2026-10-10T09:00."
        },
        {
          Instruction:
            "Payment Required accepts Yes/No, True/False or 1/0."
        },
        {
          Instruction:
            "For Target College/Department/Branch, provide either the ERP ID or its exact name. Leave blank for all students."
        },
        {
          Instruction:
            "Details JSON stores type-specific fields. See Opportunity Types sheet for supported field keys."
        },
        {
          Instruction:
            "Custom Application Fields JSON must be a JSON array, e.g. [{\"key\":\"cgpa\",\"label\":\"Current CGPA\",\"type\":\"number\",\"required\":true}]."
        },
        {
          Instruction:
            "If Event ID is blank a new event is created. If Event ID matches an existing event, that event is updated while its application count is preserved."
        }
      ];


      const instructionSheet =
        XLSX.utils.json_to_sheet(
          instructions
        );


      instructionSheet["!cols"] = [
        { wch: 120 }
      ];


      const workbook =
        XLSX.utils.book_new();


      XLSX.utils.book_append_sheet(
        workbook,
        opportunitySheet,
        "Opportunities"
      );


      XLSX.utils.book_append_sheet(
        workbook,
        typeSheet,
        "Opportunity Types"
      );


      XLSX.utils.book_append_sheet(
        workbook,
        instructionSheet,
        "Instructions"
      );


      XLSX.writeFile(
        workbook,
        "Events_Opportunities_Import_Sample.xlsx"
      );

    };


  /* =======================================================
     EXPORT EVENTS / OPPORTUNITIES
  ======================================================= */

  const exportEvents =
    () => {

      if (!isAdmin) {

        return;

      }


      const list =
        visibleEvents;


      if (!list.length) {

        alert(
          "No events available to export."
        );

        return;

      }


      const rows =
        list.map(
          event => ({

            "Event ID":
              event.id,

            "Title":
              event.title || "",

            "Type":
              event.type || "event",

            "Organizer":
              event.organizer || "",

            "Description":
              event.description || "",

            "Status":
              event.status || "",

            "Mode":
              event.mode || "",

            "Venue":
              event.venue || "",

            "Start Date Time":
              event.startDateTime || "",

            "End Date Time":
              event.endDateTime || "",

            "Application Deadline":
              event.applicationDeadline || "",

            "Eligibility":
              event.eligibility || "",

            "Max Applicants":
              event.maxApplicants || "",

            "Banner URL":
              event.bannerUrl || "",

            "Official URL":
              event.externalUrl || "",

            "Contact Name":
              event.contactName || "",

            "Contact Email":
              event.contactEmail || "",

            "Contact Mobile":
              event.contactMobile || "",

            "Payment Required":
              event.paymentRequired
                ? "Yes"
                : "No",

            "Payment Amount":
              event.paymentAmount || 0,

            "Payment URL":
              event.paymentUrl || "",

            "Target College ID":
              event.targetCollegeId || "",

            "Target College":
              masterName(
                colleges,
                event.targetCollegeId
              ),

            "Target Department ID":
              event.targetDepartmentId || "",

            "Target Department":
              masterName(
                departments,
                event.targetDepartmentId
              ),

            "Target Branch ID":
              event.targetBranchId || "",

            "Target Branch":
              masterName(
                branches,
                event.targetBranchId
              ),

            "Target Semester / Year":
              event.targetSemester || "",

            "Details JSON":
              JSON.stringify(
                event.details || {}
              ),

            "Custom Application Fields JSON":
              JSON.stringify(
                event.customApplicationFields || []
              ),

            "Application Count":
              Number(
                event.applicationCount || 0
              ),

            "Created By":
              event.createdBy || "",

            "Updated By":
              event.updatedBy || ""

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
          key => ({
            wch:
              Math.max(
                16,
                Math.min(
                  45,
                  key.length + 4
                )
              )
          })
        );


      const workbook =
        XLSX.utils.book_new();


      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Opportunities"
      );


      XLSX.writeFile(
        workbook,
        "Events_Opportunities_Export.xlsx"
      );

    };


  /* =======================================================
     IMPORT EVENTS / OPPORTUNITIES
  ======================================================= */

  const importEvents =
    async e => {

      const file =
        e.target.files?.[0];


      if (!file) {

        return;

      }


      if (!isAdmin) {

        e.target.value = "";

        return;

      }


      try {

        setImportLoading(true);

        setImportResult(null);


        const arrayBuffer =
          await file.arrayBuffer();


        const workbook =
          XLSX.read(
            arrayBuffer,
            {
              type: "array",
              cellDates: true
            }
          );


        const sheetName =
          workbook.SheetNames.includes(
            "Opportunities"
          )
            ? "Opportunities"
            : workbook.SheetNames[0];


        if (!sheetName) {

          throw new Error(
            "No worksheet found in the Excel file."
          );

        }


        const rows =
          XLSX.utils.sheet_to_json(
            workbook.Sheets[
              sheetName
            ],
            {
              defval: "",
              raw: true
            }
          );


        if (!rows.length) {

          throw new Error(
            "No opportunity rows found."
          );

        }


        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors = [];


        for (
          let index = 0;
          index < rows.length;
          index += 1
        ) {

          const row = rows[index];
          const rowNumber = index + 2;


          try {

            const title =
              clean(
                rowValue(
                  row,
                  "Title"
                )
              );


            const importedType =
              normalizeImportedType(
                rowValue(
                  row,
                  "Type"
                )
              );


            const deadline =
              excelDateTime(
                rowValue(
                  row,
                  "Application Deadline"
                )
              );


            if (!title) {

              throw new Error(
                "Title is required"
              );

            }


            if (!importedType) {

              throw new Error(
                "Invalid opportunity Type"
              );

            }


            if (!deadline) {

              throw new Error(
                "Application Deadline is required"
              );

            }


            const targetCollegeId =
              resolveMasterId(
                colleges,
                rowValue(
                  row,
                  "Target College ID"
                ),
                rowValue(
                  row,
                  "Target College"
                )
              );


            const targetDepartmentId =
              resolveMasterId(
                departments,
                rowValue(
                  row,
                  "Target Department ID"
                ),
                rowValue(
                  row,
                  "Target Department"
                ),
                "collegeId",
                targetCollegeId
              );


            const targetBranchId =
              resolveMasterId(
                branches,
                rowValue(
                  row,
                  "Target Branch ID"
                ),
                rowValue(
                  row,
                  "Target Branch"
                ),
                "departmentId",
                targetDepartmentId
              );


            const paymentRequired =
              parseBoolean(
                rowValue(
                  row,
                  "Payment Required"
                )
              );


            let details =
              safeJsonParse(
                rowValue(
                  row,
                  "Details JSON"
                ),
                {}
              );


            if (
              !details ||
              Array.isArray(details) ||
              typeof details !==
                "object"
            ) {

              details = {};

            }


            let customFields =
              safeJsonParse(
                rowValue(
                  row,
                  "Custom Application Fields JSON"
                ),
                []
              );


            if (
              !Array.isArray(
                customFields
              )
            ) {

              customFields = [];

            }


            customFields =
              customFields.map(
                (
                  field,
                  fieldIndex
                ) => {

                  const generatedKey =
                    `custom_import_${Date.now()}_${index}_${fieldIndex}`;


                  return {
                    id:
                      field?.id ||
                      field?.key ||
                      generatedKey,
                    key:
                      field?.key ||
                      generatedKey,
                    label:
                      field?.label ||
                      `Custom Field ${fieldIndex + 1}`,
                    type:
                      field?.type ||
                      "text",
                    required:
                      Boolean(
                        field?.required
                      ),
                    options:
                      field?.options ||
                      ""
                  };

                }
              );


            const statusRaw =
              lower(
                rowValue(
                  row,
                  "Status"
                )
              );


            const status =
              [
                "draft",
                "published",
                "closed",
                "archived"
              ].includes(
                statusRaw
              )
                ? statusRaw
                : "published";


            const modeRaw =
              lower(
                rowValue(
                  row,
                  "Mode"
                )
              );


            const mode =
              [
                "offline",
                "online",
                "hybrid"
              ].includes(
                modeRaw
              )
                ? modeRaw
                : "offline";


            const payload = {

              title,

              type:
                importedType,

              organizer:
                clean(
                  rowValue(
                    row,
                    "Organizer"
                  )
                ),

              description:
                clean(
                  rowValue(
                    row,
                    "Description"
                  )
                ),

              status,

              mode,

              venue:
                clean(
                  rowValue(
                    row,
                    "Venue"
                  )
                ),

              startDateTime:
                excelDateTime(
                  rowValue(
                    row,
                    "Start Date Time"
                  )
                ),

              endDateTime:
                excelDateTime(
                  rowValue(
                    row,
                    "End Date Time"
                  )
                ),

              applicationDeadline:
                deadline,

              eligibility:
                clean(
                  rowValue(
                    row,
                    "Eligibility"
                  )
                ),

              maxApplicants:
                clean(
                  rowValue(
                    row,
                    "Max Applicants"
                  )
                ),

              bannerUrl:
                clean(
                  rowValue(
                    row,
                    "Banner URL"
                  )
                ),

              externalUrl:
                clean(
                  rowValue(
                    row,
                    "Official URL"
                  )
                ),

              contactName:
                clean(
                  rowValue(
                    row,
                    "Contact Name"
                  )
                ),

              contactEmail:
                clean(
                  rowValue(
                    row,
                    "Contact Email"
                  )
                ),

              contactMobile:
                clean(
                  rowValue(
                    row,
                    "Contact Mobile"
                  )
                ),

              paymentRequired,

              paymentAmount:
                paymentRequired
                  ? Number(
                      rowValue(
                        row,
                        "Payment Amount"
                      ) || 0
                    )
                  : 0,

              paymentUrl:
                paymentRequired
                  ? clean(
                      rowValue(
                        row,
                        "Payment URL"
                      )
                    )
                  : "",

              targetCollegeId,

              targetDepartmentId,

              targetBranchId,

              targetSemester:
                clean(
                  rowValue(
                    row,
                    "Target Semester / Year"
                  )
                ),

              details,

              customApplicationFields:
                customFields,

              updatedAt:
                serverTimestamp(),

              updatedBy:
                uid || ""

            };


            const eventId =
              clean(
                rowValue(
                  row,
                  "Event ID"
                )
              );


            if (eventId) {

              const eventRef =
                doc(
                  db,
                  "events_opportunities",
                  eventId
                );


              const existing =
                await getDoc(
                  eventRef
                );


              await setDoc(
                eventRef,
                {
                  ...payload,
                  applicationCount:
                    existing.exists()
                      ? Number(
                          existing.data()
                            ?.applicationCount || 0
                        )
                      : 0,
                  ...(existing.exists()
                    ? {}
                    : {
                        createdAt:
                          serverTimestamp(),
                        createdBy:
                          uid || ""
                      })
                },
                {
                  merge: true
                }
              );


              updated += 1;

            } else {

              await addDoc(
                collection(
                  db,
                  "events_opportunities"
                ),
                {
                  ...payload,
                  applicationCount: 0,
                  createdAt:
                    serverTimestamp(),
                  createdBy:
                    uid || ""
                }
              );


              created += 1;

            }


          } catch (rowError) {

            skipped += 1;

            errors.push(
              `Row ${rowNumber}: ${rowError.message}`
            );

          }

        }


        setImportResult({
          created,
          updated,
          skipped,
          errors
        });


        await fetchEvents();


        alert(
          `Import complete. Created: ${created}, Updated: ${updated}, Skipped: ${skipped}`
        );


      } catch (error) {

        console.error(
          "Import events:",
          error
        );


        alert(
          error.message ||
          "Could not import opportunities."
        );


      } finally {

        setImportLoading(false);

        e.target.value = "";

      }

    };


  /* =======================================================
     SAVE EVENT
  ======================================================= */

  const saveEvent =
    async e => {

      e.preventDefault();


      if (!isAdmin) {

        return;

      }


      if (
        !eventForm.title.trim()
      ) {

        alert(
          "Please enter title."
        );

        return;

      }


      if (
        !eventForm
          .applicationDeadline
      ) {

        alert(
          "Please select application deadline."
        );

        return;

      }


      if (
        eventForm.paymentRequired &&
        !eventForm.paymentUrl.trim()
      ) {

        alert(
          "Please enter payment URL."
        );

        return;

      }


      try {

        setLoading(true);


        const payload = {

          ...eventForm,

          paymentAmount:

            eventForm.paymentRequired

              ? Number(
                  eventForm.paymentAmount ||
                  0
                )

              : 0,

          applicationCount:

            editingEventId

              ? Number(
                  events.find(
                    item =>
                      item.id ===
                      editingEventId
                  )?.applicationCount ||
                  0
                )

              : 0,

          updatedAt:
            serverTimestamp(),

          updatedBy:
            uid ||
            ""

        };


        if (
          editingEventId
        ) {

          await updateDoc(

            doc(
              db,
              "events_opportunities",
              editingEventId
            ),

            payload

          );


          alert(
            "Opportunity updated successfully."
          );


        } else {

          await addDoc(

            collection(
              db,
              "events_opportunities"
            ),

            {

              ...payload,

              createdAt:
                serverTimestamp(),

              createdBy:
                uid ||
                ""

            }

          );


          alert(
            "Opportunity created successfully."
          );

        }


        resetEventForm();


        await fetchEvents();


      } catch (error) {

        console.error(
          "Save event:",
          error
        );


        alert(
          error.message
        );


      } finally {

        setLoading(false);

      }

    };


  /* =======================================================
     EDIT EVENT
  ======================================================= */

  const editEvent =
    event => {

      if (!isAdmin) {

        return;

      }


      setEditingEventId(
        event.id
      );


      setEventForm({

        ...emptyEventForm,

        ...event,

        details:
          event.details ||
          {},

        customApplicationFields:

          Array.isArray(
            event.customApplicationFields
          )

            ? event.customApplicationFields

            : []

      });


      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });

    };


  /* =======================================================
     DELETE EVENT
  ======================================================= */

  const deleteEvent =
    async event => {

      if (!isAdmin) {

        return;

      }


      if (
        !window.confirm(
          `Delete "${event.title}"?`
        )
      ) {

        return;

      }


      try {

        await deleteDoc(

          doc(
            db,
            "events_opportunities",
            event.id
          )

        );


        await fetchEvents();


      } catch (error) {

        alert(
          error.message
        );

      }

    };


  const resetEventForm =
    () => {

      setEditingEventId("");

      setEventForm(
        emptyEventForm
      );

    };


  /* =======================================================
     STUDENT ELIGIBILITY
  ======================================================= */

  const studentMatchesAudience =
    (
      event,
      profile
    ) => {

      if (!profile) {

        return true;

      }


      if (
        event.targetCollegeId &&
        profile.collegeId !==
          event.targetCollegeId
      ) {

        return false;

      }


      if (
        event.targetDepartmentId &&
        profile.departmentId !==
          event.targetDepartmentId
      ) {

        return false;

      }


      if (
        event.targetBranchId &&
        profile.branchId !==
          event.targetBranchId
      ) {

        return false;

      }


      if (
        event.targetSemester &&
        !same(
          getStudentSemester(
            profile
          ),
          event.targetSemester
        )
      ) {

        return false;

      }


      return true;

    };


  /* =======================================================
     EVENT FILTERING
  ======================================================= */

  const visibleEvents =
    useMemo(
      () => {

        const search =
          lower(
            eventSearch
          );


        return events

          .filter(
            event => {

              if (
                !isAdmin
              ) {

                if (
                  event.status !==
                  "published"
                ) {

                  return false;

                }


                if (
                  !studentMatchesAudience(
                    event,
                    userProfile
                  )
                ) {

                  return false;

                }

              }


              if (
                typeFilter &&
                event.type !==
                  typeFilter
              ) {

                return false;

              }


              if (
                isAdmin &&
                statusFilter &&
                event.status !==
                  statusFilter
              ) {

                return false;

              }


              if (!search) {

                return true;

              }


              const searchable = [

                event.title,

                event.organizer,

                event.description,

                event.eligibility,

                typeLabel(
                  event.type
                ),

                ...Object.values(
                  event.details ||
                  {}
                )

              ]
                .join(" ")
                .toLowerCase();


              return searchable.includes(
                search
              );

            }
          );

      },
      [
        events,
        eventSearch,
        typeFilter,
        statusFilter,
        isAdmin,
        userProfile
      ]
    );


  /* =======================================================
     APPLICATION FIELD LIST
  ======================================================= */

  const getApplicationFields =
    event => {

      const defaultFields =

        APPLICATION_FIELDS[
          event?.type
        ] ||
        [];


      const customFields =

        Array.isArray(
          event
            ?.customApplicationFields
        )

          ? event
              .customApplicationFields

          : [];


      return [

        ...defaultFields,

        ...customFields

      ];

    };


  /* =======================================================
     OPEN APPLICATION
  ======================================================= */

  const openApplication =
    event => {

      if (
        !isStudent
      ) {

        return;

      }


      if (
        !userProfile
      ) {

        alert(
          "Student profile not found."
        );

        return;

      }


      if (
        isDeadlineExpired(
          event
        )
      ) {

        alert(
          "Application deadline has passed."
        );

        return;

      }


      if (
        event.maxApplicants &&
        Number(
          event.applicationCount ||
          0
        ) >=
        Number(
          event.maxApplicants
        )
      ) {

        alert(
          "Maximum number of applications has been reached."
        );

        return;

      }


      const responses = {};


      getApplicationFields(
        event
      ).forEach(
        field => {

          responses[
            field.key
          ] = "";

        }
      );


      setApplicationForm({

        responses,

        paymentReference: "",

        paymentProofUrl: "",

        note: "",

        declaration: false

      });


      setApplicationEvent(
        event
      );

    };


  /* =======================================================
     APPLICATION RESPONSE
  ======================================================= */

  const updateApplicationResponse =
    (
      key,
      value
    ) => {

      setApplicationForm(
        prev => ({

          ...prev,

          responses: {

            ...prev.responses,

            [key]:
              value

          }

        })
      );

    };


  /* =======================================================
     ALREADY APPLIED
  ======================================================= */

  const appliedEventIds =
    useMemo(
      () =>

        new Set(

          applications.map(
            item =>
              item.eventId
          )

        ),

      [
        applications
      ]
    );


  /* =======================================================
     SUBMIT APPLICATION
  ======================================================= */

  const submitApplication =
    async e => {

      e.preventDefault();


      if (
        !applicationEvent ||
        !userProfile ||
        !uid
      ) {

        return;

      }


      if (
        appliedEventIds.has(
          applicationEvent.id
        )
      ) {

        alert(
          "You have already applied."
        );

        return;

      }


      const fields =
        getApplicationFields(
          applicationEvent
        );


      const missing =
        fields.find(
          field =>

            field.required &&

            !clean(
              applicationForm
                .responses[
                  field.key
                ]
            )

        );


      if (missing) {

        alert(
          `Please fill ${missing.label}.`
        );

        return;

      }


      if (
        applicationEvent
          .paymentRequired &&
        !applicationForm
          .paymentReference
          .trim()
      ) {

        alert(
          "Please enter payment reference / transaction ID."
        );

        return;

      }


      if (
        !applicationForm
          .declaration
      ) {

        alert(
          "Please confirm the declaration."
        );

        return;

      }


      try {

        setLoading(true);


        const applicationId =
          `${applicationEvent.id}_${uid}`;


        const applicationRef =
          doc(
            db,
            "event_applications",
            applicationId
          );


        const existing =
          await getDoc(
            applicationRef
          );


        if (
          existing.exists()
        ) {

          alert(
            "You have already applied."
          );

          return;

        }


        const studentSnapshot =
          serializeValue(
            userProfile
          );


        const payload = {

          eventId:
            applicationEvent.id,

          eventTitle:
            applicationEvent.title,

          eventType:
            applicationEvent.type,

          eventOrganizer:
            applicationEvent.organizer ||
            "",

          eventStartDate:
            applicationEvent.startDateTime ||
            "",

          studentUid:
            uid,

          studentUserId:
            userProfile.id ||
            "",

          studentName:

            userProfile.name ||

            userProfile.studentName ||

            userProfile.fullName ||

            "",

          rollNumber:
            userProfile.rollNumber ||
            "",

          registrationCode:

            userProfile.registrationCode ||

            userProfile.registrationNumber ||

            "",

          email:
            userProfile.email ||
            "",

          mobile:
            userProfile.mobile ||
            "",

          guardianMobile:
            userProfile.guardianMobile ||
            "",

          collegeId:
            userProfile.collegeId ||
            "",

          collegeName:
            userProfile.collegeName ||
            "",

          departmentId:
            userProfile.departmentId ||
            "",

          departmentName:
            userProfile.departmentName ||
            "",

          branchId:
            userProfile.branchId ||
            "",

          branchName:
            userProfile.branchName ||
            "",

          session:
            userProfile.session ||
            "",

          academicMode:
            userProfile.academicMode ||
            userProfile.schemeType ||
            "",

          semesterOrYear:
            getStudentSemester(
              userProfile
            ),

          section:
            userProfile.section ||
            "",


          /*
           * Full ERP profile snapshot.
           */
          studentSnapshot,


          responses:
            applicationForm.responses,


          note:
            applicationForm.note ||
            "",


          payment: {

            required:
              Boolean(
                applicationEvent
                  .paymentRequired
              ),

            amount:
              Number(
                applicationEvent
                  .paymentAmount ||
                0
              ),

            paymentUrl:
              applicationEvent
                .paymentUrl ||
              "",

            reference:
              applicationForm
                .paymentReference ||
              "",

            proofUrl:
              applicationForm
                .paymentProofUrl ||
              "",

            status:

              applicationEvent
                .paymentRequired

                ? "submitted"

                : "not_required"

          },


          applicationStatus:
            "submitted",

          declarationAccepted:
            true,

          appliedAt:
            serverTimestamp(),

          appliedAtText:
            new Date()
              .toISOString()

        };


        await setDoc(

          applicationRef,

          payload

        );


        try {

          await updateDoc(

            doc(
              db,
              "events_opportunities",
              applicationEvent.id
            ),

            {
              applicationCount:
                increment(1)
            }

          );

        } catch (countError) {

          console.warn(
            "Application counter:",
            countError
          );

        }


        alert(
          "Application submitted successfully."
        );


        setApplicationEvent(
          null
        );


        await Promise.all([

          fetchOwnApplications(),

          fetchEvents()

        ]);


      } catch (error) {

        console.error(
          "Submit application:",
          error
        );


        alert(
          error.message
        );


      } finally {

        setLoading(false);

      }

    };


  /* =======================================================
     APPLICATIONS GROUPED BY EVENT
  ======================================================= */

  const applicationsByEvent =
    useMemo(
      () => {

        const result = {};


        applications.forEach(
          application => {

            if (
              !result[
                application.eventId
              ]
            ) {

              result[
                application.eventId
              ] = [];

            }


            result[
              application.eventId
            ].push(
              application
            );

          }
        );


        return result;

      },
      [
        applications
      ]
    );


  /* =======================================================
     ADMIN APPLICATION STATUS
  ======================================================= */

  const updateApplicationStatus =
    async (
      application,
      status
    ) => {

      if (!isAdmin) {

        return;

      }


      try {

        await updateDoc(

          doc(
            db,
            "event_applications",
            application.id
          ),

          {

            applicationStatus:
              status,

            reviewedBy:
              uid ||
              "",

            reviewedAt:
              serverTimestamp()

          }

        );


        await fetchAllApplications();


      } catch (error) {

        alert(
          error.message
        );

      }

    };


  /* =======================================================
     ADMIN PAYMENT STATUS
  ======================================================= */

  const updatePaymentStatus =
    async (
      application,
      status
    ) => {

      if (!isAdmin) {

        return;

      }


      try {

        await updateDoc(

          doc(
            db,
            "event_applications",
            application.id
          ),

          {

            "payment.status":
              status,

            paymentVerifiedBy:
              uid ||
              "",

            paymentVerifiedAt:
              serverTimestamp()

          }

        );


        await fetchAllApplications();


      } catch (error) {

        alert(
          error.message
        );

      }

    };


  /* =======================================================
     EXPORT APPLICATIONS
  ======================================================= */

  const exportApplications =
    event => {

      const list =
        applicationsByEvent[
          event.id
        ] ||
        [];


      if (!list.length) {

        alert(
          "No applications found."
        );

        return;

      }


      const rows =
        list.map(
          (
            item,
            index
          ) => ({

            "S.No.":
              index + 1,

            "Event":
              event.title,

            "Type":
              typeLabel(
                event.type
              ),

            "Student Name":
              item.studentName,

            "Registration":
              item.registrationCode,

            "Roll Number":
              item.rollNumber,

            "Email":
              item.email,

            "Mobile":
              item.mobile,

            "Guardian Mobile":
              item.guardianMobile,

            "College":
              item.collegeName,

            "Department":
              item.departmentName,

            "Branch":
              item.branchName,

            "Session":
              item.session,

            "Semester / Year":
              item.semesterOrYear,

            "Section":
              item.section,

            "Application Status":
              item.applicationStatus,

            "Payment Required":
              item.payment?.required
                ? "Yes"
                : "No",

            "Payment Amount":
              item.payment?.amount ||
              0,

            "Payment Reference":
              item.payment?.reference ||
              "",

            "Payment Status":
              item.payment?.status ||
              "",

            "Payment Proof":
              item.payment?.proofUrl ||
              "",

            "Application Responses":
              JSON.stringify(
                item.responses ||
                {}
              ),

            "Note":
              item.note ||
              "",

            "Applied On":
              formatDateTime(
                item.appliedAt ||
                item.appliedAtText
              )

          })
        );


      const worksheet =
        XLSX.utils
          .json_to_sheet(
            rows
          );


      worksheet["!cols"] =
        Object.keys(
          rows[0]
        ).map(
          key => ({
            wch:
              Math.max(
                14,
                key.length +
                3
              )
          })
        );


      const workbook =
        XLSX.utils
          .book_new();


      XLSX.utils
        .book_append_sheet(

          workbook,

          worksheet,

          "Applications"

        );


      XLSX.writeFile(

        workbook,

        `${
          event.title
            .replace(
              /[^a-zA-Z0-9]/g,
              "_"
            )
        }_Applications.xlsx`

      );

    };


  /* =======================================================
     EXPORT ALL APPLIED STUDENTS
  ======================================================= */

  const exportAllApplications =
    () => {

      if (!isAdmin) {

        return;

      }


      if (!applications.length) {

        alert(
          "No student applications found."
        );

        return;

      }


      const rows =
        [...applications]
          .sort(
            (
              a,
              b
            ) => {

              const eventCompare =
                clean(
                  a.eventTitle
                ).localeCompare(
                  clean(
                    b.eventTitle
                  )
                );


              if (
                eventCompare !== 0
              ) {

                return eventCompare;

              }


              return clean(
                a.studentName
              ).localeCompare(
                clean(
                  b.studentName
                )
              );

            }
          )
          .map(
            (
              item,
              index
            ) => ({

              "S.No.":
                index + 1,

              "Event ID":
                item.eventId || "",

              "Event":
                item.eventTitle || "",

              "Opportunity Type":
                typeLabel(
                  item.eventType
                ),

              "Organizer":
                item.eventOrganizer || "",

              "Student Name":
                item.studentName || "",

              "Registration":
                item.registrationCode || "",

              "Roll Number":
                item.rollNumber || "",

              "Email":
                item.email || "",

              "Mobile":
                item.mobile || "",

              "Guardian Mobile":
                item.guardianMobile || "",

              "College":
                item.collegeName || "",

              "Department":
                item.departmentName || "",

              "Branch":
                item.branchName || "",

              "Session":
                item.session || "",

              "Academic Mode":
                item.academicMode || "",

              "Semester / Year":
                item.semesterOrYear || "",

              "Section":
                item.section || "",

              "Application Status":
                item.applicationStatus || "",

              "Payment Required":
                item.payment?.required
                  ? "Yes"
                  : "No",

              "Payment Amount":
                Number(
                  item.payment?.amount || 0
                ),

              "Payment Reference":
                item.payment?.reference || "",

              "Payment Status":
                item.payment?.status || "",

              "Payment Proof URL":
                item.payment?.proofUrl || "",

              "Application Responses":
                JSON.stringify(
                  item.responses || {}
                ),

              "Student ERP Snapshot":
                JSON.stringify(
                  item.studentSnapshot || {}
                ),

              "Note":
                item.note || "",

              "Applied On":
                formatDateTime(
                  item.appliedAt ||
                  item.appliedAtText
                )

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
          key => ({
            wch:
              Math.max(
                14,
                Math.min(
                  key.includes("Snapshot") ||
                  key.includes("Responses")
                    ? 60
                    : 32,
                  key.length + 4
                )
              )
          })
        );


      const workbook =
        XLSX.utils.book_new();


      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Applied Students"
      );


      XLSX.writeFile(
        workbook,
        "All_Event_Applicants.xlsx"
      );

    };


  /* =======================================================
     FLATTEN FULL PROFILE
  ======================================================= */

  const flattenObject =
    (
      object,
      prefix = "",
      result = {}
    ) => {

      Object.entries(
        object ||
        {}
      ).forEach(
        ([
          key,
          value
        ]) => {

          const finalKey =
            prefix
              ? `${prefix}.${key}`
              : key;


          if (
            value &&
            typeof value ===
              "object" &&
            !Array.isArray(
              value
            )
          ) {

            flattenObject(
              value,
              finalKey,
              result
            );

          } else {

            result[
              finalKey
            ] =
              Array.isArray(
                value
              )
                ? JSON.stringify(
                    value
                  )
                : String(
                    value ??
                    ""
                  );

          }

        }
      );


      return result;

    };


  /* =======================================================
     EVENT DETAIL FIELDS
  ======================================================= */

  const selectedDetailFields =

    EVENT_DETAIL_FIELDS[
      eventForm.type
    ] ||
    [];


  /* =======================================================
     PAGE LOADING
  ======================================================= */

  if (
    pageLoading
  ) {

    return (

      <div
        className="d-flex justify-content-center align-items-center"
        style={{
          minHeight:
            "75vh"
        }}
      >

        <div className="text-center">

          <div className="spinner-border text-primary" />

          <div className="mt-3">
            Loading opportunities...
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


      <style>

        {`

          .event-ind-page {
            font-size: 13px;
            color: #26364a;
          }

          .event-card,
          .event-admin-card {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #fff;
            box-shadow: 0 3px 12px rgba(36,56,87,.05);
          }

          .event-card {
            height: 100%;
            overflow: hidden;
          }

          .event-admin-header,
          .event-section-header {
            background: #f7faff;
            border-bottom: 1px solid #e1e8f0;
            padding: 14px 17px;
          }

          .event-title {
            color: #18283e;
            font-size: 15px;
            font-weight: 700;
          }

          .event-subtitle {
            color: #718096;
            font-size: 11px;
            margin-top: 3px;
          }

          .event-label {
            display: block;
            font-size: 12px;
            font-weight: 600;
            color: #34455d;
            margin-bottom: 5px;
          }

          .event-control {
            min-height: 39px;
            font-size: 13px;
            border-color: #ccd8e6;
          }

          .event-banner {
            width: 100%;
            height: 170px;
            object-fit: cover;
            background: #eef4fa;
          }

          .event-placeholder-banner {
            height: 170px;
            background: linear-gradient(135deg,#edf5ff,#f6f9fc);
            display: flex;
            justify-content: center;
            align-items: center;
            font-size: 44px;
          }

          .event-card-body {
            padding: 15px;
          }

          .event-type-badge {
            display: inline-block;
            background: #edf5ff;
            border: 1px solid #d3e3f4;
            color: #315d83;
            padding: 4px 8px;
            font-size: 10px;
            font-weight: 700;
            margin-bottom: 8px;
          }

          .event-detail-chip {
            display: inline-block;
            border: 1px solid #dfe7f0;
            background: #f8fafc;
            padding: 4px 7px;
            font-size: 10px;
            color: #586b80;
            margin: 2px;
          }

          .event-meta-row {
            border-top: 1px solid #edf0f3;
            padding-top: 8px;
            margin-top: 8px;
            font-size: 11px;
          }

          .event-description {
            color: #5f6e7e;
            line-height: 1.65;
            min-height: 60px;
          }

          .application-panel {
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            background: #fff;
            margin-bottom: 12px;
          }

          .application-panel-header {
            background: #f7faff;
            padding: 13px 15px;
            cursor: pointer;
          }

          .applicant-table thead th {
            background: #f5f8fc;
            color: #273a51;
            font-size: 11px;
            white-space: nowrap;
            vertical-align: middle;
          }

          .applicant-table td {
            font-size: 11px;
            vertical-align: middle;
          }

          .student-profile-strip {
            background: #f7faff;
            border: 1px solid #dfe7f0;
            border-radius: 8px;
            padding: 12px;
          }

          .student-profile-strip small {
            color: #718096;
            font-size: 10px;
            display: block;
          }

          .student-profile-strip strong {
            color: #24364e;
            font-size: 12px;
          }

          .event-modal {
            background: rgba(0,0,0,.55);
          }

          .dynamic-field-box {
            border: 1px solid #e1e7ee;
            background: #fafcff;
            padding: 10px;
            margin-bottom: 8px;
          }

        `}

      </style>


      <div className="event-ind-page">


        {/* =====================================================
            BREADCRUMB
        ===================================================== */}

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Student Hub
            </li>

            <li className="breadcrumb-item active">
              Events & Opportunities
            </li>

          </ol>

        </div>


        <div className="content-wrapper">


          {/* =====================================================
              ADMIN CREATE / EDIT
          ===================================================== */}

          {isAdmin && (

            <form
              className="event-admin-card mb-4"
              onSubmit={
                saveEvent
              }
            >

              <div className="event-admin-header">

                <div className="d-flex justify-content-between align-items-center">

                  <div>

                    <div className="event-title">

                      {editingEventId
                        ? "Edit Event / Opportunity"
                        : "Create Event / Opportunity"
                      }

                    </div>

                    <div className="event-subtitle">

                      Event, research, internship, drive, hackathon,
                      workshop, scholarship and other opportunities.

                    </div>

                  </div>


                  <div className="d-flex flex-wrap gap-2">

                    <input
                      ref={
                        importFileRef
                      }
                      type="file"
                      accept=".xlsx,.xls"
                      style={{
                        display: "none"
                      }}
                      onChange={
                        importEvents
                      }
                    />


                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={
                        downloadEventSample
                      }
                    >
                      Download Sample
                    </button>


                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      disabled={
                        importLoading
                      }
                      onClick={() =>
                        importFileRef.current?.click()
                      }
                    >
                      {importLoading
                        ? "Importing..."
                        : "Import Excel"
                      }
                    </button>


                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      onClick={
                        exportEvents
                      }
                      disabled={
                        visibleEvents.length ===
                        0
                      }
                    >
                      Export Events
                    </button>


                    {editingEventId && (

                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={
                          resetEventForm
                        }
                      >
                        Cancel Edit
                      </button>

                    )}

                  </div>

                </div>

              </div>


              <div className="card-body">

                {importResult && (

                  <div
                    className={`alert ${
                      importResult.skipped
                        ? "alert-warning"
                        : "alert-success"
                    } py-2`}
                  >

                    <strong>Last Import:</strong>{" "}
                    Created {importResult.created},{" "}
                    Updated {importResult.updated},{" "}
                    Skipped {importResult.skipped}.

                    {importResult.errors?.length > 0 && (

                      <details className="mt-2">

                        <summary>
                          View import errors
                        </summary>

                        <ul className="mb-0 mt-2">

                          {importResult.errors
                            .slice(0, 20)
                            .map(
                              (error, index) => (

                                <li key={index}>
                                  {error}
                                </li>

                              )
                            )}

                        </ul>

                      </details>

                    )}

                  </div>

                )}

                <div className="row">


                  {/* TITLE */}

                  <div className="col-xl-6 col-md-6 mb-3">

                    <label className="event-label">
                      Title *
                    </label>

                    <input
                      className="form-control event-control"
                      name="title"
                      value={
                        eventForm.title
                      }
                      onChange={
                        handleEventFormChange
                      }
                      required
                    />

                  </div>


                  {/* TYPE */}

                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Opportunity Type
                    </label>

                    <select
                      className="form-control event-control"
                      name="type"
                      value={
                        eventForm.type
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      {OPPORTUNITY_TYPES.map(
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


                  {/* STATUS */}

                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Status
                    </label>

                    <select
                      className="form-control event-control"
                      name="status"
                      value={
                        eventForm.status
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="draft">
                        Draft
                      </option>

                      <option value="published">
                        Published
                      </option>

                      <option value="closed">
                        Closed
                      </option>

                      <option value="archived">
                        Archived
                      </option>

                    </select>

                  </div>


                  {/* ORGANIZER */}

                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Organizer / Company
                    </label>

                    <input
                      className="form-control event-control"
                      name="organizer"
                      value={
                        eventForm.organizer
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  {/* MODE */}

                  <div className="col-xl-2 col-md-6 mb-3">

                    <label className="event-label">
                      Mode
                    </label>

                    <select
                      className="form-control event-control"
                      name="mode"
                      value={
                        eventForm.mode
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="offline">
                        Offline
                      </option>

                      <option value="online">
                        Online
                      </option>

                      <option value="hybrid">
                        Hybrid
                      </option>

                    </select>

                  </div>


                  {/* VENUE */}

                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Venue / Location
                    </label>

                    <input
                      className="form-control event-control"
                      name="venue"
                      value={
                        eventForm.venue
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  {/* MAX APPLICANTS */}

                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Maximum Applicants
                    </label>

                    <input
                      type="number"
                      className="form-control event-control"
                      name="maxApplicants"
                      value={
                        eventForm.maxApplicants
                      }
                      onChange={
                        handleEventFormChange
                      }
                      placeholder="Leave blank for unlimited"
                    />

                  </div>


                  {/* START */}

                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Start Date & Time
                    </label>

                    <input
                      type="datetime-local"
                      className="form-control event-control"
                      name="startDateTime"
                      value={
                        eventForm.startDateTime
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  {/* END */}

                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      End Date & Time
                    </label>

                    <input
                      type="datetime-local"
                      className="form-control event-control"
                      name="endDateTime"
                      value={
                        eventForm.endDateTime
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  {/* DEADLINE */}

                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Application Deadline *
                    </label>

                    <input
                      type="datetime-local"
                      className="form-control event-control"
                      name="applicationDeadline"
                      value={
                        eventForm.applicationDeadline
                      }
                      onChange={
                        handleEventFormChange
                      }
                      required
                    />

                  </div>


                  {/* DESCRIPTION */}

                  <div className="col-xl-8 col-md-12 mb-3">

                    <label className="event-label">
                      Description
                    </label>

                    <textarea
                      className="form-control"
                      rows="4"
                      name="description"
                      value={
                        eventForm.description
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  {/* ELIGIBILITY */}

                  <div className="col-xl-4 col-md-12 mb-3">

                    <label className="event-label">
                      Eligibility / Instructions
                    </label>

                    <textarea
                      className="form-control"
                      rows="4"
                      name="eligibility"
                      value={
                        eventForm.eligibility
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>

                </div>


                {/* =================================================
                    TYPE SPECIFIC FIELDS
                ================================================= */}

                {selectedDetailFields.length > 0 && (

                  <>

                    <hr />

                    <h6 className="mb-3">
                      {typeLabel(
                        eventForm.type
                      )} Details
                    </h6>


                    <div className="row">

                      {selectedDetailFields.map(
                        field => (

                          <div
                            className={
                              field.type ===
                              "textarea"
                                ? "col-xl-6 col-md-12 mb-3"
                                : "col-xl-4 col-md-6 mb-3"
                            }
                            key={
                              field.key
                            }
                          >

                            <label className="event-label">
                              {field.label}
                            </label>


                            {field.type ===
                            "textarea" ? (

                              <textarea
                                className="form-control"
                                rows="3"
                                value={
                                  eventForm
                                    .details?.[
                                      field.key
                                    ] ||
                                  ""
                                }
                                onChange={
                                  e =>
                                    updateDetail(
                                      field.key,
                                      e.target.value
                                    )
                                }
                              />

                            ) : (

                              <input
                                type={
                                  field.type
                                }
                                className="form-control event-control"
                                value={
                                  eventForm
                                    .details?.[
                                      field.key
                                    ] ||
                                  ""
                                }
                                onChange={
                                  e =>
                                    updateDetail(
                                      field.key,
                                      e.target.value
                                    )
                                }
                              />

                            )}

                          </div>

                        )
                      )}

                    </div>

                  </>

                )}


                {/* =================================================
                    PAYMENT
                ================================================= */}

                <hr />


                <div className="row align-items-end">

                  <div className="col-xl-2 col-md-4 mb-3">

                    <div className="form-check mt-4">

                      <input
                        type="checkbox"
                        className="form-check-input"
                        id="paymentRequired"
                        name="paymentRequired"
                        checked={
                          eventForm.paymentRequired
                        }
                        onChange={
                          handleEventFormChange
                        }
                      />

                      <label
                        className="form-check-label"
                        htmlFor="paymentRequired"
                      >
                        Payment Required
                      </label>

                    </div>

                  </div>


                  {eventForm.paymentRequired && (

                    <>

                      <div className="col-xl-3 col-md-4 mb-3">

                        <label className="event-label">
                          Amount
                        </label>

                        <input
                          type="number"
                          className="form-control event-control"
                          name="paymentAmount"
                          value={
                            eventForm.paymentAmount
                          }
                          onChange={
                            handleEventFormChange
                          }
                        />

                      </div>


                      <div className="col-xl-7 col-md-12 mb-3">

                        <label className="event-label">
                          Payment URL *
                        </label>

                        <input
                          type="url"
                          className="form-control event-control"
                          name="paymentUrl"
                          value={
                            eventForm.paymentUrl
                          }
                          onChange={
                            handleEventFormChange
                          }
                          placeholder="https://..."
                        />

                      </div>

                    </>

                  )}

                </div>


                {/* =================================================
                    LINKS / CONTACT
                ================================================= */}

                <div className="row">

                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Banner Image URL
                    </label>

                    <input
                      type="url"
                      className="form-control event-control"
                      name="bannerUrl"
                      value={
                        eventForm.bannerUrl
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Official / Information URL
                    </label>

                    <input
                      type="url"
                      className="form-control event-control"
                      name="externalUrl"
                      value={
                        eventForm.externalUrl
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Contact Person
                    </label>

                    <input
                      className="form-control event-control"
                      name="contactName"
                      value={
                        eventForm.contactName
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Contact Email
                    </label>

                    <input
                      type="email"
                      className="form-control event-control"
                      name="contactEmail"
                      value={
                        eventForm.contactEmail
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>


                  <div className="col-xl-4 col-md-6 mb-3">

                    <label className="event-label">
                      Contact Mobile
                    </label>

                    <input
                      className="form-control event-control"
                      name="contactMobile"
                      value={
                        eventForm.contactMobile
                      }
                      onChange={
                        handleEventFormChange
                      }
                    />

                  </div>

                </div>


                {/* =================================================
                    TARGET AUDIENCE
                ================================================= */}

                <hr />

                <h6>
                  Target Students
                </h6>

                <small className="text-muted">

                  Leave fields blank to make the opportunity available to everyone.

                </small>


                <div className="row mt-3">


                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      College
                    </label>

                    <select
                      className="form-control event-control"
                      name="targetCollegeId"
                      value={
                        eventForm.targetCollegeId
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="">
                        All Colleges
                      </option>

                      {colleges.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Department
                    </label>

                    <select
                      className="form-control event-control"
                      name="targetDepartmentId"
                      value={
                        eventForm.targetDepartmentId
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="">
                        All Departments
                      </option>

                      {targetDepartments.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Branch
                    </label>

                    <select
                      className="form-control event-control"
                      name="targetBranchId"
                      value={
                        eventForm.targetBranchId
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="">
                        All Branches
                      </option>

                      {targetBranches.map(
                        item => (

                          <option
                            key={
                              item.id
                            }
                            value={
                              item.id
                            }
                          >
                            {item.name}
                          </option>

                        )
                      )}

                    </select>

                  </div>


                  <div className="col-xl-3 col-md-6 mb-3">

                    <label className="event-label">
                      Semester / Year
                    </label>

                    <select
                      className="form-control event-control"
                      name="targetSemester"
                      value={
                        eventForm.targetSemester
                      }
                      onChange={
                        handleEventFormChange
                      }
                    >

                      <option value="">
                        All Semester / Year
                      </option>

                      {targetSemesterOptions.map(
                        (
                          item,
                          index
                        ) => (

                          <option
                            key={
                              index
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


                {/* =================================================
                    CUSTOM APPLICATION QUESTIONS
                ================================================= */}

                <hr />


                <div className="d-flex justify-content-between align-items-center mb-3">

                  <div>

                    <h6 className="mb-1">
                      Additional Application Fields
                    </h6>

                    <small className="text-muted">

                      Add different questions according to the opportunity.

                    </small>

                  </div>


                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary"
                    onClick={
                      addCustomApplicationField
                    }
                  >
                    + Add Field
                  </button>

                </div>


                {eventForm.customApplicationFields.map(
                  (
                    field,
                    index
                  ) => (

                    <div
                      className="dynamic-field-box"
                      key={
                        field.id ||
                        index
                      }
                    >

                      <div className="row align-items-end">


                        <div className="col-xl-4 col-md-6 mb-2">

                          <label className="event-label">
                            Field Label
                          </label>

                          <input
                            className="form-control"
                            value={
                              field.label
                            }
                            onChange={
                              e =>
                                updateCustomApplicationField(
                                  index,
                                  "label",
                                  e.target.value
                                )
                            }
                          />

                        </div>


                        <div className="col-xl-2 col-md-6 mb-2">

                          <label className="event-label">
                            Type
                          </label>

                          <select
                            className="form-control"
                            value={
                              field.type
                            }
                            onChange={
                              e =>
                                updateCustomApplicationField(
                                  index,
                                  "type",
                                  e.target.value
                                )
                            }
                          >

                            <option value="text">
                              Text
                            </option>

                            <option value="textarea">
                              Text Area
                            </option>

                            <option value="number">
                              Number
                            </option>

                            <option value="date">
                              Date
                            </option>

                            <option value="url">
                              URL
                            </option>

                            <option value="select">
                              Select
                            </option>

                          </select>

                        </div>


                        {field.type ===
                          "select" && (

                          <div className="col-xl-3 col-md-6 mb-2">

                            <label className="event-label">
                              Options
                            </label>

                            <input
                              className="form-control"
                              placeholder="Option 1, Option 2"
                              value={
                                field.options ||
                                ""
                              }
                              onChange={
                                e =>
                                  updateCustomApplicationField(
                                    index,
                                    "options",
                                    e.target.value
                                  )
                              }
                            />

                          </div>

                        )}


                        <div className="col-xl-2 col-md-3 mb-2">

                          <div className="form-check">

                            <input
                              type="checkbox"
                              className="form-check-input"
                              checked={
                                Boolean(
                                  field.required
                                )
                              }
                              onChange={
                                e =>
                                  updateCustomApplicationField(
                                    index,
                                    "required",
                                    e.target.checked
                                  )
                              }
                            />

                            <label className="form-check-label">
                              Required
                            </label>

                          </div>

                        </div>


                        <div className="col-xl-1 col-md-3 mb-2">

                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            onClick={() =>
                              removeCustomApplicationField(
                                index
                              )
                            }
                          >
                            Remove
                          </button>

                        </div>

                      </div>

                    </div>

                  )
                )}


                {/* =================================================
                    SUBMIT
                ================================================= */}

                <div className="text-end mt-3">

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={
                      loading
                    }
                  >

                    {loading

                      ? "Saving..."

                      : editingEventId

                        ? "Update Opportunity"

                        : "Create Opportunity"
                    }

                  </button>

                </div>

              </div>

            </form>

          )}


          {/* =====================================================
              STUDENT PROFILE STRIP
          ===================================================== */}

          {isStudent &&
            userProfile && (

            <div className="student-profile-strip mb-3">

              <div className="row">

                <div className="col-xl-3 col-md-6 mb-2">

                  <small>
                    Student
                  </small>

                  <strong>

                    {userProfile.name ||
                     userProfile.studentName ||
                     "-"}

                  </strong>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <small>
                    Roll No.
                  </small>

                  <strong>
                    {userProfile.rollNumber || "-"}
                  </strong>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <small>
                    Branch
                  </small>

                  <strong>
                    {userProfile.branchName || "-"}
                  </strong>

                </div>


                <div className="col-xl-2 col-md-6 mb-2">

                  <small>
                    Semester / Year
                  </small>

                  <strong>
                    {getStudentSemester(
                      userProfile
                    ) || "-"}
                  </strong>

                </div>


                <div className="col-xl-3 col-md-6 mb-2">

                  <small>
                    Department
                  </small>

                  <strong>
                    {userProfile.departmentName || "-"}
                  </strong>

                </div>

              </div>

            </div>

          )}


          {/* =====================================================
              SEARCH
          ===================================================== */}

          <div className="event-admin-card mb-3">

            <div className="card-body">

              <div className="row align-items-end">


                <div className="col-xl-6 col-md-6 mb-2">

                  <label className="event-label">
                    Search Opportunity
                  </label>

                  <input
                    className="form-control event-control"
                    placeholder="Search title, organizer, event type..."
                    value={
                      eventSearch
                    }
                    onChange={
                      e =>
                        setEventSearch(
                          e.target.value
                        )
                    }
                  />

                </div>


                <div className="col-xl-3 col-md-3 mb-2">

                  <label className="event-label">
                    Type
                  </label>

                  <select
                    className="form-control event-control"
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

                    {OPPORTUNITY_TYPES.map(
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


                {isAdmin && (

                  <div className="col-xl-3 col-md-3 mb-2">

                    <label className="event-label">
                      Status
                    </label>

                    <select
                      className="form-control event-control"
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

                      <option value="published">
                        Published
                      </option>

                      <option value="draft">
                        Draft
                      </option>

                      <option value="closed">
                        Closed
                      </option>

                      <option value="archived">
                        Archived
                      </option>

                    </select>

                  </div>

                )}

              </div>

            </div>

          </div>


          {/* =====================================================
              EVENT LIST
          ===================================================== */}

          <div className="row">

            {visibleEvents.map(
              event => {

                const alreadyApplied =
                  appliedEventIds.has(
                    event.id
                  );


                const expired =
                  isDeadlineExpired(
                    event
                  );


                const full =
                  event.maxApplicants &&
                  Number(
                    event.applicationCount ||
                    0
                  ) >=
                  Number(
                    event.maxApplicants
                  );


                const eventApplications =

                  applicationsByEvent[
                    event.id
                  ] ||
                  [];


                return (

                  <div
                    className="col-xl-4 col-lg-6 col-md-6 mb-4"
                    key={
                      event.id
                    }
                  >

                    <div className="event-card">


                      {event.bannerUrl ? (

                        <img
                          src={
                            event.bannerUrl
                          }
                          alt={
                            event.title
                          }
                          className="event-banner"
                        />

                      ) : (

                        <div className="event-placeholder-banner">

                          📅

                        </div>

                      )}


                      <div className="event-card-body">


                        <div className="d-flex justify-content-between">

                          <span className="event-type-badge">

                            {typeLabel(
                              event.type
                            )}

                          </span>


                          {isAdmin && (

                            <span
                              className={`badge ${
                                event.status ===
                                "published"
                                  ? "bg-success"
                                  : event.status ===
                                    "draft"
                                    ? "bg-secondary"
                                    : "bg-warning text-dark"
                              }`}
                            >
                              {event.status}
                            </span>

                          )}

                        </div>


                        <h5 className="mb-1">

                          {event.title}

                        </h5>


                        <div className="small text-muted mb-2">

                          {event.organizer ||
                           "Organizer not specified"}

                        </div>


                        <div className="event-description">

                          {event.description ||
                           "No description available."}

                        </div>


                        {/* TYPE DETAILS */}

                        <div className="mt-2">

                          {Object.entries(
                            event.details ||
                            {}
                          )

                            .filter(
                              ([
                                ,
                                value
                              ]) =>
                                clean(value)
                            )

                            .slice(
                              0,
                              5
                            )

                            .map(
                              ([
                                key,
                                value
                              ]) => (

                                <span
                                  className="event-detail-chip"
                                  key={
                                    key
                                  }
                                >
                                  {value}
                                </span>

                              )
                            )}

                        </div>


                        <div className="event-meta-row">

                          <div>

                            <strong>
                              Mode:
                            </strong>{" "}

                            {event.mode ||
                             "-"}

                          </div>


                          <div>

                            <strong>
                              Venue:
                            </strong>{" "}

                            {event.venue ||
                             "-"}

                          </div>


                          <div>

                            <strong>
                              Starts:
                            </strong>{" "}

                            {formatDateTime(
                              event.startDateTime
                            )}

                          </div>


                          <div>

                            <strong>
                              Apply By:
                            </strong>{" "}

                            <span
                              className={
                                expired
                                  ? "text-danger"
                                  : ""
                              }
                            >

                              {formatDateTime(
                                event.applicationDeadline
                              )}

                            </span>

                          </div>


                          {event.paymentRequired && (

                            <div className="mt-1">

                              <strong>
                                Registration Fee:
                              </strong>{" "}

                              ₹{Number(
                                event.paymentAmount ||
                                0
                              ).toLocaleString(
                                "en-IN"
                              )}

                            </div>

                          )}

                        </div>


                        {event.eligibility && (

                          <div className="alert alert-light border py-2 px-2 mt-2 mb-2">

                            <strong>
                              Eligibility:
                            </strong>{" "}

                            {event.eligibility}

                          </div>

                        )}


                        {/* STUDENT */}

                        {isStudent && (

                          <div className="mt-3">

                            <button
                              type="button"
                              className={`btn btn-sm w-100 ${
                                alreadyApplied
                                  ? "btn-success"
                                  : "btn-primary"
                              }`}
                              disabled={
                                alreadyApplied ||
                                expired ||
                                full
                              }
                              onClick={() =>
                                openApplication(
                                  event
                                )
                              }
                            >

                              {alreadyApplied

                                ? "Applied Successfully"

                                : expired

                                  ? "Application Closed"

                                  : full

                                    ? "Applications Full"

                                    : "Apply Now"
                              }

                            </button>

                          </div>

                        )}


                        {/* ADMIN */}

                        {isAdmin && (

                          <div className="d-flex justify-content-between mt-3">

                            <div>

                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary me-1"
                                onClick={() =>
                                  editEvent(
                                    event
                                  )
                                }
                              >
                                Edit
                              </button>


                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() =>
                                  deleteEvent(
                                    event
                                  )
                                }
                              >
                                Delete
                              </button>

                            </div>


                            <span className="badge bg-info">

                              Applications:{" "}

                              {eventApplications.length}

                            </span>

                          </div>

                        )}

                      </div>

                    </div>

                  </div>

                );

              }
            )}


            {visibleEvents.length ===
              0 && (

              <div className="col-12">

                <div className="alert alert-info">

                  No event or opportunity found.

                </div>

              </div>

            )}

          </div>


          {/* =====================================================
              ADMIN APPLICATION PANELS
          ===================================================== */}

          {isAdmin && (

            <div className="mt-3">

              <div className="event-section-header mb-3">

                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">

                  <div>

                    <div className="event-title">
                      Student Applications
                    </div>

                    <div className="event-subtitle">

                      Event-wise list of students who have applied.

                    </div>

                  </div>


                  <div>

                    <span className="badge bg-warning me-2">
                      Total Applied: {applications.length}
                    </span>

                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      disabled={
                        applications.length ===
                        0
                      }
                      onClick={
                        exportAllApplications
                      }
                    >
                      Export All Students
                    </button>

                  </div>

                </div>

              </div>


              {events

                .filter(
                  event =>
                    (
                      applicationsByEvent[
                        event.id
                      ] ||
                      []
                    ).length >
                    0
                )

                .map(
                  event => {

                    const list =

                      applicationsByEvent[
                        event.id
                      ] ||
                      [];


                    const isOpen =
                      openApplicantEvent ===
                      event.id;


                    return (

                      <div
                        className="application-panel"
                        key={
                          event.id
                        }
                      >

                        <div
                          className="application-panel-header"
                          onClick={() =>
                            setOpenApplicantEvent(

                              isOpen
                                ? ""
                                : event.id

                            )
                          }
                        >

                          <div className="d-flex justify-content-between align-items-center">

                            <div>

                              <strong>

                                {isOpen
                                  ? "▼"
                                  : "▶"
                                }

                                {" "}

                                {event.title}

                              </strong>

                              <div className="small text-muted">

                                {typeLabel(
                                  event.type
                                )}

                              </div>

                            </div>


                            <div>

                              <span className="badge bg-warning me-2">

                                {list.length}
                                {" "}
                                Applications

                              </span>


                              <button
                                type="button"
                                className="btn btn-sm btn-success"
                                onClick={
                                  e => {

                                    e.stopPropagation();

                                    exportApplications(
                                      event
                                    );

                                  }
                                }
                              >
                                Export Excel
                              </button>

                            </div>

                          </div>

                        </div>


                        {isOpen && (

                          <div className="p-3 table-responsive">

                            <table className="table table-bordered table-hover applicant-table">

                              <thead>

                                <tr>

                                  <th>#</th>

                                  <th>Student</th>

                                  <th>Reg. / Roll</th>

                                  <th>Branch</th>

                                  <th>Semester</th>

                                  <th>Contact</th>

                                  <th>Applied On</th>

                                  <th>Payment</th>

                                  <th>Status</th>

                                  <th>Details</th>

                                </tr>

                              </thead>


                              <tbody>

                                {list.map(
                                  (
                                    application,
                                    index
                                  ) => (

                                    <tr
                                      key={
                                        application.id
                                      }
                                    >

                                      <td>
                                        {index + 1}
                                      </td>


                                      <td>

                                        <strong>
                                          {application.studentName ||
                                           "-"}
                                        </strong>

                                        <div className="small text-muted">
                                          {application.email ||
                                           "-"}
                                        </div>

                                      </td>


                                      <td>

                                        {application.registrationCode ||
                                         "-"}

                                        <div className="small text-muted">

                                          Roll:{" "}

                                          {application.rollNumber ||
                                           "-"}

                                        </div>

                                      </td>


                                      <td>

                                        {application.branchName ||
                                         "-"}

                                        <div className="small text-muted">

                                          {application.departmentName ||
                                           "-"}

                                        </div>

                                      </td>


                                      <td>

                                        {application.academicMode}

                                        {" "}

                                        {application.semesterOrYear ||
                                         "-"}

                                        <div className="small text-muted">

                                          Section:{" "}

                                          {application.section ||
                                           "-"}

                                        </div>

                                      </td>


                                      <td>

                                        {application.mobile ||
                                         "-"}

                                        <div className="small text-muted">

                                          Guardian:{" "}

                                          {application.guardianMobile ||
                                           "-"}

                                        </div>

                                      </td>


                                      <td>

                                        {formatDateTime(
                                          application.appliedAt ||
                                          application.appliedAtText
                                        )}

                                      </td>


                                      <td
                                        style={{
                                          minWidth:
                                            "180px"
                                        }}
                                      >

                                        {application
                                          .payment
                                          ?.required ? (

                                          <>

                                            <div>

                                              ₹{Number(
                                                application
                                                  .payment
                                                  ?.amount ||
                                                0
                                              ).toLocaleString(
                                                "en-IN"
                                              )}

                                            </div>


                                            <div className="small">

                                              Ref:{" "}

                                              {application
                                                .payment
                                                ?.reference ||
                                               "-"}

                                            </div>


                                            {application
                                              .payment
                                              ?.proofUrl && (

                                              <a
                                                href={
                                                  application
                                                    .payment
                                                    .proofUrl
                                                }
                                                target="_blank"
                                                rel="noreferrer"
                                                className="small"
                                              >
                                                View Proof
                                              </a>

                                            )}


                                            <select
                                              className="form-control form-control-sm mt-1"
                                              value={
                                                application
                                                  .payment
                                                  ?.status ||
                                                "submitted"
                                              }
                                              onChange={
                                                e =>
                                                  updatePaymentStatus(
                                                    application,
                                                    e.target.value
                                                  )
                                              }
                                            >

                                              <option value="submitted">
                                                Submitted
                                              </option>

                                              <option value="verified">
                                                Verified
                                              </option>

                                              <option value="rejected">
                                                Rejected
                                              </option>

                                              <option value="pending">
                                                Pending
                                              </option>

                                            </select>

                                          </>

                                        ) : (

                                          <span className="badge bg-secondary">
                                            Not Required
                                          </span>

                                        )}

                                      </td>


                                      <td
                                        style={{
                                          minWidth:
                                            "160px"
                                        }}
                                      >

                                        <select
                                          className="form-control form-control-sm"
                                          value={
                                            application.applicationStatus ||
                                            "submitted"
                                          }
                                          onChange={
                                            e =>
                                              updateApplicationStatus(
                                                application,
                                                e.target.value
                                              )
                                          }
                                        >

                                          <option value="submitted">
                                            Submitted
                                          </option>

                                          <option value="under_review">
                                            Under Review
                                          </option>

                                          <option value="shortlisted">
                                            Shortlisted
                                          </option>

                                          <option value="selected">
                                            Selected
                                          </option>

                                          <option value="waitlisted">
                                            Waitlisted
                                          </option>

                                          <option value="rejected">
                                            Rejected
                                          </option>

                                          <option value="attended">
                                            Attended
                                          </option>

                                          <option value="completed">
                                            Completed
                                          </option>

                                        </select>

                                      </td>


                                      <td>

                                        <button
                                          type="button"
                                          className="btn btn-sm btn-outline-primary"
                                          onClick={() =>
                                            setProfileApplication(
                                              application
                                            )
                                          }
                                        >
                                          Full Details
                                        </button>

                                      </td>

                                    </tr>

                                  )
                                )}

                              </tbody>

                            </table>

                          </div>

                        )}

                      </div>

                    );

                  }
                )}


              {applications.length ===
                0 && (

                <div className="alert alert-info">
                  No student applications yet.
                </div>

              )}

            </div>

          )}

        </div>

      </div>


      {/* =====================================================
          STUDENT APPLY POPUP
      ===================================================== */}

      {isStudent &&
        applicationEvent && (

        <div className="modal fade show d-block event-modal">

          <div className="modal-dialog modal-lg">

            <form
              className="modal-content"
              onSubmit={
                submitApplication
              }
            >

              <div className="modal-header">

                <div>

                  <h5 className="modal-title">

                    Apply -{" "}

                    {applicationEvent.title}

                  </h5>

                  <small className="text-muted">

                    {typeLabel(
                      applicationEvent.type
                    )}

                  </small>

                </div>


                <button
                  type="button"
                  className="btn-close"
                  onClick={() =>
                    setApplicationEvent(
                      null
                    )
                  }
                />

              </div>


              <div
                className="modal-body"
                style={{
                  maxHeight:
                    "75vh",
                  overflowY:
                    "auto"
                }}
              >


                {/* STUDENT DETAILS */}

                <div className="alert alert-info">

                  <strong>
                    Student:
                  </strong>{" "}

                  {userProfile?.name ||
                   userProfile?.studentName ||
                   "-"}


                  <br />


                  <strong>
                    Registration:
                  </strong>{" "}

                  {userProfile?.registrationCode ||
                   userProfile?.registrationNumber ||
                   "-"}


                  {" | "}


                  <strong>
                    Roll:
                  </strong>{" "}

                  {userProfile?.rollNumber ||
                   "-"}


                  <br />


                  <strong>
                    Branch:
                  </strong>{" "}

                  {userProfile?.branchName ||
                   "-"}


                  {" | "}


                  <strong>
                    Semester:
                  </strong>{" "}

                  {getStudentSemester(
                    userProfile
                  ) ||
                   "-"}

                </div>


                {/* PAYMENT */}

                {applicationEvent
                  .paymentRequired && (

                  <div className="alert alert-warning">

                    <strong>
                      Registration Fee:
                    </strong>{" "}

                    ₹{Number(
                      applicationEvent
                        .paymentAmount ||
                      0
                    ).toLocaleString(
                      "en-IN"
                    )}


                    <br />


                    <a
                      href={
                        applicationEvent.paymentUrl
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm btn-warning mt-2"
                    >
                      Open Payment Page
                    </a>

                  </div>

                )}


                {/* DYNAMIC APPLICATION FIELDS */}

                {getApplicationFields(
                  applicationEvent
                ).map(
                  field => (

                    <div
                      className="mb-3"
                      key={
                        field.key
                      }
                    >

                      <label className="event-label">

                        {field.label}

                        {field.required
                          ? " *"
                          : ""
                        }

                      </label>


                      {field.type ===
                      "textarea" ? (

                        <textarea
                          className="form-control"
                          rows="3"
                          value={
                            applicationForm
                              .responses[
                                field.key
                              ] ||
                            ""
                          }
                          onChange={
                            e =>
                              updateApplicationResponse(
                                field.key,
                                e.target.value
                              )
                          }
                          required={
                            field.required
                          }
                        />

                      ) : field.type ===
                        "select" ? (

                        <select
                          className="form-control"
                          value={
                            applicationForm
                              .responses[
                                field.key
                              ] ||
                            ""
                          }
                          onChange={
                            e =>
                              updateApplicationResponse(
                                field.key,
                                e.target.value
                              )
                          }
                          required={
                            field.required
                          }
                        >

                          <option value="">
                            Select
                          </option>

                          {String(
                            field.options ||
                            ""
                          )
                            .split(",")
                            .map(
                              item =>
                                item.trim()
                            )
                            .filter(Boolean)
                            .map(
                              option => (

                                <option
                                  key={
                                    option
                                  }
                                  value={
                                    option
                                  }
                                >
                                  {option}
                                </option>

                              )
                            )}

                        </select>

                      ) : (

                        <input
                          type={
                            field.type ||
                            "text"
                          }
                          className="form-control"
                          value={
                            applicationForm
                              .responses[
                                field.key
                              ] ||
                            ""
                          }
                          onChange={
                            e =>
                              updateApplicationResponse(
                                field.key,
                                e.target.value
                              )
                          }
                          required={
                            field.required
                          }
                        />

                      )}

                    </div>

                  )
                )}


                {/* PAYMENT REFERENCE */}

                {applicationEvent
                  .paymentRequired && (

                  <>

                    <div className="mb-3">

                      <label className="event-label">

                        Payment Transaction / Reference ID *

                      </label>

                      <input
                        className="form-control"
                        value={
                          applicationForm.paymentReference
                        }
                        onChange={
                          e =>
                            setApplicationForm(
                              prev => ({

                                ...prev,

                                paymentReference:
                                  e.target.value

                              })
                            )
                        }
                        required
                      />

                    </div>


                    <div className="mb-3">

                      <label className="event-label">

                        Payment Proof URL

                      </label>

                      <input
                        type="url"
                        className="form-control"
                        placeholder="Drive / image / receipt URL"
                        value={
                          applicationForm.paymentProofUrl
                        }
                        onChange={
                          e =>
                            setApplicationForm(
                              prev => ({

                                ...prev,

                                paymentProofUrl:
                                  e.target.value

                              })
                            )
                        }
                      />

                    </div>

                  </>

                )}


                {/* NOTE */}

                <div className="mb-3">

                  <label className="event-label">

                    Additional Note

                  </label>

                  <textarea
                    className="form-control"
                    rows="3"
                    value={
                      applicationForm.note
                    }
                    onChange={
                      e =>
                        setApplicationForm(
                          prev => ({

                            ...prev,

                            note:
                              e.target.value

                          })
                        )
                    }
                  />

                </div>


                {/* DECLARATION */}

                <div className="form-check">

                  <input
                    type="checkbox"
                    className="form-check-input"
                    id="eventDeclaration"
                    checked={
                      applicationForm.declaration
                    }
                    onChange={
                      e =>
                        setApplicationForm(
                          prev => ({

                            ...prev,

                            declaration:
                              e.target.checked

                          })
                        )
                    }
                  />

                  <label
                    className="form-check-label"
                    htmlFor="eventDeclaration"
                  >

                    I confirm that the information submitted is correct.

                  </label>

                </div>

              </div>


              <div className="modal-footer">

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setApplicationEvent(
                      null
                    )
                  }
                >
                  Cancel
                </button>


                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    loading
                  }
                >

                  {loading
                    ? "Submitting..."
                    : "Submit Application"
                  }

                </button>

              </div>

            </form>

          </div>

        </div>

      )}


      {/* =====================================================
          ADMIN FULL PROFILE POPUP
      ===================================================== */}

      {isAdmin &&
        profileApplication && (

        <div className="modal fade show d-block event-modal">

          <div className="modal-dialog modal-xl">

            <div className="modal-content">


              <div className="modal-header">

                <div>

                  <h5 className="modal-title">
                    Complete Application Details
                  </h5>

                  <small className="text-muted">

                    {profileApplication.studentName}

                    {" - "}

                    {profileApplication.eventTitle}

                  </small>

                </div>


                <button
                  type="button"
                  className="btn-close"
                  onClick={() =>
                    setProfileApplication(
                      null
                    )
                  }
                />

              </div>


              <div
                className="modal-body"
                style={{
                  maxHeight:
                    "78vh",
                  overflowY:
                    "auto"
                }}
              >


                {/* APPLICATION ANSWERS */}

                <h6>
                  Application Answers
                </h6>


                <div className="table-responsive mb-4">

                  <table className="table table-bordered table-sm">

                    <tbody>

                      {Object.entries(
                        profileApplication.responses ||
                        {}
                      ).map(
                        ([
                          key,
                          value
                        ]) => (

                          <tr key={key}>

                            <th
                              style={{
                                width:
                                  "30%"
                              }}
                            >
                              {key}
                            </th>

                            <td>
                              {String(
                                value ??
                                ""
                              )}
                            </td>

                          </tr>

                        )
                      )}

                    </tbody>

                  </table>

                </div>


                {/* FULL ERP SNAPSHOT */}

                <h6>
                  Complete Student ERP Profile Snapshot
                </h6>


                <div className="table-responsive">

                  <table className="table table-bordered table-sm">

                    <tbody>

                      {Object.entries(

                        flattenObject(

                          profileApplication
                            .studentSnapshot ||
                          {}

                        )

                      ).map(
                        ([
                          key,
                          value
                        ]) => (

                          <tr key={key}>

                            <th
                              style={{
                                width:
                                  "30%"
                              }}
                            >
                              {key}
                            </th>

                            <td>
                              {value || "-"}
                            </td>

                          </tr>

                        )
                      )}

                    </tbody>

                  </table>

                </div>

              </div>


              <div className="modal-footer">

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setProfileApplication(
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


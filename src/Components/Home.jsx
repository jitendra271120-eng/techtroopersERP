import React from "react";
import { NavLink } from "react-router-dom";

const HomePage = () => {

  /* ============================================================
     TECHTROOPERS ERP CUSTOM COLOR PALETTE
  ============================================================ */

  const colors = {
    navy: "#102A43",
    navyDark: "#081C2C",

    blue: "#2864DC",
    blueLight: "#EAF1FF",

    cyan: "#16A6C9",
    cyanLight: "#E8F8FC",

    green: "#1B9C73",
    greenLight: "#EAF8F3",

    orange: "#E58A35",
    orangeLight: "#FFF4E8",

    purple: "#7556C8",
    purpleLight: "#F2EEFC",

    rose: "#D65B78",
    roseLight: "#FFF0F3",

    yellow: "#D4A72C",
    yellowLight: "#FFF9E8",

    teal: "#168C8C",
    tealLight: "#E9F8F8",

    red: "#C85555",
    redLight: "#FFF0F0",

    dark: "#24364B",
    text: "#506176",
    muted: "#7F8C9B",

    light: "#F4F7FA",
    border: "#E4EAF0",
    white: "#FFFFFF",
  };

  /* ============================================================
     MODULES
  ============================================================ */

  const modules = [
    {
      title: "Administration",
      short: "AD",
      description:
        "Users, colleges, departments, roles and permissions.",
      color: colors.blue,
      light: colors.blueLight,
    },

    {
      title: "Academics",
      short: "AC",
      description:
        "Subjects, branches, semesters, sections and curriculum.",
      color: colors.green,
      light: colors.greenLight,
    },

    {
      title: "Students",
      short: "ST",
      description:
        "Student profiles, academics and institutional records.",
      color: colors.cyan,
      light: colors.cyanLight,
    },

    {
      title: "Faculty",
      short: "FC",
      description:
        "Faculty records, mapping, workload and leave.",
      color: colors.orange,
      light: colors.orangeLight,
    },

    {
      title: "Attendance",
      short: "AT",
      description:
        "Student and faculty attendance monitoring.",
      color: colors.teal,
      light: colors.tealLight,
    },

    {
      title: "Timetable",
      short: "TT",
      description:
        "Lectures, faculty, rooms and class schedules.",
      color: colors.purple,
      light: colors.purpleLight,
    },

    {
      title: "Examinations",
      short: "EX",
      description:
        "Exams, marks, results and performance analysis.",
      color: colors.rose,
      light: colors.roseLight,
    },

    {
      title: "Accounts",
      short: "₹",
      description:
        "Fees, dues, payments, receipts and finance.",
      color: colors.green,
      light: colors.greenLight,
    },

    {
      title: "Human Resource",
      short: "HR",
      description:
        "Employees, attendance, leave and HR operations.",
      color: colors.blue,
      light: colors.blueLight,
    },

    {
      title: "Library",
      short: "LB",
      description:
        "Books, members, issue and return management.",
      color: colors.yellow,
      light: colors.yellowLight,
    },

    {
      title: "Sports",
      short: "SP",
      description:
        "Teams, activities, participation and achievements.",
      color: colors.orange,
      light: colors.orangeLight,
    },

    {
      title: "Communication",
      short: "CM",
      description:
        "Email, notices, messages and institutional alerts.",
      color: colors.cyan,
      light: colors.cyanLight,
    },
  ];

  return (
    <div
      className="container-fluid p-0"
      style={{
        backgroundColor: colors.light,
        minHeight: "100vh",
      }}
    >

      {/* ========================================================
          TOP NAVIGATION
      ======================================================== */}

      <div
        style={{
          backgroundColor: colors.white,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div className="container-fluid px-xl-5 px-lg-4 px-3">

          <div
            className="d-flex align-items-center justify-content-between"
            style={{
              minHeight: "72px",
            }}
          >

            {/* BRAND */}

            <div className="d-flex align-items-center">

              <div
                className="d-flex align-items-center justify-content-center me-3"
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "10px",
                  background: `linear-gradient(135deg, ${colors.blue}, ${colors.cyan})`,
                  color: colors.white,
                  fontWeight: "700",
                  fontSize: "13px",
                }}
              >
                TT
              </div>

              <div>

                <div
                  style={{
                    color: colors.navy,
                    fontWeight: "700",
                    fontSize: "17px",
                  }}
                >
                  Techtroopers ERP
                </div>

                <div
                  style={{
                    color: colors.muted,
                    fontSize: "9px",
                    letterSpacing: ".5px",
                  }}
                >
                  ENTERPRISE RESOURCE PLANNING
                </div>

              </div>

            </div>

            {/* ACTIONS */}

            <div className="d-flex align-items-center">

              <NavLink
                to="/emailPanel"
                className="btn btn-sm me-2"
                style={{
                  border: `1px solid ${colors.border}`,
                  color: colors.dark,
                  backgroundColor: colors.white,
                }}
              >
                Email
              </NavLink>

              <NavLink
                to="/login"
                className="btn btn-sm"
                style={{
                  backgroundColor: colors.blue,
                  color: colors.white,
                  border: "none",
                }}
              >
                ERP Login
              </NavLink>

            </div>

          </div>

        </div>
      </div>

      {/* ========================================================
          HERO SECTION
      ======================================================== */}

      <div
        style={{
          background: `
            radial-gradient(
              circle at 75% 25%,
              rgba(22,166,201,.18),
              transparent 25%
            ),
            linear-gradient(
              130deg,
              ${colors.navyDark},
              ${colors.navy}
            )
          `,
        }}
      >

        <div className="container-fluid px-xl-5 px-lg-4 px-3">

          <div
            className="row align-items-center"
            style={{
              minHeight: "500px",
            }}
          >

            {/* ==================================================
                HERO LEFT
            ================================================== */}

            <div className="col-xl-6 col-lg-6 col-md-12 py-5">

              <div
                className="mb-3"
                style={{
                  color: "#6ED3ED",
                  fontSize: "10px",
                  fontWeight: "600",
                  letterSpacing: "2px",
                }}
              >
                SMART INSTITUTIONAL MANAGEMENT
              </div>

              <h1
                style={{
                  color: colors.white,
                  fontWeight: "700",
                  fontSize: "clamp(38px, 5vw, 64px)",
                  lineHeight: "1.08",
                  letterSpacing: "-2px",
                  marginBottom: "20px",
                }}
              >
                Manage your
                <br />

                <span
                  style={{
                    color: "#70D4ED",
                  }}
                >
                  complete institution
                </span>

                <br />

                from one place.
              </h1>

              <p
                style={{
                  color: "#B9C7D5",
                  fontSize: "13px",
                  lineHeight: "1.9",
                  maxWidth: "620px",
                  marginBottom: "28px",
                }}
              >
                Techtroopers ERP connects administration,
                academics, students, faculty, HR, accounts,
                examinations, library, sports and communication
                into one centralized digital ecosystem.
              </p>

              {/* BUTTONS */}

              <div className="d-flex flex-wrap">

                <NavLink
                  to="/login"
                  className="btn me-2 mb-2 px-4"
                  style={{
                    backgroundColor: colors.cyan,
                    color: colors.white,
                    border: "none",
                    minHeight: "42px",
                  }}
                >
                  Login to ERP
                </NavLink>

                <NavLink
                  to="/emailPanel"
                  className="btn mb-2 px-4"
                  style={{
                    backgroundColor: "rgba(255,255,255,.08)",
                    border: "1px solid rgba(255,255,255,.20)",
                    color: colors.white,
                    minHeight: "42px",
                  }}
                >
                  Communication Panel
                </NavLink>

              </div>

              {/* HERO POINTS */}

              <div className="row mt-4">

                <HeroPoint
                  number="01"
                  title="Centralized"
                  text="One ERP"
                  colors={colors}
                />

                <HeroPoint
                  number="02"
                  title="Role Based"
                  text="Secure Access"
                  colors={colors}
                />

                <HeroPoint
                  number="03"
                  title="Connected"
                  text="All Departments"
                  colors={colors}
                />

              </div>

            </div>

            {/* ==================================================
                HERO RIGHT
            ================================================== */}

            <div className="col-xl-6 col-lg-6 col-md-12 py-5">

              <div
                style={{
                  backgroundColor: colors.white,
                  borderRadius: "16px",
                  boxShadow: "0 25px 60px rgba(0,0,0,.25)",
                  overflow: "hidden",
                }}
              >

                {/* MOCK DASHBOARD TOP */}

                <div
                  className="d-flex align-items-center justify-content-between px-3"
                  style={{
                    height: "55px",
                    borderBottom: `1px solid ${colors.border}`,
                  }}
                >

                  <div className="d-flex align-items-center">

                    <div
                      className="d-flex align-items-center justify-content-center me-2"
                      style={{
                        width: "28px",
                        height: "28px",
                        borderRadius: "7px",
                        backgroundColor: colors.blue,
                        color: colors.white,
                        fontSize: "8px",
                        fontWeight: "700",
                      }}
                    >
                      TT
                    </div>

                    <div>

                      <b
                        style={{
                          color: colors.dark,
                          fontSize: "9px",
                        }}
                      >
                        Techtroopers ERP
                      </b>

                      <small
                        className="d-block"
                        style={{
                          color: colors.muted,
                          fontSize: "6px",
                        }}
                      >
                        Institution Overview
                      </small>

                    </div>

                  </div>

                  <span
                    style={{
                      color: colors.green,
                      fontSize: "7px",
                      fontWeight: "600",
                    }}
                  >
                    ● SYSTEM ONLINE
                  </span>

                </div>

                {/* MOCK BODY */}

                <div
                  style={{
                    backgroundColor: "#F6F8FB",
                    padding: "18px",
                  }}
                >

                  <div className="row">

                    <PreviewStat
                      title="Students"
                      value="2,480"
                      color={colors.blue}
                      light={colors.blueLight}
                    />

                    <PreviewStat
                      title="Faculty"
                      value="186"
                      color={colors.orange}
                      light={colors.orangeLight}
                    />

                    <PreviewStat
                      title="Attendance"
                      value="91%"
                      color={colors.green}
                      light={colors.greenLight}
                    />

                    <PreviewStat
                      title="Departments"
                      value="12"
                      color={colors.purple}
                      light={colors.purpleLight}
                    />

                  </div>

                  {/* DASHBOARD CONTENT */}

                  <div className="row">

                    <div className="col-md-8 mb-3">

                      <div
                        style={{
                          backgroundColor: colors.white,
                          border: `1px solid ${colors.border}`,
                          borderRadius: "10px",
                          padding: "15px",
                          minHeight: "170px",
                        }}
                      >

                        <div
                          style={{
                            fontSize: "9px",
                            fontWeight: "600",
                            color: colors.dark,
                          }}
                        >
                          Institution Performance
                        </div>

                        <div
                          style={{
                            color: colors.muted,
                            fontSize: "6px",
                            marginBottom: "18px",
                          }}
                        >
                          Academic session overview
                        </div>

                        <div
                          className="d-flex align-items-end justify-content-between"
                          style={{
                            height: "95px",
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >

                          {[
                            45,
                            68,
                            54,
                            80,
                            65,
                            90,
                            73,
                          ].map((height, index) => (

                            <div
                              key={index}
                              style={{
                                width: "9%",
                                height: `${height}%`,
                                borderRadius: "4px 4px 0 0",
                                background:
                                  index === 5
                                    ? colors.cyan
                                    : colors.blue,
                              }}
                            ></div>

                          ))}

                        </div>

                      </div>

                    </div>

                    <div className="col-md-4 mb-3">

                      <div
                        style={{
                          backgroundColor: colors.white,
                          border: `1px solid ${colors.border}`,
                          borderRadius: "10px",
                          padding: "15px",
                          minHeight: "170px",
                        }}
                      >

                        <div
                          style={{
                            fontSize: "9px",
                            color: colors.dark,
                            fontWeight: "600",
                            marginBottom: "15px",
                          }}
                        >
                          Today's Status
                        </div>

                        <StatusLine
                          title="Classes"
                          value="84%"
                          color={colors.blue}
                          colors={colors}
                        />

                        <StatusLine
                          title="Attendance"
                          value="91%"
                          color={colors.green}
                          colors={colors}
                        />

                        <StatusLine
                          title="Assignments"
                          value="72%"
                          color={colors.orange}
                          colors={colors}
                        />

                      </div>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

      {/* ========================================================
          INFORMATION STRIP
      ======================================================== */}

      <div
        style={{
          backgroundColor: colors.white,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >

        <div className="container-fluid px-xl-5 px-lg-4 px-3">

          <div className="row">

            <InfoStrip
              number="01"
              title="Single ERP"
              description="Centralized Institutional Platform"
              borderColor={colors.blue}
              colors={colors}
            />

            <InfoStrip
              number="02"
              title="Dynamic Roles"
              description="Role & Permission Based Access"
              borderColor={colors.purple}
              colors={colors}
            />

            <InfoStrip
              number="03"
              title="Smart Academics"
              description="Complete Academic Management"
              borderColor={colors.green}
              colors={colors}
            />

            <InfoStrip
              number="04"
              title="Connected Teams"
              description="Students, Faculty & Departments"
              borderColor={colors.cyan}
              colors={colors}
            />

          </div>

        </div>

      </div>

      {/* ========================================================
          MODULE SECTION
      ======================================================== */}

      <div className="container-fluid px-xl-5 px-lg-4 px-3 py-5">

        <div className="row mb-4">

          <div className="col-xl-7 col-lg-8 col-md-12">

            <div
              style={{
                color: colors.blue,
                fontSize: "9px",
                fontWeight: "700",
                letterSpacing: "1.5px",
                marginBottom: "7px",
              }}
            >
              COMPLETE ERP ECOSYSTEM
            </div>

            <h2
              style={{
                color: colors.navy,
                fontWeight: "700",
                marginBottom: "8px",
              }}
            >
              Everything your institution needs.
            </h2>

            <p
              style={{
                color: colors.muted,
                fontSize: "11px",
                lineHeight: "1.7",
              }}
            >
              Every department works independently,
              while staying connected through one
              centralized ERP platform.
            </p>

          </div>

        </div>

        {/* MODULE GRID */}

        <div className="row">

          {modules.map(module => (

            <ModuleCard
              key={module.title}
              {...module}
              colors={colors}
            />

          ))}

        </div>

      </div>

      {/* ========================================================
          ACCESS / SECURITY SECTION
      ======================================================== */}

      <div
        style={{
          backgroundColor: colors.white,
          borderTop: `1px solid ${colors.border}`,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >

        <div className="container-fluid px-xl-5 px-lg-4 px-3 py-5">

          <div className="row align-items-center">

            {/* LEFT */}

            <div className="col-xl-5 col-lg-5 col-md-12 mb-4 mb-lg-0">

              <div
                style={{
                  color: colors.purple,
                  fontSize: "9px",
                  fontWeight: "700",
                  letterSpacing: "1.5px",
                  marginBottom: "8px",
                }}
              >
                SMART ROLE MANAGEMENT
              </div>

              <h2
                style={{
                  color: colors.navy,
                  fontWeight: "700",
                  lineHeight: "1.3",
                }}
              >
                One ERP.
                <br />
                Different experiences.
              </h2>

              <p
                style={{
                  color: colors.muted,
                  fontSize: "11px",
                  lineHeight: "1.8",
                  marginTop: "15px",
                  maxWidth: "500px",
                }}
              >
                Every user receives a personalized
                dashboard according to their role,
                responsibilities and permissions.
              </p>

              <NavLink
                to="/login"
                className="btn mt-2"
                style={{
                  backgroundColor: colors.navy,
                  color: colors.white,
                  border: "none",
                }}
              >
                Access Your Dashboard
              </NavLink>

            </div>

            {/* RIGHT */}

            <div className="col-xl-7 col-lg-7 col-md-12">

              <div className="row">

                <RoleCard
                  role="Super Admin"
                  description="Complete ERP control"
                  color={colors.blue}
                  light={colors.blueLight}
                  colors={colors}
                />

                <RoleCard
                  role="Administration"
                  description="Institution management"
                  color={colors.purple}
                  light={colors.purpleLight}
                  colors={colors}
                />

                <RoleCard
                  role="Faculty"
                  description="Academic management"
                  color={colors.green}
                  light={colors.greenLight}
                  colors={colors}
                />

                <RoleCard
                  role="Student"
                  description="Personal academic portal"
                  color={colors.cyan}
                  light={colors.cyanLight}
                  colors={colors}
                />

                <RoleCard
                  role="Accounts"
                  description="Finance management"
                  color={colors.orange}
                  light={colors.orangeLight}
                  colors={colors}
                />

                <RoleCard
                  role="HR / Department"
                  description="Department operations"
                  color={colors.rose}
                  light={colors.roseLight}
                  colors={colors}
                />

              </div>

            </div>

          </div>

        </div>

      </div>

      {/* ========================================================
          COMMUNICATION SECTION
      ======================================================== */}

      <div className="container-fluid px-xl-5 px-lg-4 px-3 py-5">

        <div
          className="row align-items-center"
          style={{
            background:
              `linear-gradient(
                110deg,
                ${colors.blueLight},
                ${colors.cyanLight}
              )`,
            border: `1px solid ${colors.border}`,
            borderRadius: "16px",
            padding: "30px 20px",
          }}
        >

          <div className="col-xl-8 col-lg-8 col-md-12">

            <div
              style={{
                color: colors.cyan,
                fontSize: "9px",
                fontWeight: "700",
                letterSpacing: "1.4px",
                marginBottom: "7px",
              }}
            >
              ERP COMMUNICATION
            </div>

            <h3
              style={{
                color: colors.navy,
                fontWeight: "700",
              }}
            >
              Keep your institution connected.
            </h3>

            <p
              className="mb-0"
              style={{
                color: colors.text,
                fontSize: "11px",
                lineHeight: "1.7",
              }}
            >
              Send institutional email, notices,
              alerts and communication to students,
              faculty and departments through your
              ERP communication system.
            </p>

          </div>

          <div className="col-xl-4 col-lg-4 col-md-12 text-lg-end mt-3 mt-lg-0">

            <NavLink
              to="/emailPanel"
              className="btn px-4"
              style={{
                backgroundColor: colors.cyan,
                color: colors.white,
                border: "none",
              }}
            >
              Open Communication Panel
            </NavLink>

          </div>

        </div>

      </div>

      {/* ========================================================
          FINAL CTA
      ======================================================== */}

      <div
        style={{
          backgroundColor: colors.navy,
        }}
      >

        <div className="container-fluid px-xl-5 px-lg-4 px-3 py-5">

          <div className="row align-items-center">

            <div className="col-xl-8 col-lg-8 col-md-12">

              <div
                style={{
                  color: "#75CEE3",
                  fontSize: "9px",
                  fontWeight: "600",
                  letterSpacing: "1.5px",
                  marginBottom: "7px",
                }}
              >
                TECHTROOPERS ERP
              </div>

              <h2
                style={{
                  color: colors.white,
                  fontWeight: "700",
                  marginBottom: "8px",
                }}
              >
                Your institution. One connected system.
              </h2>

              <p
                className="mb-0"
                style={{
                  color: "#AEBECE",
                  fontSize: "11px",
                }}
              >
                Secure • Centralized • Role Based •
                Department Connected • Data Driven
              </p>

            </div>

            <div className="col-xl-4 col-lg-4 col-md-12 text-lg-end mt-4 mt-lg-0">

              <NavLink
                to="/login"
                className="btn px-4"
                style={{
                  backgroundColor: colors.cyan,
                  border: "none",
                  color: colors.white,
                }}
              >
                Enter Techtroopers ERP
              </NavLink>

            </div>

          </div>

        </div>

      </div>

      {/* ========================================================
          FOOTER
      ======================================================== */}

      <div
        style={{
          backgroundColor: colors.navyDark,
          borderTop: "1px solid rgba(255,255,255,.06)",
        }}
      >

        <div className="container-fluid px-xl-5 px-lg-4 px-3">

          <div
            className="d-flex flex-wrap align-items-center justify-content-between"
            style={{
              minHeight: "65px",
            }}
          >

            <div
              style={{
                color: "#8FA3B7",
                fontSize: "8px",
              }}
            >
              © {new Date().getFullYear()} Techtroopers ERP
            </div>

            <div
              style={{
                color: "#6F8498",
                fontSize: "8px",
              }}
            >
              Enterprise Resource Planning System
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

/* ============================================================
   HERO POINT
============================================================ */

const HeroPoint = ({
  number,
  title,
  text,
  colors
}) => {
  return (
    <div className="col-md-4 col-sm-4 col-6 mb-3">

      <div className="d-flex align-items-start">

        <div
          className="me-2"
          style={{
            color: "#70D4ED",
            fontSize: "10px",
            fontWeight: "700",
          }}
        >
          {number}
        </div>

        <div>

          <div
            style={{
              color: colors.white,
              fontSize: "9px",
              fontWeight: "600",
            }}
          >
            {title}
          </div>

          <small
            style={{
              color: "#879BAD",
              fontSize: "7px",
            }}
          >
            {text}
          </small>

        </div>

      </div>

    </div>
  );
};

/* ============================================================
   PREVIEW STAT
============================================================ */

const PreviewStat = ({
  title,
  value,
  color,
  light
}) => {
  return (
    <div className="col-md-3 col-6 mb-3">

      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E4EAF0",
          borderRadius: "9px",
          padding: "11px",
        }}
      >

        <div
          style={{
            width: "22px",
            height: "22px",
            borderRadius: "6px",
            backgroundColor: light,
            marginBottom: "8px",
          }}
        ></div>

        <small
          style={{
            color: "#7F8C9B",
            fontSize: "6px",
          }}
        >
          {title}
        </small>

        <div
          style={{
            color,
            fontWeight: "700",
            fontSize: "14px",
          }}
        >
          {value}
        </div>

      </div>

    </div>
  );
};

/* ============================================================
   STATUS LINE
============================================================ */

const StatusLine = ({
  title,
  value,
  color,
  colors
}) => {
  return (
    <div className="mb-3">

      <div
        className="d-flex justify-content-between mb-1"
        style={{
          color: colors.muted,
          fontSize: "6px",
        }}
      >
        <span>
          {title}
        </span>

        <span>
          {value}
        </span>
      </div>

      <div
        style={{
          height: "5px",
          backgroundColor: "#E9EDF2",
          borderRadius: "10px",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: value,
            height: "100%",
            backgroundColor: color,
            borderRadius: "10px",
          }}
        ></div>
      </div>

    </div>
  );
};

/* ============================================================
   INFORMATION STRIP
============================================================ */

const InfoStrip = ({
  number,
  title,
  description,
  borderColor,
  colors
}) => {
  return (
    <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">

      <div
        className="d-flex align-items-center"
        style={{
          minHeight: "105px",
          borderLeft: `3px solid ${borderColor}`,
          paddingLeft: "18px",
        }}
      >

        <div
          className="me-3"
          style={{
            color: borderColor,
            fontSize: "18px",
            fontWeight: "700",
          }}
        >
          {number}
        </div>

        <div>

          <div
            style={{
              color: colors.dark,
              fontSize: "10px",
              fontWeight: "600",
            }}
          >
            {title}
          </div>

          <small
            style={{
              color: colors.muted,
              fontSize: "7px",
            }}
          >
            {description}
          </small>

        </div>

      </div>

    </div>
  );
};

/* ============================================================
   MODULE CARD
============================================================ */

const ModuleCard = ({
  title,
  short,
  description,
  color,
  light,
  colors
}) => {
  return (
    <div className="col-xl-3 col-lg-4 col-md-6 col-sm-12 mb-3">

      <div
        className="h-100"
        style={{
          backgroundColor: colors.white,
          border: `1px solid ${colors.border}`,
          borderRadius: "12px",
          padding: "18px",
        }}
      >

        <div
          className="d-flex align-items-center justify-content-center mb-3"
          style={{
            width: "40px",
            height: "40px",
            borderRadius: "10px",
            backgroundColor: light,
            color,
            fontWeight: "700",
            fontSize: "10px",
          }}
        >
          {short}
        </div>

        <h6
          style={{
            color: colors.dark,
            fontWeight: "600",
            marginBottom: "7px",
          }}
        >
          {title}
        </h6>

        <p
          className="mb-0"
          style={{
            color: colors.muted,
            fontSize: "9px",
            lineHeight: "1.7",
          }}
        >
          {description}
        </p>

      </div>

    </div>
  );
};

/* ============================================================
   ROLE CARD
============================================================ */

const RoleCard = ({
  role,
  description,
  color,
  light,
  colors
}) => {
  return (
    <div className="col-md-6 mb-3">

      <div
        className="d-flex align-items-center"
        style={{
          backgroundColor: colors.white,
          border: `1px solid ${colors.border}`,
          borderRadius: "10px",
          padding: "14px",
        }}
      >

        <div
          className="d-flex align-items-center justify-content-center me-3"
          style={{
            width: "38px",
            height: "38px",
            minWidth: "38px",
            borderRadius: "10px",
            backgroundColor: light,
            color,
            fontSize: "10px",
            fontWeight: "700",
          }}
        >
          {role.substring(0, 2).toUpperCase()}
        </div>

        <div>

          <div
            style={{
              color: colors.dark,
              fontSize: "9px",
              fontWeight: "600",
            }}
          >
            {role}
          </div>

          <small
            style={{
              color: colors.muted,
              fontSize: "7px",
            }}
          >
            {description}
          </small>

        </div>

      </div>

    </div>
  );
};

export default HomePage;
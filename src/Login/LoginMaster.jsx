import React, { useState } from "react";

import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDoc,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../firebase/firebase";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import { roleRoutes } from "../Utils/roleRoutes";


const LoginMasterPage = () => {
  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const navigate =
    useNavigate();


  /* =========================================================
     ERROR MESSAGE
  ========================================================= */

  const getFriendlyError = (error) => {
    switch (error?.code) {
      case "auth/invalid-credential":
        return "Invalid email address or password.";

      case "auth/user-not-found":
        return "No account found with this email.";

      case "auth/wrong-password":
        return "Incorrect password.";

      case "auth/invalid-email":
        return "Please enter a valid email address.";

      case "auth/too-many-requests":
        return "Too many attempts. Please try again later.";

      case "auth/network-request-failed":
        return "Network error. Check your internet connection.";

      case "auth/user-disabled":
        return "This account has been disabled.";

      default:
        return (
          error?.message ||
          "Unable to login. Please try again."
        );
    }
  };


  /* =========================================================
     LOGIN
  ========================================================= */

  const handleLogin = async (e) => {
    e.preventDefault();

    setMessage("");

    const cleanEmail =
      email.trim();


    if (!cleanEmail || !password) {
      setMessage(
        "Please enter your email address and password."
      );

      return;
    }


    try {
      setLoading(true);


      /* =====================================================
         FIREBASE LOGIN
      ===================================================== */

      const userCredential =
        await signInWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );


      const uid =
        userCredential.user.uid;


      /* =====================================================
         FETCH ERP USER
      ===================================================== */

      const userRef =
        doc(
          db,
          "users",
          uid
        );


      const userSnap =
        await getDoc(
          userRef
        );


      if (!userSnap.exists()) {
        await signOut(auth);

        setMessage(
          "ERP user profile was not found. Please contact administrator."
        );

        return;
      }


      const userData =
        userSnap.data();


      /* =====================================================
         STATUS
      ===================================================== */

      const status =
        String(
          userData.status || ""
        )
          .trim()
          .toLowerCase();


      if (status !== "active") {
        await signOut(auth);

        setMessage(
          "Your ERP account is inactive. Please contact administrator."
        );

        return;
      }


      /* =====================================================
         ROLE

         Supports:
         role: "faculty"

         OR

         roles: ["faculty"]
      ===================================================== */

      const userRole =
        userData.role ||
        (
          Array.isArray(
            userData.roles
          )
            ? userData.roles[0]
            : ""
        );


      if (!userRole) {
        await signOut(auth);

        setMessage(
          "No ERP role has been assigned to this account."
        );

        return;
      }


      /* =====================================================
         ROLE ROUTE
      ===================================================== */

      const routes =
        await roleRoutes();


      const route =
        routes[userRole] ||
        routes[
          String(userRole)
            .toLowerCase()
        ];


      if (!route) {
        await signOut(auth);

        setMessage(
          `Dashboard is not configured for role "${userRole}".`
        );

        return;
      }


      /* =====================================================
         SESSION
      ===================================================== */

      localStorage.setItem(
        "role",
        userRole
      );


      localStorage.setItem(
        "erpUser",
        JSON.stringify({
          uid,

          name:
            userData.name || "",

          email:
            userData.email ||
            userCredential.user.email ||
            "",

          role:
            userRole,

          roles:
            userData.roles ||
            [userRole],
        })
      );


      /* =====================================================
         REDIRECT
      ===================================================== */

      navigate(
        route,
        {
          replace: true,
        }
      );

    } catch (error) {
      console.error(
        "ERP Login Error:",
        error
      );

      setMessage(
        getFriendlyError(error)
      );

    } finally {
      setLoading(false);
    }
  };


  return (
    <>
      <div className="erp-login">

        {/* =====================================================
            LEFT
        ====================================================== */}

        <section className="erp-login-left">

          <div className="erp-decoration-one"></div>

          <div className="erp-left-content">

            {/* BRAND */}

            <div className="erp-brand">

              <div className="erp-logo">
                TT
              </div>

              <div>

                <strong>
                  Techtroopers ERP
                </strong>

                <span>
                  Enterprise Resource Planning System
                </span>

              </div>

            </div>


            {/* HERO */}

            <div className="erp-hero">

              <span className="erp-label">
                SMART INSTITUTION MANAGEMENT
              </span>

              <h1>
                One ERP.
                <br />

                <span>
                  Complete Institution.
                </span>
              </h1>

              <p>
                Manage academics, students, faculty,
                accounts, HR, examinations and
                institutional operations from one
                secure platform.
              </p>

            </div>


            {/* SIMPLE FEATURES */}

            <div className="erp-features">

              <Feature
                number="01"
                title="Centralized"
                text="One system for all departments"
              />

              <Feature
                number="02"
                title="Role Based"
                text="Personalized dashboard access"
              />

              <Feature
                number="03"
                title="Secure"
                text="Controlled ERP permissions"
              />

            </div>


            {/* BOTTOM */}

            <div className="erp-left-bottom">

              <div className="erp-online">
                <span></span>

                ERP System Online
              </div>

              <div>
                Academics • Administration • Finance • HR
              </div>

            </div>

          </div>

        </section>


        {/* =====================================================
            RIGHT LOGIN
        ====================================================== */}

        <section className="erp-login-right">

          <div className="login-box">

            {/* MOBILE BRAND */}

            <div className="mobile-brand">

              <div className="mobile-logo">
                TT
              </div>

              <div>

                <strong>
                  Techtroopers ERP
                </strong>

                <span>
                  Enterprise Resource Planning
                </span>

              </div>

            </div>


            {/* HEADER */}

            <div className="login-heading">

              <span>
                SECURE ERP ACCESS
              </span>

              <h2>
                Welcome back
              </h2>

              <p>
                Sign in with your institutional
                credentials to continue.
              </p>

            </div>


            {/* ERROR */}

            {message && (

              <div className="login-error">

                <div>
                  !
                </div>

                <span>
                  {message}
                </span>

              </div>

            )}


            {/* LOGIN FORM */}

            <form
              onSubmit={
                handleLogin
              }
            >

              {/* EMAIL */}

              <div className="form-field">

                <label>
                  Email Address
                </label>

                <div className="input-wrapper">

                  <span className="field-icon">
                    <EmailIcon />
                  </span>

                  <input
                    type="email"

                    placeholder="Enter your email address"

                    value={email}

                    disabled={loading}

                    autoComplete="email"

                    onChange={
                      e =>
                        setEmail(
                          e.target.value
                        )
                    }
                  />

                </div>

              </div>


              {/* PASSWORD */}

              <div className="form-field">

                <div className="field-header">

                  <label>
                    Password
                  </label>

                  <Link to="/forgot-password">
                    Forgot password?
                  </Link>

                </div>


                <div className="input-wrapper">

                  <span className="field-icon">
                    <LockIcon />
                  </span>


                  <input
                    type={
                      showPassword
                        ? "text"
                        : "password"
                    }

                    placeholder="Enter your password"

                    value={password}

                    disabled={loading}

                    autoComplete="current-password"

                    onChange={
                      e =>
                        setPassword(
                          e.target.value
                        )
                    }
                  />


                  <button
                    type="button"

                    className="show-password"

                    onClick={() =>
                      setShowPassword(
                        previous =>
                          !previous
                      )
                    }
                  >

                    {showPassword
                      ? <EyeOffIcon />
                      : <EyeIcon />}

                  </button>

                </div>

              </div>


              {/* LOGIN */}

              <button
                type="submit"

                className="login-btn"

                disabled={loading}
              >

                {loading ? (

                  <>
                    <span className="login-loader"></span>

                    Signing in...
                  </>

                ) : (

                  <>
                    Login to ERP

                    <span className="login-arrow">
                      →
                    </span>
                  </>

                )}

              </button>

            </form>


            {/* SECURITY */}

            <div className="security-box">

              <div className="security-icon">
                <ShieldIcon />
              </div>

              <div>

                <strong>
                  Secure role-based login
                </strong>

                <p>
                  Your ERP role automatically
                  determines your dashboard and
                  available modules.
                </p>

              </div>

            </div>


            {/* FOOTER */}

            <div className="login-footer">

              © {new Date().getFullYear()} Techtroopers ERP

              <span>
                Secure Institutional Access
              </span>

            </div>

          </div>

        </section>

      </div>


      {/* =====================================================
          CSS
      ====================================================== */}

      <style>{`

        * {
          box-sizing: border-box;
        }

        html,
        body,
        #root {
          width: 100%;
          height: 100%;
          margin: 0;
        }

        body {
          overflow: hidden;
        }


        /* ==================================================
           MAIN
        ================================================== */

        .erp-login {
          width: 100%;
          height: 100vh;

          display: grid;

          grid-template-columns:
            56% 44%;

          overflow: hidden;

          font-family:
            "Poppins",
            "Inter",
            -apple-system,
            BlinkMacSystemFont,
            "Segoe UI",
            sans-serif;
        }


        /* ==================================================
           LEFT
        ================================================== */

        .erp-login-left {
          position: relative;

          height: 100vh;

          overflow: hidden;

          display: flex;

          padding:
            clamp(30px, 4vh, 48px)
            clamp(40px, 4vw, 68px);

          color: white;

          background:
            radial-gradient(
              circle at 90% 12%,
              rgba(52,150,255,.18),
              transparent 28%
            ),
            linear-gradient(
              145deg,
              #07192f 0%,
              #0b2c5c 52%,
              #104773 100%
            );
        }


        .erp-decoration-one {
          position: absolute;

          width: 420px;
          height: 420px;

          right: -180px;
          bottom: -210px;

          border-radius: 50%;

          border:
            70px solid
            rgba(255,255,255,.035);
        }


        .erp-left-content {
          position: relative;

          z-index: 2;

          width: 100%;

          max-width: 900px;

          margin: auto;

          display: flex;

          flex-direction: column;
        }


        /* ==================================================
           BRAND
        ================================================== */

        .erp-brand {
          display: flex;

          align-items: center;

          gap: 15px;

          margin-bottom:
            clamp(28px, 5vh, 55px);
        }


        .erp-logo {
          width: 52px;
          height: 52px;

          flex: none;

          display: flex;

          align-items: center;

          justify-content: center;

          border-radius: 13px;

          background: #ffffff;

          color: #1766da;

          font-size: 14px;

          font-weight: 800;

          box-shadow:
            0 14px 35px
            rgba(0,0,0,.18);
        }


        .erp-brand strong {
          display: block;

          font-size: 20px;

          font-weight: 700;
        }


        .erp-brand span {
          display: block;

          margin-top: 2px;

          color:
            rgba(255,255,255,.56);

          font-size: 10px;

          letter-spacing: .3px;
        }


        /* ==================================================
           HERO
        ================================================== */

        .erp-hero {
          max-width: 760px;
        }


        .erp-label {
          display: block;

          margin-bottom: 12px;

          color: #6bc8f5;

          font-size: 11px;

          font-weight: 700;

          letter-spacing: 1.8px;
        }


        .erp-hero h1 {
          margin: 0;

          color: #ffffff;

          font-size:
            clamp(
              44px,
              4.3vw,
              66px
            );

          line-height: 1.06;

          font-weight: 750;

          letter-spacing: -2px;
        }


        .erp-hero h1 span {
          color: #6cc0ff;
        }


        .erp-hero p {
          max-width: 700px;

          margin:
            clamp(18px, 2.5vh, 26px)
            0;

          color:
            rgba(255,255,255,.69);

          font-size: 15px;

          line-height: 1.8;
        }


        /* ==================================================
           FEATURES
        ================================================== */

        .erp-features {
          display: grid;

          grid-template-columns:
            repeat(3, 1fr);

          gap: 13px;

          margin-top:
            clamp(8px, 1.5vh, 16px);
        }


        .erp-feature {
          padding:
            clamp(14px, 2vh, 19px);

          border:
            1px solid
            rgba(255,255,255,.12);

          background:
            rgba(255,255,255,.065);

          border-radius: 12px;
        }


        .erp-feature-number {
          margin-bottom: 13px;

          color: #68c5f2;

          font-size: 11px;

          font-weight: 700;
        }


        .erp-feature strong {
          display: block;

          margin-bottom: 4px;

          font-size: 14px;

          font-weight: 600;
        }


        .erp-feature p {
          margin: 0;

          color:
            rgba(255,255,255,.55);

          font-size: 11px;

          line-height: 1.5;
        }


        /* ==================================================
           LEFT BOTTOM
        ================================================== */

        .erp-left-bottom {
          margin-top:
            clamp(20px, 4vh, 45px);

          padding-top: 16px;

          display: flex;

          align-items: center;

          justify-content: space-between;

          gap: 15px;

          border-top:
            1px solid
            rgba(255,255,255,.09);

          color:
            rgba(255,255,255,.48);

          font-size: 10px;
        }


        .erp-online {
          display: flex;

          align-items: center;

          gap: 8px;

          color: #8de7ba;
        }


        .erp-online > span {
          width: 8px;
          height: 8px;

          display: block;

          border-radius: 50%;

          background: #42d98c;

          box-shadow:
            0 0 0 4px
            rgba(66,217,140,.12);
        }


        /* ==================================================
           RIGHT
        ================================================== */

        .erp-login-right {
          height: 100vh;

          overflow: hidden;

          padding:
            clamp(30px, 5vh, 60px)
            clamp(40px, 5vw, 75px);

          display: flex;

          align-items: center;

          justify-content: center;

          background:
            linear-gradient(
              180deg,
              #ffffff,
              #fafcff
            );
        }


        .login-box {
          width: 100%;

          max-width: 500px;
        }


        .mobile-brand {
          display: none;
        }


        /* ==================================================
           LOGIN HEADING
        ================================================== */

        .login-heading {
          margin-bottom:
            clamp(22px, 3vh, 32px);
        }


        .login-heading > span {
          display: block;

          margin-bottom: 9px;

          color: #1767db;

          font-size: 11px;

          font-weight: 700;

          letter-spacing: 1.6px;
        }


        .login-heading h2 {
          margin: 0;

          color: #11243c;

          font-size:
            clamp(
              34px,
              3vw,
              42px
            );

          line-height: 1.18;

          letter-spacing: -1.2px;

          font-weight: 700;
        }


        .login-heading p {
          margin:
            10px 0 0;

          color: #728094;

          font-size: 14px;

          line-height: 1.65;
        }


        /* ==================================================
           ERROR
        ================================================== */

        .login-error {
          margin-bottom: 20px;

          padding: 13px;

          display: flex;

          align-items: flex-start;

          gap: 10px;

          border:
            1px solid #f1d6d6;

          border-radius: 10px;

          background: #fff5f5;

          color: #a44141;

          font-size: 12px;

          line-height: 1.5;
        }


        .login-error > div {
          flex: none;

          width: 22px;
          height: 22px;

          display: flex;

          align-items: center;

          justify-content: center;

          border:
            1px solid #c26565;

          border-radius: 50%;

          font-weight: 700;
        }


        /* ==================================================
           FIELDS
        ================================================== */

        .form-field {
          margin-bottom:
            clamp(16px, 2.3vh, 22px);
        }


        .form-field label {
          display: block;

          margin-bottom: 8px;

          color: #293d55;

          font-size: 14px;

          font-weight: 600;
        }


        .field-header {
          display: flex;

          align-items: center;

          justify-content: space-between;
        }


        .field-header a {
          margin-bottom: 8px;

          color: #1767db;

          font-size: 12px;

          font-weight: 500;

          text-decoration: none;
        }


        .field-header a:hover {
          text-decoration: underline;
        }


        .input-wrapper {
          position: relative;

          height:
            clamp(
              52px,
              6vh,
              58px
            );

          display: flex;

          align-items: center;
        }


        .input-wrapper input {
          width: 100%;
          height: 100%;

          padding:
            0 50px;

          outline: none;

          border:
            1px solid #d6dfe9;

          border-radius: 11px;

          background: #fbfcfe;

          color: #263b54;

          font-family: inherit;

          font-size: 14px;

          transition:
            .2s ease;
        }


        .input-wrapper input::placeholder {
          color: #9da9b8;
        }


        .input-wrapper input:focus {
          background: #ffffff;

          border-color: #3a80e4;

          box-shadow:
            0 0 0 4px
            rgba(58,128,228,.09);
        }


        .field-icon {
          position: absolute;

          z-index: 2;

          left: 16px;

          display: flex;

          color: #718299;
        }


        .field-icon svg {
          width: 20px;
          height: 20px;
        }


        .show-password {
          position: absolute;

          right: 14px;

          padding: 4px;

          display: flex;

          border: none;

          background: none;

          color: #718299;

          cursor: pointer;
        }


        .show-password svg {
          width: 20px;
          height: 20px;
        }


        /* ==================================================
           BUTTON
        ================================================== */

        .login-btn {
          width: 100%;

          height:
            clamp(
              52px,
              6vh,
              58px
            );

          margin-top: 2px;

          border: none;

          border-radius: 11px;

          display: flex;

          align-items: center;

          justify-content: center;

          gap: 12px;

          background:
            linear-gradient(
              105deg,
              #176ae4,
              #1854bb
            );

          color: #ffffff;

          font-family: inherit;

          font-size: 14px;

          font-weight: 600;

          cursor: pointer;

          box-shadow:
            0 12px 25px
            rgba(23,106,228,.18);

          transition:
            .2s ease;
        }


        .login-btn:hover:not(:disabled) {
          transform:
            translateY(-1px);

          box-shadow:
            0 15px 30px
            rgba(23,106,228,.25);
        }


        .login-btn:disabled {
          cursor: not-allowed;

          opacity: .7;
        }


        .login-arrow {
          font-size: 20px;
        }


        .login-loader {
          width: 18px;
          height: 18px;

          border-radius: 50%;

          border:
            2px solid
            rgba(255,255,255,.35);

          border-top-color:
            #ffffff;

          animation:
            loaderSpin
            .7s
            linear infinite;
        }


        @keyframes loaderSpin {
          to {
            transform:
              rotate(360deg);
          }
        }


        /* ==================================================
           SECURITY
        ================================================== */

        .security-box {
          margin-top:
            clamp(18px, 3vh, 28px);

          padding: 15px;

          display: flex;

          gap: 12px;

          border:
            1px solid #e3e9f0;

          border-radius: 11px;

          background: #f8fafe;
        }


        .security-icon {
          flex: none;

          width: 40px;
          height: 40px;

          display: flex;

          align-items: center;

          justify-content: center;

          border-radius: 9px;

          background: #e9f2ff;

          color: #1768dc;
        }


        .security-icon svg {
          width: 20px;
          height: 20px;
        }


        .security-box strong {
          display: block;

          margin-bottom: 3px;

          color: #33475f;

          font-size: 13px;

          font-weight: 600;
        }


        .security-box p {
          margin: 0;

          color: #7d8998;

          font-size: 11px;

          line-height: 1.55;
        }


        /* ==================================================
           FOOTER
        ================================================== */

        .login-footer {
          margin-top:
            clamp(18px, 3vh, 30px);

          padding-top: 15px;

          display: flex;

          align-items: center;

          justify-content: space-between;

          gap: 15px;

          border-top:
            1px solid #e8edf2;

          color: #98a4b2;

          font-size: 10px;
        }


        /* ==================================================
           SHORT LAPTOP HEIGHT
        ================================================== */

        @media(
          max-height: 760px
        ) and (
          min-width: 901px
        ) {

          .erp-login-left {
            padding-top: 22px;
            padding-bottom: 22px;
          }

          .erp-brand {
            margin-bottom: 22px;
          }

          .erp-logo {
            width: 46px;
            height: 46px;
          }

          .erp-hero h1 {
            font-size: 42px;
          }

          .erp-hero p {
            margin:
              12px 0;

            font-size: 13px;
          }

          .erp-feature {
            padding: 12px;
          }

          .erp-feature-number {
            margin-bottom: 7px;
          }

          .erp-feature p {
            font-size: 10px;
          }

          .erp-left-bottom {
            margin-top: 16px;
          }

          .erp-login-right {
            padding-top: 25px;
            padding-bottom: 25px;
          }

          .login-heading {
            margin-bottom: 18px;
          }

          .login-heading h2 {
            font-size: 34px;
          }

          .login-heading p {
            font-size: 12px;
          }

          .form-field {
            margin-bottom: 14px;
          }

          .input-wrapper {
            height: 50px;
          }

          .login-btn {
            height: 50px;
          }

          .security-box {
            margin-top: 15px;

            padding: 11px;
          }

          .security-box p {
            font-size: 10px;
          }

          .login-footer {
            margin-top: 15px;
          }

        }


        /* ==================================================
           TABLET
        ================================================== */

        @media(max-width: 1100px) {

          .erp-login {
            grid-template-columns:
              52% 48%;
          }

          .erp-login-left {
            padding:
              30px 35px;
          }

          .erp-features {
            grid-template-columns: 1fr;
          }

          .erp-feature {
            display: flex;

            align-items: center;

            gap: 12px;
          }

          .erp-feature-number {
            margin: 0;
          }

          .erp-left-bottom {
            display: none;
          }

        }


        /* ==================================================
           MOBILE
        ================================================== */

        @media(max-width: 850px) {

          body {
            overflow: auto;
          }

          .erp-login {
            display: block;

            height: auto;

            min-height: 100vh;

            overflow: visible;
          }

          .erp-login-left {
            display: none;
          }

          .erp-login-right {
            width: 100%;

            min-height: 100vh;

            height: auto;

            overflow: visible;

            padding:
              28px 20px;

            align-items: flex-start;
          }

          .login-box {
            max-width: 520px;

            margin: auto;
          }

          .mobile-brand {
            display: flex;

            align-items: center;

            gap: 12px;

            margin:
              5px 0 50px;
          }

          .mobile-logo {
            width: 48px;
            height: 48px;

            display: flex;

            align-items: center;

            justify-content: center;

            border-radius: 11px;

            background:
              linear-gradient(
                135deg,
                #176ae4,
                #164598
              );

            color: #ffffff;

            font-size: 13px;

            font-weight: 700;
          }

          .mobile-brand strong {
            display: block;

            color: #182c44;

            font-size: 16px;
          }

          .mobile-brand span {
            display: block;

            margin-top: 2px;

            color: #8996a7;

            font-size: 10px;
          }

        }


        /* ==================================================
           MOBILE SMALL
        ================================================== */

        @media(max-width: 480px) {

          .erp-login-right {
            padding:
              22px 16px 28px;
          }

          .mobile-brand {
            margin-bottom: 38px;
          }

          .login-heading h2 {
            font-size: 31px;
          }

          .login-heading p {
            font-size: 13px;
          }

          .login-footer {
            flex-direction: column;

            align-items: flex-start;

            gap: 3px;
          }

        }

      `}</style>
    </>
  );
};


/* ============================================================
   FEATURE
============================================================ */

const Feature = ({
  number,
  title,
  text,
}) => {
  return (
    <div className="erp-feature">

      <div className="erp-feature-number">
        {number}
      </div>

      <div>

        <strong>
          {title}
        </strong>

        <p>
          {text}
        </p>

      </div>

    </div>
  );
};


/* ============================================================
   EMAIL ICON
============================================================ */

const EmailIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect
      x="3"
      y="5"
      width="18"
      height="14"
      rx="2"
    />

    <path d="m3 7 9 6 9-6" />
  </svg>
);


/* ============================================================
   LOCK ICON
============================================================ */

const LockIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect
      x="5"
      y="10"
      width="14"
      height="10"
      rx="2"
    />

    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);


/* ============================================================
   EYE ICON
============================================================ */

const EyeIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />

    <circle
      cx="12"
      cy="12"
      r="2.5"
    />
  </svg>
);


/* ============================================================
   EYE OFF ICON
============================================================ */

const EyeOffIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 3l18 18" />

    <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />

    <path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c5.5 0 9 5 9 5" />

    <path d="M6.6 6.6C4.4 8.1 3 10 3 10s3.5 5 9 5c1 0 1.9-.2 2.7-.4" />
  </svg>
);


/* ============================================================
   SHIELD ICON
============================================================ */

const ShieldIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 3 5 6v5c0 4.5 2.8 8.2 7 10 4.2-1.8 7-5.5 7-10V6l-7-3Z" />

    <path d="m9 12 2 2 4-4" />
  </svg>
);


export default LoginMasterPage;
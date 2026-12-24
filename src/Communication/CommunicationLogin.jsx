import React, {
  useEffect,
  useState
} from "react";

import {
  browserSessionPersistence,
  RecaptchaVerifier,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut
} from "firebase/auth";

import {
  collection,
  getDocs,
  limit,
  query,
  where
} from "firebase/firestore";

import {
  useNavigate
} from "react-router-dom";

import {
  communicationAuth,
  db
} from "../firebase/firebase";

export const CommunicationLogin = () => {

  const navigate = useNavigate();

  // ================= LOGIN METHOD =================

  const [loginMethod, setLoginMethod] =
    useState("email");

  // ================= EMAIL LOGIN =================

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  // ================= MOBILE LOGIN =================

  const [mobileNumber, setMobileNumber] =
    useState("");

  const [otp, setOtp] =
    useState("");

  const [
    confirmationResult,
    setConfirmationResult
  ] = useState(null);

  const [otpSent, setOtpSent] =
    useState(false);

  // ================= GENERAL =================

  const [loading, setLoading] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [messageType, setMessageType] =
    useState("");

  // ================= CLEAN RECAPTCHA =================

  useEffect(() => {

    return () => {

      clearRecaptchaVerifier();
    };

  }, []);

  // ================= ALERT MESSAGE =================

  const showMessage = (
    type,
    text
  ) => {

    setMessageType(type);
    setMessage(text);
  };

  const clearMessage = () => {

    setMessageType("");
    setMessage("");
  };

  // ================= NORMALIZE MOBILE =================

  const normalizeMobileNumber = (
    value
  ) => {

    let digits = String(value || "")
      .replace(/\D/g, "");

    if (
      digits.length === 12 &&
      digits.startsWith("91")
    ) {

      digits = digits.substring(2);
    }

    return digits.slice(-10);
  };

  // ================= PHONE VARIANTS =================

  const getPhoneVariants = (
    phone
  ) => {

    const cleanMobile =
      normalizeMobileNumber(phone);

    if (
      cleanMobile.length !== 10
    ) {

      return [];
    }

    return [
      cleanMobile,
      `91${cleanMobile}`,
      `+91${cleanMobile}`
    ];
  };

  // ================= SEARCH USER BY FIELD =================

  const searchUserByField =
    async (
      fieldName,
      fieldValues
    ) => {

      for (
        const fieldValue of fieldValues
      ) {

        if (!fieldValue) {
          continue;
        }

        const userQuery = query(
          collection(db, "users"),
          where(
            fieldName,
            "==",
            fieldValue
          ),
          limit(1)
        );

        const userSnapshot =
          await getDocs(userQuery);

        if (!userSnapshot.empty) {

          const userDocument =
            userSnapshot.docs[0];

          return {
            id: userDocument.id,
            ...userDocument.data()
          };
        }
      }

      return null;
    };

  // ================= FIND USER BY AUTH UID =================

  const findUserByAuthenticationUID =
    async firebaseUser => {

      let userProfile =
        await searchUserByField(
          "uid",
          [firebaseUser.uid]
        );

      if (userProfile) {
        return userProfile;
      }

      userProfile =
        await searchUserByField(
          "authUid",
          [firebaseUser.uid]
        );

      if (userProfile) {
        return userProfile;
      }

      userProfile =
        await searchUserByField(
          "communicationAuthUid",
          [firebaseUser.uid]
        );

      return userProfile;
    };

  // ================= FIND USER BY EMAIL =================

  const findUserByEmail =
    async firebaseUser => {

      const authenticationEmail =
        firebaseUser?.email || email;

      if (!authenticationEmail) {
        return null;
      }

      const cleanEmail =
        authenticationEmail
          .trim()
          .toLowerCase();

      let userProfile =
        await searchUserByField(
          "email",
          [
            authenticationEmail.trim(),
            cleanEmail
          ]
        );

      if (userProfile) {
        return userProfile;
      }

      userProfile =
        await searchUserByField(
          "emailLower",
          [cleanEmail]
        );

      return userProfile;
    };

  // ================= FIND USER BY MOBILE =================

  const findUserByMobile =
    async firebaseUser => {

      const authenticationPhone =
        firebaseUser?.phoneNumber ||
        mobileNumber;

      const phoneVariants =
        getPhoneVariants(
          authenticationPhone
        );

      if (!phoneVariants.length) {
        return null;
      }

      const supportedPhoneFields = [
        "phone",
        "mobile",
        "mobileNumber",
        "phoneNumber",
        "contactNumber"
      ];

      for (
        const fieldName of
        supportedPhoneFields
      ) {

        const userProfile =
          await searchUserByField(
            fieldName,
            phoneVariants
          );

        if (userProfile) {
          return userProfile;
        }
      }

      return null;
    };

  // ================= FIND ERP USER =================

  const findERPUser =
    async (
      firebaseUser,
      method
    ) => {

      /*
        First try Firebase UID fields in case some new users
        are already connected with Authentication.
      */

      let userProfile =
        await findUserByAuthenticationUID(
          firebaseUser
        );

      if (userProfile) {
        return userProfile;
      }

      /*
        Your current users collection has auto-generated
        document IDs, therefore search by email or phone.
      */

      if (method === "email") {

        userProfile =
          await findUserByEmail(
            firebaseUser
          );
      }

      if (method === "mobile") {

        userProfile =
          await findUserByMobile(
            firebaseUser
          );
      }

      /*
        Final fallback allows either field to locate the
        same ERP profile.
      */

      if (!userProfile) {

        userProfile =
          await findUserByEmail(
            firebaseUser
          );
      }

      if (!userProfile) {

        userProfile =
          await findUserByMobile(
            firebaseUser
          );
      }

      return userProfile;
    };

  // ================= VERIFY ERP USER =================

  const verifyERPUser =
    async (
      firebaseUser,
      method
    ) => {

      const userProfile =
        await findERPUser(
          firebaseUser,
          method
        );

      if (!userProfile) {

        await signOut(
          communicationAuth
        );

        throw new Error(
          method === "mobile"
            ? "This mobile number is authenticated by Firebase, but it is not available in the ERP users collection."
            : "This email is authenticated by Firebase, but it is not available in the ERP users collection."
        );
      }

      const userStatus =
        String(
          userProfile.status || ""
        ).toLowerCase();

      if (
        userStatus === "inactive" ||
        userStatus === "disabled"
      ) {

        await signOut(
          communicationAuth
        );

        throw new Error(
          "Your ERP account is inactive. Please contact the administrator."
        );
      }

      return userProfile;
    };

  // ================= SAVE COMMUNICATION SESSION =================

  const saveCommunicationSession =
    (
      firebaseUser,
      userProfile,
      method
    ) => {

      /*
        communicationUserId is the actual random Firestore
        document ID shown in your users collection.
      */

      sessionStorage.setItem(
        "communicationAuthenticated",
        "true"
      );

      sessionStorage.setItem(
        "communicationUserId",
        userProfile.id
      );

      sessionStorage.setItem(
        "communicationAuthUid",
        firebaseUser.uid
      );

      sessionStorage.setItem(
        "communicationLoginMethod",
        method
      );

      sessionStorage.setItem(
        "communicationUserName",
        userProfile.name || ""
      );

      sessionStorage.setItem(
        "communicationUserEmail",
        userProfile.email || ""
      );

      sessionStorage.setItem(
        "communicationUserRole",
        userProfile.role || ""
      );
    };

  // ================= COMPLETE LOGIN =================

  const completeCommunicationLogin =
    async (
      firebaseUser,
      method
    ) => {

      const userProfile =
        await verifyERPUser(
          firebaseUser,
          method
        );

      saveCommunicationSession(
        firebaseUser,
        userProfile,
        method
      );

      showMessage(
        "success",
        "Login successful. Opening communication panel..."
      );

      navigate(
        "/communication/home",
        {
          replace: true
        }
      );
    };

  // ================= EMAIL LOGIN =================

  const handleEmailLogin =
    async event => {

      event.preventDefault();

      clearMessage();

      if (!email.trim()) {

        return showMessage(
          "danger",
          "Please enter your registered email address."
        );
      }

      if (!password) {

        return showMessage(
          "danger",
          "Please enter your password."
        );
      }

      setLoading(true);

      try {

        await setPersistence(
          communicationAuth,
          browserSessionPersistence
        );

        const userCredential =
          await signInWithEmailAndPassword(
            communicationAuth,
            email.trim(),
            password
          );

        await completeCommunicationLogin(
          userCredential.user,
          "email"
        );

      } catch (error) {

        console.error(
          "Communication email login error:",
          error
        );

        let errorText =
          error.message ||
          "Unable to login.";

        if (
          error.code ===
          "auth/invalid-credential"
        ) {

          errorText =
            "Invalid email address or password.";
        }

        if (
          error.code ===
          "auth/user-disabled"
        ) {

          errorText =
            "This Firebase account has been disabled.";
        }

        if (
          error.code ===
          "auth/too-many-requests"
        ) {

          errorText =
            "Too many login attempts. Please try again later.";
        }

        showMessage(
          "danger",
          errorText
        );

      } finally {

        setLoading(false);
      }
    };

  // ================= CLEAR RECAPTCHA =================

  const clearRecaptchaVerifier =
    () => {

      try {

        if (
          window
            .communicationRecaptchaVerifier
        ) {

          window
            .communicationRecaptchaVerifier
            .clear();
        }

      } catch (error) {

        console.error(
          "reCAPTCHA clear error:",
          error
        );
      }

      delete window
        .communicationRecaptchaVerifier;
    };

  // ================= CREATE RECAPTCHA =================

  const createRecaptchaVerifier =
    async () => {

      clearRecaptchaVerifier();

      window
        .communicationRecaptchaVerifier =
        new RecaptchaVerifier(
          communicationAuth,
          "communication-recaptcha-container",
          {
            size: "invisible",

            callback: () => {

              console.log(
                "Communication reCAPTCHA completed."
              );
            },

            "expired-callback": () => {

              showMessage(
                "warning",
                "reCAPTCHA expired. Please request OTP again."
              );
            }
          }
        );

      await window
        .communicationRecaptchaVerifier
        .render();

      return window
        .communicationRecaptchaVerifier;
    };

  // ================= SEND FIREBASE OTP =================

  const sendFirebaseOTP =
    async () => {

      clearMessage();

      const cleanMobile =
        normalizeMobileNumber(
          mobileNumber
        );

      if (
        cleanMobile.length !== 10
      ) {

        return showMessage(
          "danger",
          "Please enter a valid 10-digit mobile number."
        );
      }

      setLoading(true);

      try {

        await setPersistence(
          communicationAuth,
          browserSessionPersistence
        );

        const appVerifier =
          await createRecaptchaVerifier();

        const completePhoneNumber =
          `+91${cleanMobile}`;

        const result =
          await signInWithPhoneNumber(
            communicationAuth,
            completePhoneNumber,
            appVerifier
          );

        setConfirmationResult(
          result
        );

        setOtp("");
        setOtpSent(true);

        showMessage(
          "success",
          `Firebase OTP has been sent to ${completePhoneNumber}.`
        );

      } catch (error) {

        console.error(
          "Firebase phone OTP error:",
          error
        );

        clearRecaptchaVerifier();

        let errorText =
          error.message ||
          "Unable to send Firebase OTP.";

        if (
          error.code ===
          "auth/invalid-phone-number"
        ) {

          errorText =
            "The entered mobile number is invalid.";
        }

        if (
          error.code ===
          "auth/too-many-requests"
        ) {

          errorText =
            "Too many OTP requests. Please try again later.";
        }

        if (
          error.code ===
          "auth/quota-exceeded"
        ) {

          errorText =
            "Firebase SMS quota has been exceeded.";
        }

        if (
          error.code ===
          "auth/captcha-check-failed"
        ) {

          errorText =
            "reCAPTCHA verification failed. Please try again.";
        }

        if (
          error.code ===
          "auth/operation-not-allowed"
        ) {

          errorText =
            "Phone Authentication is not enabled in Firebase Console.";
        }

        showMessage(
          "danger",
          errorText
        );

      } finally {

        setLoading(false);
      }
    };

  const handleSendOTP =
    async event => {

      event.preventDefault();

      await sendFirebaseOTP();
    };

  // ================= VERIFY OTP =================

  const handleVerifyOTP =
    async event => {

      event.preventDefault();

      clearMessage();

      if (!confirmationResult) {

        return showMessage(
          "danger",
          "OTP session was not found. Please send OTP again."
        );
      }

      if (!/^\d{6}$/.test(otp)) {

        return showMessage(
          "danger",
          "Please enter the complete 6-digit OTP."
        );
      }

      setLoading(true);

      try {

        const userCredential =
          await confirmationResult
            .confirm(otp);

        await completeCommunicationLogin(
          userCredential.user,
          "mobile"
        );

      } catch (error) {

        console.error(
          "Firebase OTP verification error:",
          error
        );

        let errorText =
          error.message ||
          "Unable to verify OTP.";

        if (
          error.code ===
          "auth/invalid-verification-code"
        ) {

          errorText =
            "The entered OTP is incorrect.";
        }

        if (
          error.code ===
          "auth/code-expired"
        ) {

          errorText =
            "The OTP has expired. Please request another OTP.";
        }

        showMessage(
          "danger",
          errorText
        );

      } finally {

        setLoading(false);
      }
    };

  // ================= RESEND OTP =================

  const handleResendOTP =
    async () => {

      setOtp("");
      setOtpSent(false);
      setConfirmationResult(null);

      clearRecaptchaVerifier();

      await sendFirebaseOTP();
    };

  // ================= CHANGE MOBILE =================

  const handleChangeMobile =
    () => {

      setMobileNumber("");
      setOtp("");
      setOtpSent(false);
      setConfirmationResult(null);

      clearRecaptchaVerifier();
      clearMessage();
    };

  // ================= CHANGE LOGIN METHOD =================

  const handleLoginMethodChange =
    method => {

      setLoginMethod(method);

      setOtp("");
      setOtpSent(false);
      setConfirmationResult(null);

      clearRecaptchaVerifier();
      clearMessage();
    };

  return (
    <div className="container-fluid">

      {/* ================= PAGE HEADER ================= */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            ERP
          </li>

          <li className="breadcrumb-item">
            Communication
          </li>

          <li className="breadcrumb-item active">
            Login
          </li>

        </ol>

      </div>

      {/* ================= CONTENT ================= */}

      <div className="content-wrapper">

        <div className="row gutters justify-content-center">

          <div className="col-xl-5 col-lg-6 col-md-8 col-sm-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    TechTrooper Communication Login
                  </u>

                </div>

              </div>

              <div className="card-body">

                <div className="text-center mb-4">

                  <h4>
                    Welcome to Communication
                  </h4>

                  <p className="text-muted mb-0">

                    Login using email and password or
                    Firebase mobile OTP.

                  </p>

                </div>

                {/* ================= LOGIN METHOD ================= */}

                <div className="row mb-4">

                  <div className="col-md-6 mb-2">

                    <button
                      type="button"
                      className={
                        loginMethod === "email"
                          ? "btn btn-primary btn-block"
                          : "btn btn-outline-primary btn-block"
                      }
                      onClick={() =>
                        handleLoginMethodChange(
                          "email"
                        )
                      }
                    >
                      Email & Password
                    </button>

                  </div>

                  <div className="col-md-6 mb-2">

                    <button
                      type="button"
                      className={
                        loginMethod === "mobile"
                          ? "btn btn-primary btn-block"
                          : "btn btn-outline-primary btn-block"
                      }
                      onClick={() =>
                        handleLoginMethodChange(
                          "mobile"
                        )
                      }
                    >
                      Mobile OTP
                    </button>

                  </div>

                </div>

                {/* ================= MESSAGE ================= */}

                {message && (

                  <div
                    className={`alert alert-${messageType}`}
                  >
                    {message}
                  </div>

                )}

                {/* ================= EMAIL FORM ================= */}

                {loginMethod === "email" && (

                  <form
                    onSubmit={
                      handleEmailLogin
                    }
                  >

                    <div className="form-group">

                      <label>
                        Registered Email
                      </label>

                      <input
                        type="email"
                        className="form-control"
                        placeholder="Enter registered email"
                        value={email}
                        autoComplete="email"
                        onChange={event =>
                          setEmail(
                            event.target.value
                          )
                        }
                      />

                    </div>

                    <div className="form-group">

                      <label>
                        Password
                      </label>

                      <input
                        type="password"
                        className="form-control"
                        placeholder="Enter password"
                        value={password}
                        autoComplete="current-password"
                        onChange={event =>
                          setPassword(
                            event.target.value
                          )
                        }
                      />

                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={loading}
                    >

                      {loading
                        ? "Logging in..."
                        : "Login with Email"}

                    </button>

                  </form>

                )}

                {/* ================= MOBILE FORM ================= */}

                {loginMethod === "mobile" &&
                !otpSent && (

                  <form
                    onSubmit={
                      handleSendOTP
                    }
                  >

                    <div className="form-group">

                      <label>
                        Registered Mobile Number
                      </label>

                      <div className="input-group">

                        <div className="input-group-prepend">

                          <span className="input-group-text">
                            +91
                          </span>

                        </div>

                        <input
                          type="text"
                          className="form-control"
                          placeholder="Enter 10-digit mobile number"
                          value={mobileNumber}
                          maxLength={10}
                          inputMode="numeric"
                          autoComplete="tel"
                          onChange={event =>
                            setMobileNumber(
                              event.target.value
                                .replace(/\D/g, "")
                                .slice(0, 10)
                            )
                          }
                        />

                      </div>

                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={loading}
                    >

                      {loading
                        ? "Sending OTP..."
                        : "Send Firebase OTP"}

                    </button>

                  </form>

                )}

                {/* ================= VERIFY OTP ================= */}

                {loginMethod === "mobile" &&
                otpSent && (

                  <form
                    onSubmit={
                      handleVerifyOTP
                    }
                  >

                    <div className="alert alert-info">

                      OTP sent to:

                      <strong className="ml-2">

                        +91{" "}
                        {normalizeMobileNumber(
                          mobileNumber
                        )}

                      </strong>

                      <button
                        type="button"
                        className="btn btn-sm btn-link"
                        onClick={
                          handleChangeMobile
                        }
                      >
                        Change
                      </button>

                    </div>

                    <div className="form-group">

                      <label>
                        Enter 6-Digit OTP
                      </label>

                      <input
                        type="text"
                        className="form-control text-center"
                        placeholder="Enter OTP"
                        value={otp}
                        maxLength={6}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        onChange={event =>
                          setOtp(
                            event.target.value
                              .replace(/\D/g, "")
                              .slice(0, 6)
                          )
                        }
                      />

                    </div>

                    <button
                      type="submit"
                      className="btn btn-success btn-block"
                      disabled={loading}
                    >

                      {loading
                        ? "Verifying..."
                        : "Verify OTP & Login"}

                    </button>

                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-block mt-2"
                      disabled={loading}
                      onClick={
                        handleResendOTP
                      }
                    >
                      Resend OTP
                    </button>

                  </form>

                )}

                {/* ================= FIREBASE RECAPTCHA ================= */}

                <div
                  id="communication-recaptcha-container"
                />

              </div>

              <div className="card-footer text-center">

                <small className="text-muted">

                  Only users present in the ERP users
                  collection can access communication.

                </small>

              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

export default CommunicationLogin;
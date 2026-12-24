import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import emailjs from "@emailjs/browser";

import {
  collection,
  getDocs,
  doc,
  getDoc
} from "firebase/firestore";

import {
  onAuthStateChanged
} from "firebase/auth";

import {
  useNavigate
} from "react-router-dom";

import {
  auth,
  db
} from "../firebase/firebase";


/* ============================================================
   EMAILJS CONFIGURATION
============================================================ */

const SERVICE_ID = "service_v8i4hah";
const TEMPLATE_ID = "template_r85qcnl";
const PUBLIC_KEY = "PeC_7mc6HDu8lr_VZ";

const MAX_RECIPIENTS_PER_MAIL = 50;


/* ============================================================
   HELPERS
============================================================ */

const normalizeEmail = email =>
  String(email || "")
    .trim()
    .toLowerCase();


const isValidEmail = email =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    normalizeEmail(email)
  );


const uniqueEmails = emails => [
  ...new Set(
    emails
      .map(normalizeEmail)
      .filter(Boolean)
  )
];


const splitEmails = value =>
  uniqueEmails(
    String(value || "")
      .split(/[,;\n]+/)
      .map(email =>
        email.trim()
      )
  );


const getUserRoles = user => {

  if (
    Array.isArray(user?.roles) &&
    user.roles.length > 0
  ) {
    return user.roles;
  }

  if (user?.role) {
    return [user.role];
  }

  return [];
};


const formatRole = role =>
  String(role || "")
    .replaceAll("_", " ")
    .replace(
      /\b\w/g,
      character =>
        character.toUpperCase()
    );


const getRoleLabel = user => {

  const roles =
    getUserRoles(user);

  if (!roles.length) {
    return "ERP User";
  }

  return roles
    .map(formatRole)
    .join(", ");
};


const userToRecipient = user => ({
  id: user.id,

  userId: user.id,

  name:
    user.name ||
    user.displayName ||
    "ERP User",

  email:
    normalizeEmail(
      user.email
    ),

  role:
    getRoleLabel(user),

  department:
    user.departmentName ||
    user.department ||
    user.collegeName ||
    "",

  registered: true
});


const emailToRecipient = email => ({
  id:
    `manual-${normalizeEmail(email)}`,

  userId: null,

  name: "",

  email:
    normalizeEmail(email),

  role: "",

  department: "",

  registered: false
});


/* ============================================================
   RECIPIENT FIELD
============================================================ */

const RecipientField = ({
  label,
  recipients,
  setRecipients,
  users,
  loadingUsers,
  excludedEmails = [],
  required = false,
  placeholder,
  helpText
}) => {

  const [
    searchText,
    setSearchText
  ] = useState("");

  const [
    showSuggestions,
    setShowSuggestions
  ] = useState(false);

  const [
    errorMessage,
    setErrorMessage
  ] = useState("");


  /* ==========================================================
     SELECTED EMAIL SET
  ========================================================== */

  const selectedEmailSet =
    useMemo(
      () =>
        new Set(
          recipients.map(
            recipient =>
              normalizeEmail(
                recipient.email
              )
          )
        ),
      [recipients]
    );


  const excludedEmailSet =
    useMemo(
      () =>
        new Set(
          excludedEmails.map(
            normalizeEmail
          )
        ),
      [excludedEmails]
    );


  const normalizedSearch =
    searchText
      .trim()
      .toLowerCase();


  /* ==========================================================
     SEARCH ERP USERS
  ========================================================== */

  const matchingUsers =
    useMemo(() => {

      if (!normalizedSearch) {
        return [];
      }

      return users
        .filter(user => {

          const email =
            normalizeEmail(
              user.email
            );

          if (!email) {
            return false;
          }

          if (
            selectedEmailSet.has(email) ||
            excludedEmailSet.has(email)
          ) {
            return false;
          }


          const searchableText = [

            user.name,

            user.displayName,

            user.email,

            ...(getUserRoles(user)),

            user.collegeName,

            user.departmentName,

            user.branchName,

            user.mobile,

            user.facultyCode,

            user.employeeId,

            user.rollNumber,

            user.enrollmentNumber,

            user.status

          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();


          return searchableText.includes(
            normalizedSearch
          );

        })
        .slice(0, 20);

    }, [
      users,
      normalizedSearch,
      selectedEmailSet,
      excludedEmailSet
    ]);


  /* ==========================================================
     EXACT USER
  ========================================================== */

  const exactRegisteredUser =
    useMemo(() => {

      const enteredEmail =
        normalizeEmail(
          searchText
        );

      return users.find(
        user =>
          normalizeEmail(
            user.email
          ) === enteredEmail
      );

    }, [
      users,
      searchText
    ]);


  const canAddManualEmail =
    isValidEmail(searchText) &&
    !exactRegisteredUser &&
    !selectedEmailSet.has(
      normalizeEmail(searchText)
    ) &&
    !excludedEmailSet.has(
      normalizeEmail(searchText)
    );


  /* ==========================================================
     ADD RECIPIENT
  ========================================================== */

  const addRecipient =
    recipient => {

      const email =
        normalizeEmail(
          recipient.email
        );


      if (!isValidEmail(email)) {

        setErrorMessage(
          "Please enter a valid email address."
        );

        return;
      }


      if (
        selectedEmailSet.has(email)
      ) {

        setErrorMessage(
          "This recipient is already selected."
        );

        return;
      }


      if (
        excludedEmailSet.has(email)
      ) {

        setErrorMessage(
          "This recipient already exists in To, Cc or Bcc."
        );

        return;
      }


      setRecipients(
        previous => [
          ...previous,
          {
            ...recipient,
            email
          }
        ]
      );


      setSearchText("");

      setShowSuggestions(false);

      setErrorMessage("");
    };


  /* ==========================================================
     ADD EMAIL
  ========================================================== */

  const addEmailAddress =
    email => {

      const normalized =
        normalizeEmail(email);


      const registeredUser =
        users.find(
          user =>
            normalizeEmail(
              user.email
            ) === normalized
        );


      if (registeredUser) {

        addRecipient(
          userToRecipient(
            registeredUser
          )
        );

      } else {

        addRecipient(
          emailToRecipient(
            normalized
          )
        );

      }
    };


  /* ==========================================================
     ADD ENTERED EMAILS
  ========================================================== */

  const addEnteredEmails = (
    value = searchText
  ) => {

    const emailList =
      splitEmails(value);


    if (!emailList.length) {
      return;
    }


    const invalidEmails =
      emailList.filter(
        email =>
          !isValidEmail(email)
      );


    if (invalidEmails.length) {

      setErrorMessage(
        `Invalid email: ${invalidEmails.join(
          ", "
        )}`
      );

      return;
    }


    const newRecipients =
      [];


    emailList.forEach(email => {

      if (
        selectedEmailSet.has(email) ||
        excludedEmailSet.has(email)
      ) {
        return;
      }


      const user =
        users.find(
          currentUser =>
            normalizeEmail(
              currentUser.email
            ) === email
        );


      newRecipients.push(
        user
          ? userToRecipient(user)
          : emailToRecipient(email)
      );

    });


    if (!newRecipients.length) {

      setErrorMessage(
        "All entered email addresses are already selected."
      );

      return;
    }


    setRecipients(
      previous => [
        ...previous,
        ...newRecipients
      ]
    );


    setSearchText("");

    setShowSuggestions(false);

    setErrorMessage("");
  };


  /* ==========================================================
     REMOVE
  ========================================================== */

  const removeRecipient =
    email => {

      const normalized =
        normalizeEmail(email);


      setRecipients(
        previous =>
          previous.filter(
            recipient =>
              normalizeEmail(
                recipient.email
              ) !== normalized
          )
      );

    };


  /* ==========================================================
     KEYBOARD
  ========================================================== */

  const handleKeyDown =
    event => {

      if (
        event.key === "Enter" ||
        event.key === "," ||
        event.key === ";"
      ) {

        event.preventDefault();

        if (searchText.trim()) {
          addEnteredEmails();
        }

        return;
      }


      if (
        event.key === "Backspace" &&
        !searchText &&
        recipients.length
      ) {

        removeRecipient(
          recipients[
            recipients.length - 1
          ].email
        );

      }

    };


  const handlePaste =
    event => {

      const pasted =
        event.clipboardData.getData(
          "text"
        );


      if (/[,;\n]/.test(pasted)) {

        event.preventDefault();

        addEnteredEmails(
          pasted
        );

      }

    };


  return (

    <div className="mb-3">

      <label className="form-label fw-semibold">

        {label}

        {required && (
          <span className="text-danger">
            {" "}*
          </span>
        )}

      </label>


      <div className="position-relative">

        <div className="form-control d-flex flex-wrap align-items-center gap-2 p-2">

          {recipients.map(
            recipient => (

              <span
                key={
                  `${label}-${recipient.email}`
                }
                className={
                  recipient.registered
                    ? "badge text-bg-primary d-flex align-items-center gap-2 p-2"
                    : "badge text-bg-secondary d-flex align-items-center gap-2 p-2"
                }
              >

                <span>

                  {recipient.name
                    ? `${recipient.name} <${recipient.email}>`
                    : recipient.email}

                </span>


                {recipient.registered && (

                  <span className="badge text-bg-light">

                    ERP

                  </span>

                )}


                <button
                  type="button"
                  className="btn btn-sm border-0 p-0 text-white"

                  onClick={() =>
                    removeRecipient(
                      recipient.email
                    )
                  }
                >
                  ×
                </button>

              </span>

            )
          )}


          <input
            type="text"

            className="border-0 flex-grow-1"

            style={{
              outline: "none",
              minWidth: "220px"
            }}

            value={searchText}

            placeholder={
              recipients.length
                ? ""
                : placeholder
            }

            autoComplete="off"

            onChange={event => {

              setSearchText(
                event.target.value
              );

              setShowSuggestions(
                Boolean(
                  event.target.value.trim()
                )
              );

              setErrorMessage("");

            }}

            onFocus={() => {

              if (searchText.trim()) {

                setShowSuggestions(
                  true
                );

              }

            }}

            onBlur={() => {

              window.setTimeout(
                () =>
                  setShowSuggestions(
                    false
                  ),
                200
              );

            }}

            onKeyDown={
              handleKeyDown
            }

            onPaste={
              handlePaste
            }
          />

        </div>


        {/* SEARCH RESULT */}

        {showSuggestions &&
          normalizedSearch && (

            <div
              className="position-absolute top-100 start-0 w-100 bg-white border shadow mt-1"
              style={{
                zIndex: 1060,
                maxHeight: "350px",
                overflowY: "auto"
              }}
            >

              {loadingUsers ? (

                <div className="p-3 text-center text-muted">

                  <span className="spinner-border spinner-border-sm me-2" />

                  Loading ERP users...

                </div>

              ) : (

                <>

                  {matchingUsers.map(
                    user => (

                      <button
                        key={user.id}

                        type="button"

                        className="list-group-item list-group-item-action border-0 border-bottom w-100 text-start p-3"

                        onMouseDown={
                          event => {

                            event.preventDefault();

                            addRecipient(
                              userToRecipient(
                                user
                              )
                            );

                          }
                        }
                      >

                        <div className="d-flex justify-content-between align-items-start">

                          <div>

                            <b>
                              {user.name ||
                                user.displayName ||
                                "ERP User"}
                            </b>

                            <div className="text-muted">

                              {user.email}

                            </div>


                            <small className="text-muted">

                              {[
                                user.collegeName,
                                user.departmentName,
                                user.facultyCode,
                                user.rollNumber
                              ]
                                .filter(Boolean)
                                .join(" • ")}

                            </small>

                          </div>


                          <span className="badge text-bg-light border">

                            {getRoleLabel(
                              user
                            )}

                          </span>

                        </div>

                      </button>

                    )
                  )}


                  {canAddManualEmail && (

                    <button
                      type="button"

                      className="list-group-item list-group-item-action border-0 w-100 text-start p-3"

                      onMouseDown={
                        event => {

                          event.preventDefault();

                          addEmailAddress(
                            searchText
                          );

                        }
                      }
                    >

                      <b>
                        Add{" "}
                        {normalizeEmail(
                          searchText
                        )}
                      </b>

                      <small className="d-block text-muted">

                        Not registered in ERP

                      </small>

                    </button>

                  )}


                  {!matchingUsers.length &&
                    !canAddManualEmail && (

                      <div className="p-3 text-muted">

                        No matching ERP user found.

                      </div>

                    )}

                </>

              )}

            </div>

          )}

      </div>


      {errorMessage && (

        <small className="text-danger d-block mt-1">

          {errorMessage}

        </small>

      )}


      {helpText && (

        <small className="text-muted">

          {helpText}

        </small>

      )}

    </div>

  );

};


/* ============================================================
   MAIN EMAIL PAGE
============================================================ */

export const WelcomeEmailPage = () => {

  const navigate =
    useNavigate();


  /* ==========================================================
     AUTH STATE
  ========================================================== */

  const [
    authChecking,
    setAuthChecking
  ] = useState(true);


  const [
    firebaseUser,
    setFirebaseUser
  ] = useState(null);


  const [
    loggedERPUser,
    setLoggedERPUser
  ] = useState(null);


  /* ==========================================================
     ERP USER LIST
  ========================================================== */

  const [
    users,
    setUsers
  ] = useState([]);


  const [
    loadingUsers,
    setLoadingUsers
  ] = useState(false);


  const [
    usersError,
    setUsersError
  ] = useState("");


  /* ==========================================================
     FORM STATE
  ========================================================== */

  const [
    toRecipients,
    setToRecipients
  ] = useState([]);


  const [
    ccRecipients,
    setCcRecipients
  ] = useState([]);


  const [
    bccRecipients,
    setBccRecipients
  ] = useState([]);


  const [
    fromName,
    setFromName
  ] = useState("");


  const [
    fromEmail,
    setFromEmail
  ] = useState("");


  const [
    subject,
    setSubject
  ] = useState("");


  const [
    message,
    setMessage
  ] = useState("");


  const [
    showCc,
    setShowCc
  ] = useState(false);


  const [
    showBcc,
    setShowBcc
  ] = useState(false);


  const [
    sending,
    setSending
  ] = useState(false);


  const [
    status,
    setStatus
  ] = useState({
    type: "",
    message: ""
  });


  /* ==========================================================
     WAIT FOR FIREBASE AUTH FIRST

     THIS IS THE IMPORTANT FIX.
  ========================================================== */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,

        async user => {

          try {

            setAuthChecking(true);

            setUsersError("");

            setUsers([]);


            /* =============================================
               NOT LOGGED IN
            ============================================= */

            if (!user) {

              console.log(
                "No authenticated Firebase user."
              );

              setFirebaseUser(
                null
              );

              setLoggedERPUser(
                null
              );

              return;
            }


            console.log(
              "Authenticated Firebase User:",
              user.uid,
              user.email
            );


            setFirebaseUser(
              user
            );


            /* =============================================
               LOAD CURRENT ERP PROFILE FIRST
            ============================================= */

            const currentUserRef =
              doc(
                db,
                "users",
                user.uid
              );


            const currentUserSnap =
              await getDoc(
                currentUserRef
              );


            if (
              !currentUserSnap.exists()
            ) {

              setUsersError(
                "Your Firebase login exists, but your ERP user profile was not found."
              );

              return;
            }


            const currentERPUser = {
              id:
                currentUserSnap.id,

              ...currentUserSnap.data()
            };


            setLoggedERPUser(
              currentERPUser
            );


            /* =============================================
               AUTO-FILL SENDER
            ============================================= */

            setFromName(
              currentERPUser.name ||
              user.displayName ||
              ""
            );


            setFromEmail(
              currentERPUser.email ||
              user.email ||
              ""
            );


            /* =============================================
               ONLY NOW FETCH ERP USERS
            ============================================= */

            await fetchUsers();


          } catch (error) {

            console.error(
              "Authentication / ERP profile error:",
              error
            );


            if (
              error?.code ===
              "permission-denied"
            ) {

              setUsersError(
                "You are logged in, but your Firestore rules do not allow this account to read the ERP users collection."
              );

            } else {

              setUsersError(
                error?.message ||
                "Unable to initialize ERP email panel."
              );

            }


          } finally {

            setAuthChecking(
              false
            );

          }

        }
      );


    return () =>
      unsubscribe();

  }, []);


  /* ==========================================================
     FETCH USERS

     SAME WORKING LOGIC AS AdminViewUsers
  ========================================================== */

  const fetchUsers =
    async () => {

      try {

        setLoadingUsers(
          true
        );

        setUsersError("");


        const snapshot =
          await getDocs(
            collection(
              db,
              "users"
            )
          );


        const data =
          snapshot.docs.map(
            document => {

              const user =
                document.data();


              return {

                id:
                  document.id,

                ...user,

                roles:
                  user.roles ||
                  (
                    user.role
                      ? [user.role]
                      : []
                  )

              };

            }
          );


        console.log(
          "All ERP users:",
          data
        );


        /*
         * Do NOT remove students.
         * Do NOT remove faculty.
         * Do NOT filter roles.
         *
         * This email panel can search
         * every ERP user.
         */

        const usersWithEmail =
          data
            .filter(
              user =>
                isValidEmail(
                  user.email
                )
            )
            .sort(
              (a, b) =>
                String(
                  a.name || ""
                ).localeCompare(
                  String(
                    b.name || ""
                  )
                )
            );


        setUsers(
          usersWithEmail
        );


        console.log(
          "ERP users available for email:",
          usersWithEmail.length
        );


      } catch (error) {

        console.error(
          "Unable to load ERP users:",
          error
        );


        setUsers([]);


        if (
          error?.code ===
          "permission-denied"
        ) {

          setUsersError(
            "Missing or insufficient permissions. Your logged-in account is not allowed to read the users collection."
          );

        } else {

          setUsersError(
            error?.message ||
            "Unable to fetch ERP users."
          );

        }


      } finally {

        setLoadingUsers(
          false
        );

      }

    };


  /* ==========================================================
     RECIPIENT EMAILS
  ========================================================== */

  const toEmails =
    useMemo(
      () =>
        uniqueEmails(
          toRecipients.map(
            recipient =>
              recipient.email
          )
        ),
      [toRecipients]
    );


  const ccEmails =
    useMemo(
      () =>
        uniqueEmails(
          ccRecipients.map(
            recipient =>
              recipient.email
          )
        ),
      [ccRecipients]
    );


  const bccEmails =
    useMemo(
      () =>
        uniqueEmails(
          bccRecipients.map(
            recipient =>
              recipient.email
          )
        ),
      [bccRecipients]
    );


  /* ==========================================================
     CLEAR
  ========================================================== */

  const clearMessageFields =
    () => {

      setToRecipients([]);

      setCcRecipients([]);

      setBccRecipients([]);

      setSubject("");

      setMessage("");

      setShowCc(false);

      setShowBcc(false);

    };


  /* ==========================================================
     SEND EMAIL
  ========================================================== */

  const sendEmail =
    async event => {

      event.preventDefault();


      setStatus({
        type: "",
        message: ""
      });


      if (!firebaseUser) {

        setStatus({
          type: "danger",
          message:
            "Your login session has expired. Please login again."
        });

        return;
      }


      if (
        !fromName.trim()
      ) {

        setStatus({
          type: "warning",
          message:
            "Please enter sender name."
        });

        return;
      }


      if (
        !isValidEmail(
          fromEmail
        )
      ) {

        setStatus({
          type: "warning",
          message:
            "Please enter a valid reply email."
        });

        return;
      }


      if (!toEmails.length) {

        setStatus({
          type: "warning",
          message:
            "Please select at least one recipient."
        });

        return;
      }


      if (!subject.trim()) {

        setStatus({
          type: "warning",
          message:
            "Please enter subject."
        });

        return;
      }


      if (
        message.trim().length < 15
      ) {

        setStatus({
          type: "warning",
          message:
            "Please write a message of at least 15 characters."
        });

        return;
      }


      const finalCcEmails =
        ccEmails.filter(
          email =>
            !toEmails.includes(
              email
            )
        );


      const finalBccEmails =
        bccEmails.filter(
          email =>
            !toEmails.includes(
              email
            ) &&
            !finalCcEmails.includes(
              email
            )
        );


      const totalRecipients =
        toEmails.length +
        finalCcEmails.length +
        finalBccEmails.length;


      if (
        totalRecipients >
        MAX_RECIPIENTS_PER_MAIL
      ) {

        setStatus({
          type: "warning",
          message:
            `Maximum ${MAX_RECIPIENTS_PER_MAIL} recipients are allowed.`
        });

        return;
      }


      try {

        setSending(true);


        await emailjs.send(

          SERVICE_ID,

          TEMPLATE_ID,

          {
            from_name:
              fromName.trim(),

            from_email:
              normalizeEmail(
                fromEmail
              ),

            to_email:
              toEmails.join(
                ", "
              ),

            cc_email:
              finalCcEmails.join(
                ", "
              ),

            bcc_email:
              finalBccEmails.join(
                ", "
              ),

            subject:
              subject.trim(),

            message:
              message.trim(),

            sent_date:
              new Date()
                .toLocaleDateString(
                  "en-IN"
                ),

            sent_time:
              new Date()
                .toLocaleTimeString(
                  "en-IN"
                )
          },

          {
            publicKey:
              PUBLIC_KEY
          }

        );


        setStatus({
          type: "success",

          message:
            `Email successfully sent to ${totalRecipients} recipient${
              totalRecipients === 1
                ? ""
                : "s"
            }.`
        });


        clearMessageFields();


      } catch (error) {

        console.error(
          "Email error:",
          error
        );


        setStatus({
          type: "danger",
          message:
            error?.text ||
            error?.message ||
            "Unable to send email."
        });


      } finally {

        setSending(false);

      }

    };


  /* ==========================================================
     AUTH CHECK
  ========================================================== */

  if (authChecking) {

    return (

      <div className="container-fluid">

        <div className="content-wrapper">

          <div className="alert alert-info">

            <span className="spinner-border spinner-border-sm me-2" />

            Checking ERP login...

          </div>

        </div>

      </div>

    );

  }


  /* ==========================================================
     NOT LOGGED IN
  ========================================================== */

  if (!firebaseUser) {

    return (

      <div className="container-fluid">

        <div className="page-header">

          <ol className="breadcrumb">

            <li className="breadcrumb-item">
              Techtroopers ERP
            </li>

            <li className="breadcrumb-item active">
              Email Panel
            </li>

          </ol>

        </div>


        <div className="content-wrapper">

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-header">

                  <div className="card-title">

                    ERP Login Required

                  </div>

                </div>


                <div className="card-body">

                  <div className="alert alert-warning">

                    You must login to
                    Techtroopers ERP before
                    accessing registered ERP users.

                  </div>


                  <button
                    type="button"

                    className="btn btn-primary"

                    onClick={() =>
                      navigate(
                        "/login"
                      )
                    }
                  >

                    Login to ERP

                  </button>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

    );

  }


  /* ==========================================================
     MAIN UI
  ========================================================== */

  return (

    <div className="container-fluid">

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Communication
          </li>

          <li className="breadcrumb-item active">
            Email Panel
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        <div className="row gutters">

          {/* USER INFORMATION */}

          <div className="col-xl-12">

            <div className="card mb-3">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    ERP Communication Center
                  </u>


                  <button
                    type="button"

                    className="btn btn-primary btn-sm"

                    style={{
                      float: "right"
                    }}

                    onClick={
                      fetchUsers
                    }

                    disabled={
                      loadingUsers
                    }
                  >

                    {loadingUsers
                      ? "Loading..."
                      : "Refresh Users"}

                  </button>

                </div>

              </div>


              <div className="card-body">

                <div className="row">

                  <div className="col-md-4 mb-2">

                    <div className="alert alert-success mb-0">

                      <b>
                        Logged In
                      </b>

                      <br />

                      {loggedERPUser?.name ||
                        firebaseUser.email}

                    </div>

                  </div>


                  <div className="col-md-4 mb-2">

                    <div className="alert alert-info mb-0">

                      <b>
                        ERP Users
                      </b>

                      <br />

                      {loadingUsers
                        ? "Loading..."
                        : users.length}

                    </div>

                  </div>


                  <div className="col-md-4 mb-2">

                    <div className="alert alert-secondary mb-0">

                      <b>
                        Role
                      </b>

                      <br />

                      {getRoleLabel(
                        loggedERPUser
                      )}

                    </div>

                  </div>

                </div>


                {usersError && (

                  <div className="alert alert-danger mt-3 mb-0">

                    <b>
                      Unable to load ERP users
                    </b>

                    <br />

                    {usersError}

                  </div>

                )}

              </div>

            </div>

          </div>


          {/* COMPOSE */}

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">

                  <u>
                    Compose Email
                  </u>

                </div>

              </div>


              <div className="card-body">

                {status.message && (

                  <div
                    className={`alert alert-${status.type}`}
                  >

                    {status.message}

                  </div>

                )}


                <form
                  onSubmit={
                    sendEmail
                  }
                >

                  <div className="row">

                    <div className="col-md-6 mb-3">

                      <label>
                        From Name
                      </label>

                      <input
                        type="text"

                        className="form-control"

                        value={
                          fromName
                        }

                        onChange={
                          event =>
                            setFromName(
                              event.target.value
                            )
                        }
                      />

                    </div>


                    <div className="col-md-6 mb-3">

                      <label>
                        Reply Email
                      </label>

                      <input
                        type="email"

                        className="form-control"

                        value={
                          fromEmail
                        }

                        onChange={
                          event =>
                            setFromEmail(
                              event.target.value
                            )
                        }
                      />

                    </div>


                    <div className="col-12">

                      <div className="text-end">

                        <button
                          type="button"
                          className="btn btn-link btn-sm"

                          onClick={() =>
                            setShowCc(
                              previous =>
                                !previous
                            )
                          }
                        >
                          Cc
                        </button>


                        <button
                          type="button"
                          className="btn btn-link btn-sm"

                          onClick={() =>
                            setShowBcc(
                              previous =>
                                !previous
                            )
                          }
                        >
                          Bcc
                        </button>

                      </div>

                    </div>


                    <div className="col-12">

                      <RecipientField
                        label="To"

                        required

                        recipients={
                          toRecipients
                        }

                        setRecipients={
                          setToRecipients
                        }

                        users={
                          users
                        }

                        loadingUsers={
                          loadingUsers
                        }

                        excludedEmails={[
                          ...ccEmails,
                          ...bccEmails
                        ]}

                        placeholder="Search ERP user by name, email, role..."

                        helpText={`${users.length} ERP users available`}
                      />

                    </div>


                    {showCc && (

                      <div className="col-12">

                        <RecipientField
                          label="Cc"

                          recipients={
                            ccRecipients
                          }

                          setRecipients={
                            setCcRecipients
                          }

                          users={
                            users
                          }

                          loadingUsers={
                            loadingUsers
                          }

                          excludedEmails={[
                            ...toEmails,
                            ...bccEmails
                          ]}

                          placeholder="Search ERP user"
                        />

                      </div>

                    )}


                    {showBcc && (

                      <div className="col-12">

                        <RecipientField
                          label="Bcc"

                          recipients={
                            bccRecipients
                          }

                          setRecipients={
                            setBccRecipients
                          }

                          users={
                            users
                          }

                          loadingUsers={
                            loadingUsers
                          }

                          excludedEmails={[
                            ...toEmails,
                            ...ccEmails
                          ]}

                          placeholder="Search ERP user"
                        />

                      </div>

                    )}


                    <div className="col-12 mb-3">

                      <label>
                        Subject
                      </label>

                      <input
                        className="form-control"

                        value={
                          subject
                        }

                        onChange={
                          event =>
                            setSubject(
                              event.target.value
                            )
                        }
                      />

                    </div>


                    <div className="col-12 mb-3">

                      <label>
                        Message
                      </label>

                      <textarea
                        className="form-control"

                        rows="10"

                        value={
                          message
                        }

                        onChange={
                          event =>
                            setMessage(
                              event.target.value
                            )
                        }
                      />

                    </div>


                    <div className="col-12 text-end">

                      <button
                        type="submit"

                        className="btn btn-primary"

                        disabled={
                          sending
                        }
                      >

                        {sending
                          ? "Sending..."
                          : "Send Email"}

                      </button>

                    </div>

                  </div>

                </form>

              </div>

            </div>

          </div>

        </div>

      </div>

    </div>

  );

};


export default WelcomeEmailPage;
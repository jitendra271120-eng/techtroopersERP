import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  getDocs,
  getDoc,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  where,
} from "firebase/firestore";

import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";

import { getAuth, onAuthStateChanged } from "firebase/auth";
import { db, storage } from "../firebase/firebase";
import { usePagePermissions } from "../hooks/usePagePermissions";
import { v4 as uuidv4 } from "uuid";

const clean = (value) => String(value ?? "").trim();

const normalizeRole = (value) =>
  clean(
    typeof value === "object"
      ? value?.value || value?.name || value?.label
      : value
  )
    .toLowerCase()
    .replace(/[\s_-]/g, "");

export const DocumentManagement = () => {
  /* =========================================================
     PAGE PERMISSIONS / ACTIVE ROLE
  ========================================================= */

  const {
    activeRole,
    pagePath,
    loading: permissionLoading,
    error: permissionError,
    canView,
    canAdd,
    canDelete,
    canDownload,
  } = usePagePermissions();

  const activeRoleKey = normalizeRole(activeRole);
  const isSuperAdmin = activeRoleKey === "superadmin";
  const isFacultyRole = activeRoleKey === "faculty";

  /* =========================================================
     AUTH / LOGIN SCOPE
  ========================================================= */

  const [loggedInUser, setLoggedInUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [roleScopeLoading, setRoleScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopedCollegeId, setScopedCollegeId] = useState("");

  /* =========================================================
     ORIGINAL PAGE STATE
  ========================================================= */

  const [colleges, setColleges] = useState([]);
  const [users, setUsers] = useState([]);
  const [documents, setDocuments] = useState([]);

  const [collegeId, setCollegeId] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [file, setFile] = useState(null);

  const [form, setForm] = useState({
    documentType: "",
    documentName: "",
    tags: "",
    expiryDate: "",
  });

  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [searchText, setSearchText] = useState("");

  /* =========================================================
     LOGIN PROFILE
  ========================================================= */

  useEffect(() => {
    const auth = getAuth();

    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        setAuthReady(false);
        setScopeError("");

        if (!firebaseUser) {
          setLoggedInUser(null);
          setScopedCollegeId("");
          clearRoleScopedData();
          setScopeError(
            "Please login to ERP to access Document Management."
          );
          setAuthReady(true);
          return;
        }

        try {
          let profile = null;

          const directSnap = await getDoc(
            doc(db, "users", firebaseUser.uid)
          );

          if (directSnap.exists()) {
            profile = {
              id: directSnap.id,
              ...directSnap.data(),
            };
          } else if (firebaseUser.email) {
            const emailSnap = await getDocs(
              query(
                collection(db, "users"),
                where("email", "==", firebaseUser.email)
              )
            );

            if (!emailSnap.empty) {
              profile = {
                id: emailSnap.docs[0].id,
                ...emailSnap.docs[0].data(),
              };
            }
          }

          if (!profile) {
            setLoggedInUser(null);
            setScopeError(
              "ERP user profile not found for the logged-in account."
            );
          } else {
            setLoggedInUser(profile);
          }
        } catch (error) {
          console.error("Document user profile load error:", error);
          setLoggedInUser(null);
          setScopeError(
            "Unable to load the logged-in ERP user profile."
          );
        } finally {
          setAuthReady(true);
        }
      }
    );

    return () => unsubscribe();
  }, []);

  /* =========================================================
     ROLE SWITCH / PAGE PERMISSION INITIALIZATION
  ========================================================= */

  useEffect(() => {
    if (permissionLoading || !authReady) {
      return;
    }

    clearRoleScopedData();

    if (!canView || !loggedInUser) {
      return;
    }

    initializeRoleScope();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permissionLoading,
    authReady,
    activeRole,
    canView,
    loggedInUser?.id,
  ]);

  /* =========================================================
     WHEN COLLEGE CHANGES
  ========================================================= */

  useEffect(() => {
    if (!canView || !collegeId) {
      setUsers([]);
      setDocuments([]);
      setSelectedUserId("");
      return;
    }

    loadCollegeContext(collegeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collegeId, activeRole, canView, scopedCollegeId]);

  /* =========================================================
     RESET ROLE-SENSITIVE STATE
  ========================================================= */

  const clearRoleScopedData = () => {
    setColleges([]);
    setUsers([]);
    setDocuments([]);
    setCollegeId("");
    setSelectedUserId("");
    setScopedCollegeId("");
    setFile(null);
    setProgress(0);
    setSearchText("");
    setForm({
      documentType: "",
      documentName: "",
      tags: "",
      expiryDate: "",
    });
  };

  /* =========================================================
     COLLEGE RESOLUTION / ACCESS
  ========================================================= */

  const resolveOwnCollege = async (profile = loggedInUser) => {
    const collegeKey =
      profile?.collegeId ||
      profile?.college?.id ||
      profile?.college?.value ||
      profile?.collegeCode ||
      (typeof profile?.college === "string"
        ? profile.college
        : "") ||
      profile?.collegeName ||
      "";

    if (!collegeKey) {
      return null;
    }

    try {
      const directSnap = await getDoc(
        doc(db, "colleges", String(collegeKey))
      );

      if (directSnap.exists()) {
        return {
          id: directSnap.id,
          ...directSnap.data(),
        };
      }
    } catch (error) {
      console.warn("Direct college lookup failed:", error);
    }

    for (const field of [
      "collegeId",
      "collegeCode",
      "code",
      "name",
      "collegeName",
    ]) {
      try {
        const snap = await getDocs(
          query(
            collection(db, "colleges"),
            where(field, "==", collegeKey)
          )
        );

        if (!snap.empty) {
          return {
            id: snap.docs[0].id,
            ...snap.docs[0].data(),
          };
        }
      } catch (error) {
        console.warn(
          `College lookup failed for ${field}:`,
          error
        );
      }
    }

    return null;
  };

  const canAccessCollege = (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (isSuperAdmin) {
      return true;
    }

    const allowedCollegeId =
      clean(explicitScopedCollegeId) || clean(scopedCollegeId);

    return Boolean(
      allowedCollegeId &&
        clean(targetCollegeId) === allowedCollegeId
    );
  };

  const isOwnUser = (userOrDocument) => {
    if (!userOrDocument || !loggedInUser) {
      return false;
    }

    const authUid = getAuth().currentUser?.uid || "";

    const allowedIds = [
      loggedInUser.id,
      loggedInUser.uid,
      authUid,
    ]
      .filter(Boolean)
      .map(String);

    const targetId = String(
      userOrDocument.id ||
        userOrDocument.userId ||
        userOrDocument.uid ||
        ""
    );

    if (targetId && allowedIds.includes(targetId)) {
      return true;
    }

    const myCode = clean(
      loggedInUser.facultyCode ||
        loggedInUser.employeeCode ||
        loggedInUser.employeeId ||
        loggedInUser.code
    ).toLowerCase();

    const targetCode = clean(
      userOrDocument.facultyCode ||
        userOrDocument.employeeCode ||
        userOrDocument.employeeId ||
        userOrDocument.code
    ).toLowerCase();

    return Boolean(
      myCode && targetCode && myCode === targetCode
    );
  };

  const canAccessUser = (user) => {
    if (!canView || !user) {
      return false;
    }

    const userCollegeId = clean(user.collegeId) || clean(collegeId);

    if (userCollegeId && !canAccessCollege(userCollegeId)) {
      return false;
    }

    if (isFacultyRole) {
      return isOwnUser(user);
    }

    return true;
  };

  const canAccessDocument = (documentItem) => {
    if (!canView || !documentItem) {
      return false;
    }

    if (
      documentItem.collegeId &&
      !canAccessCollege(documentItem.collegeId)
    ) {
      return false;
    }

    if (isFacultyRole) {
      return isOwnUser(documentItem);
    }

    return true;
  };

  /* =========================================================
     INITIAL MASTER SCOPE
  ========================================================= */

  const initializeRoleScope = async () => {
    try {
      setRoleScopeLoading(true);
      setScopeError("");

      if (isSuperAdmin) {
        const snap = await getDocs(collection(db, "colleges"));

        setColleges(
          snap.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );

        setScopedCollegeId("");
        return;
      }

      const ownCollege = await resolveOwnCollege(loggedInUser);

      if (!ownCollege) {
        setColleges([]);
        setScopedCollegeId("");
        setScopeError(
          "No valid college is assigned to your ERP user account."
        );
        return;
      }

      setColleges([ownCollege]);
      setScopedCollegeId(ownCollege.id);
      setCollegeId(ownCollege.id);
    } catch (error) {
      console.error("Document role scope initialization error:", error);
      setScopeError(
        error.message ||
          "Unable to prepare Document Management access."
      );
    } finally {
      setRoleScopeLoading(false);
    }
  };

  /* =========================================================
     USERS / DOCUMENTS
  ========================================================= */

  const fetchUsers = async (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (!targetCollegeId) {
      setUsers([]);
      return [];
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(targetCollegeId, explicitScopedCollegeId)
    ) {
      setUsers([]);
      return [];
    }

    try {
      const snap = await getDocs(
        query(
          collection(db, "users"),
          where("collegeId", "==", targetCollegeId)
        )
      );

      let list = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        list = list.filter((user) => isOwnUser(user));
      }

      setUsers(list);

      if (isFacultyRole && list.length === 1) {
        setSelectedUserId(list[0].id);
      }

      return list;
    } catch (error) {
      console.error("Document users load error:", error);
      setUsers([]);
      return [];
    }
  };

  const fetchDocuments = async (
    targetCollegeId,
    explicitScopedCollegeId = ""
  ) => {
    if (!targetCollegeId || !canView) {
      setDocuments([]);
      return [];
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(targetCollegeId, explicitScopedCollegeId)
    ) {
      setDocuments([]);
      return [];
    }

    try {
      const documentQuery = query(
        collection(db, "documents"),
        where("collegeId", "==", targetCollegeId)
      );

      const snap = await getDocs(documentQuery);

      let list = snap.docs.map((item) => ({
        id: item.id,
        ...item.data(),
      }));

      if (isFacultyRole) {
        list = list.filter((item) => isOwnUser(item));
      }

      setDocuments(list);
      return list;
    } catch (error) {
      console.error("Document load error:", error);
      setDocuments([]);
      return [];
    }
  };

  const loadCollegeContext = async (targetCollegeId) => {
    if (!targetCollegeId) {
      return;
    }

    if (
      !isSuperAdmin &&
      !canAccessCollege(targetCollegeId)
    ) {
      setUsers([]);
      setDocuments([]);
      setSelectedUserId("");
      setScopeError(
        "You cannot access Document Management data for another college."
      );
      return;
    }

    try {
      setLoadingData(true);

      await Promise.all([
        fetchUsers(targetCollegeId),
        fetchDocuments(targetCollegeId),
      ]);
    } finally {
      setLoadingData(false);
    }
  };

  const selectedUser = useMemo(
    () => users.find((user) => user.id === selectedUserId),
    [users, selectedUserId]
  );

  const selectedCollegeUsers = useMemo(
    () =>
      users.filter((user) => {
        if (user.collegeId && user.collegeId !== collegeId) {
          return false;
        }

        if (isFacultyRole) {
          return isOwnUser(user);
        }

        return true;
      }),
    [users, collegeId, isFacultyRole, loggedInUser?.id]
  );

  /* =========================================================
     COLLEGE CHANGE
  ========================================================= */

  const handleCollegeChange = (value) => {
    if (!isSuperAdmin) {
      return;
    }

    setCollegeId(value);
    setSelectedUserId("");
    setFile(null);
    setDocuments([]);
    setUsers([]);
    setProgress(0);
  };

  /* =========================================================
     UPLOAD
  ========================================================= */

  const uploadDocument = async () => {
    if (!canAdd) {
      alert("You do not have Add permission.");
      return;
    }

    if (!collegeId) {
      alert("Select college");
      return;
    }

    if (!canAccessCollege(collegeId)) {
      alert("You cannot upload documents for another college.");
      return;
    }

    if (!selectedUserId) {
      alert("Select user");
      return;
    }

    if (!selectedUser || !canAccessUser(selectedUser)) {
      alert("You cannot upload documents for this user.");
      return;
    }

    if (!file) {
      alert("Select file");
      return;
    }

    if (!form.documentType) {
      alert("Enter document type");
      return;
    }

    try {
      setUploading(true);

      const fileId = uuidv4();
      const fileRef = ref(
        storage,
        `documents/${collegeId}/${selectedUserId}/${fileId}_${file.name}`
      );

      const uploadTask = uploadBytesResumable(fileRef, file);

      uploadTask.on(
        "state_changed",
        (snapshot) => {
          const nextProgress =
            (snapshot.bytesTransferred / snapshot.totalBytes) * 100;

          setProgress(nextProgress);
        },
        (error) => {
          alert(error.message);
          setUploading(false);
        },
        async () => {
          try {
            if (!canAccessCollege(collegeId)) {
              throw new Error(
                "Your college access changed before the upload was completed."
              );
            }

            const latestSelectedUser = users.find(
              (user) => user.id === selectedUserId
            );

            if (
              !latestSelectedUser ||
              !canAccessUser(latestSelectedUser)
            ) {
              throw new Error(
                "You no longer have access to upload documents for this user."
              );
            }

            const downloadURL = await getDownloadURL(
              uploadTask.snapshot.ref
            );

            await addDoc(collection(db, "documents"), {
              collegeId,
              userId: selectedUserId,
              userName:
                latestSelectedUser?.name ||
                latestSelectedUser?.fullName ||
                latestSelectedUser?.displayName ||
                "",
              userEmail: latestSelectedUser?.email || "",
              documentType: form.documentType,
              documentName: form.documentName || file.name,
              fileUrl: downloadURL,
              fileName: file.name,
              fileSize: file.size,
              tags: form.tags
                ? form.tags
                    .split(",")
                    .map((tag) => tag.trim())
                    .filter(Boolean)
                : [],
              expiryDate: form.expiryDate || "",
              version: 1,
              status: "active",
              storagePath: uploadTask.snapshot.ref.fullPath,
              uploadedAt: serverTimestamp(),
            });

            alert("Document uploaded successfully");

            setFile(null);
            setForm({
              documentType: "",
              documentName: "",
              tags: "",
              expiryDate: "",
            });
            setProgress(0);

            await fetchDocuments(collegeId);
          } catch (error) {
            alert(error.message);
          } finally {
            setUploading(false);
          }
        }
      );
    } catch (error) {
      alert(error.message);
      setUploading(false);
    }
  };

  /* =========================================================
     DELETE
  ========================================================= */

  const deleteDocument = async (documentItem) => {
    if (!canDelete) {
      alert("You do not have Delete permission.");
      return;
    }

    if (!documentItem || !canAccessDocument(documentItem)) {
      alert("You cannot delete this document.");
      return;
    }

    if (!window.confirm("Delete document?")) {
      return;
    }

    try {
      if (documentItem.storagePath) {
        await deleteObject(ref(storage, documentItem.storagePath));
      }

      await deleteDoc(doc(db, "documents", documentItem.id));

      await fetchDocuments(collegeId);
    } catch (error) {
      alert(error.message);
    }
  };

  /* =========================================================
     DOWNLOAD / VIEW
  ========================================================= */

  const openDocument = (documentItem) => {
    if (!canDownload) {
      alert("You do not have Download permission.");
      return;
    }

    if (!documentItem || !canAccessDocument(documentItem)) {
      alert("You cannot access this document.");
      return;
    }

    if (!documentItem.fileUrl) {
      alert("Document URL is not available.");
      return;
    }

    window.open(documentItem.fileUrl, "_blank", "noopener,noreferrer");
  };

  /* =========================================================
     FILTER
  ========================================================= */

  const filteredDocs = useMemo(() => {
    const text = searchText.trim().toLowerCase();

    return documents.filter((documentItem) => {
      if (!canAccessDocument(documentItem)) {
        return false;
      }

      if (!text) {
        return true;
      }

      return (
        String(documentItem.userName || "")
          .toLowerCase()
          .includes(text) ||
        String(documentItem.userEmail || "")
          .toLowerCase()
          .includes(text) ||
        String(documentItem.documentName || "")
          .toLowerCase()
          .includes(text) ||
        String(documentItem.documentType || "")
          .toLowerCase()
          .includes(text) ||
        String(documentItem.tags || "")
          .toLowerCase()
          .includes(text)
      );
    });
  }, [
    documents,
    searchText,
    activeRole,
    scopedCollegeId,
    loggedInUser?.id,
  ]);

  /* =========================================================
     ACCESS STATES
  ========================================================= */

  if (permissionLoading || !authReady || roleScopeLoading) {
    return (
      <div className="container-fluid">
        <div className="content-wrapper">
          <div className="card">
            <div className="card-body text-center py-5">
              Loading Document Management...
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">HR</li>
            <li className="breadcrumb-item active">
              Document Management
            </li>
          </ol>
        </div>

        <div className="content-wrapper">
          <div className="card">
            <div className="card-body">
              <div className="alert alert-danger">
                You do not have View permission for this page.
              </div>

              <small className="d-block">
                Active Role: <strong>{activeRole || "-"}</strong>
              </small>

              <small className="d-block">
                Page: <strong>{pagePath || "-"}</strong>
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
    <div className="container-fluid document-management-page">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">HR</li>
          <li className="breadcrumb-item active">
            Document Management
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        {scopeError && (
          <div className="alert alert-danger">
            {scopeError}
          </div>
        )}

        <div className="card">
          <div className="card-header">
            <div className="card-title">
              Document Management
            </div>
          </div>

          <div className="card-body">
            {/* ================= SELECT ================= */}

            <div className="row mb-3">
              <div className="col-12 col-md-4 mb-2">
                <label>College</label>

                {isSuperAdmin ? (
                  <select
                    className="form-control"
                    value={collegeId}
                    onChange={(event) =>
                      handleCollegeChange(event.target.value)
                    }
                  >
                    <option value="">Select College</option>

                    {colleges.map((college) => (
                      <option key={college.id} value={college.id}>
                        {college.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="form-control"
                    value={
                      colleges.find(
                        (college) => college.id === collegeId
                      )?.name ||
                      loggedInUser?.collegeName ||
                      "-"
                    }
                    readOnly
                  />
                )}
              </div>

              <div className="col-12 col-md-4 mb-2">
                <label>User</label>

                {isFacultyRole ? (
                  <input
                    className="form-control"
                    value={
                      selectedUser?.name ||
                      selectedUser?.fullName ||
                      loggedInUser?.name ||
                      loggedInUser?.fullName ||
                      loggedInUser?.email ||
                      "-"
                    }
                    readOnly
                  />
                ) : (
                  <select
                    className="form-control"
                    value={selectedUserId}
                    disabled={!collegeId || loadingData}
                    onChange={(event) =>
                      setSelectedUserId(event.target.value)
                    }
                  >
                    <option value="">Select User</option>

                    {selectedCollegeUsers.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name || user.fullName || user.email || "User"}
                        {user.email ? ` - ${user.email}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="col-12 col-md-4 mb-2 d-flex align-items-end">
                <div className="small text-muted w-100">
                  Active Role: <strong>{activeRole || "-"}</strong>
                  <br />
                  {isSuperAdmin
                    ? "All colleges are available."
                    : isFacultyRole
                      ? "Only your own documents are available."
                      : "College is locked to your ERP profile."}
                </div>
              </div>
            </div>

            {/* ================= FORM ================= */}

            {canAdd && (
              <>
                <div className="row mb-3">
                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Document Type (Aadhar, Resume)"
                      value={form.documentType}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          documentType: event.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12 col-md-3 mb-2">
                    <input
                      className="form-control"
                      placeholder="Document Name"
                      value={form.documentName}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          documentName: event.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="date"
                      className="form-control"
                      value={form.expiryDate}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          expiryDate: event.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12 col-md-2 mb-2">
                    <input
                      className="form-control"
                      placeholder="Tags (comma)"
                      value={form.tags}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          tags: event.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12 col-md-2 mb-2">
                    <input
                      type="file"
                      className="form-control"
                      onChange={(event) =>
                        setFile(event.target.files?.[0] || null)
                      }
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary mb-3"
                  onClick={uploadDocument}
                  disabled={
                    uploading ||
                    !collegeId ||
                    !selectedUserId
                  }
                >
                  {uploading ? "Uploading..." : "Upload Document"}
                </button>

                {uploading && (
                  <div className="progress mb-3">
                    <div
                      className="progress-bar"
                      style={{ width: `${progress}%` }}
                    >
                      {progress.toFixed(0)}%
                    </div>
                  </div>
                )}
              </>
            )}

            {!canAdd && (
              <div className="alert alert-info py-2">
                You have view-only access for uploads on this page.
              </div>
            )}

            {/* ================= SEARCH ================= */}

            <div className="row mb-3">
              <div className="col-12 col-md-6">
                <input
                  className="form-control"
                  placeholder="Search documents by user, type, name or tags..."
                  value={searchText}
                  onChange={(event) =>
                    setSearchText(event.target.value)
                  }
                />
              </div>

              <div className="col-12 col-md-6 text-md-right mt-2 mt-md-0">
                <span className="badge badge-secondary p-2">
                  Total Documents: {filteredDocs.length}
                </span>
              </div>
            </div>

            {/* ================= TABLE ================= */}

            <div className="table-responsive">
              <table className="table table-bordered document-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>User</th>
                    <th>Type</th>
                    <th>Name</th>
                    <th>File</th>
                    <th>Size</th>
                    <th>Expiry</th>
                    <th>Tags</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loadingData ? (
                    <tr>
                      <td colSpan="10" className="text-center">
                        Loading documents...
                      </td>
                    </tr>
                  ) : filteredDocs.length === 0 ? (
                    <tr>
                      <td colSpan="10" className="text-center">
                        {collegeId
                          ? "No documents found"
                          : "Select a college to view documents"}
                      </td>
                    </tr>
                  ) : (
                    filteredDocs.map((documentItem, index) => (
                      <tr key={documentItem.id}>
                        <td>{index + 1}</td>
                        <td>
                          <strong>{documentItem.userName || "-"}</strong>
                          {documentItem.userEmail && (
                            <>
                              <br />
                              <small>{documentItem.userEmail}</small>
                            </>
                          )}
                        </td>
                        <td>{documentItem.documentType || "-"}</td>
                        <td>{documentItem.documentName || "-"}</td>
                        <td>
                          {canDownload ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => openDocument(documentItem)}
                            >
                              View / Download
                            </button>
                          ) : (
                            <span className="text-muted">Restricted</span>
                          )}
                        </td>
                        <td>
                          {Number(documentItem.fileSize || 0) > 0
                            ? `${(
                                Number(documentItem.fileSize) / 1024
                              ).toFixed(1)} KB`
                            : "-"}
                        </td>
                        <td>{documentItem.expiryDate || "-"}</td>
                        <td>
                          {Array.isArray(documentItem.tags)
                            ? documentItem.tags.join(", ")
                            : documentItem.tags || "-"}
                        </td>
                        <td>{documentItem.status || "-"}</td>
                        <td>
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                deleteDocument(documentItem)
                              }
                            >
                              Delete
                            </button>
                          ) : (
                            <span className="text-muted small">
                              View only
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .document-management-page .table-responsive {
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }

        .document-management-page .document-table {
          min-width: 1000px;
        }

        .document-management-page .progress {
          min-height: 20px;
        }

        @media (max-width: 767px) {
          .document-management-page .row > [class*="col-"] {
            margin-bottom: 10px;
          }

          .document-management-page .btn {
            white-space: normal;
          }

          .document-management-page .form-control {
            min-width: 0;
          }

          .document-management-page .card-body {
            overflow-wrap: anywhere;
          }

          .document-management-page .text-md-right {
            text-align: left !important;
          }
        }
      `}</style>
    </div>
  );
};

export default DocumentManagement;
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { createPortal } from "react-dom";

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";

import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";

import {
  auth,
  db,
  storage,
} from "../firebase/firebase";


const EMPTY_FORM = {
  title: "",
  message: "",
  category: "General",
  priority: "Normal",
  status: "published",
  targetType: "all",
  selectedRoles: [],
  showAsPopup: false,
  pinned: false,
  validFrom: "",
  validTill: "",
  actionText: "",
  actionUrl: "",
  adminNote: "",
};


/* ============================================================
   PORTAL MODAL

   Important:
   Modal is mounted directly under document.body.
   It will no longer move downward because of parent containers.
============================================================ */

const PortalModal = ({
  children,
  onClose,
  width = "900px",
}) => {

  if (
    typeof document === "undefined"
  ) {
    return null;
  }

  return createPortal(

    <div
      className="erp-notice-modal-backdrop"
      onMouseDown={onClose}
    >

      <div
        className="erp-notice-modal-box"
        style={{
          maxWidth: width,
        }}
        onMouseDown={(event) =>
          event.stopPropagation()
        }
      >
        {children}
      </div>

    </div>,

    document.body
  );
};


export const AdminNotification = () => {

  /* ============================================================
     MASTER
  ============================================================ */

  const [roles, setRoles] =
    useState([]);

  const [colleges, setColleges] =
    useState([]);

  const [notifications, setNotifications] =
    useState([]);

  const [userDirectory, setUserDirectory] =
    useState({});


  /* ============================================================
     FORM
  ============================================================ */

  const [form, setForm] =
    useState(EMPTY_FORM);

  const [
    selectedCollegeId,
    setSelectedCollegeId,
  ] = useState("");


  /* ============================================================
     ATTACHMENTS
  ============================================================ */

  const [
    attachmentFile,
    setAttachmentFile,
  ] = useState(null);

  const [
    editAttachmentFile,
    setEditAttachmentFile,
  ] = useState(null);

  const [
    removeEditAttachment,
    setRemoveEditAttachment,
  ] = useState(false);

  const createFileRef =
    useRef(null);

  const editFileRef =
    useRef(null);


  /* ============================================================
     UI
  ============================================================ */

  const [loading, setLoading] =
    useState(false);

  const [success, setSuccess] =
    useState("");

  const [
    editNotification,
    setEditNotification,
  ] = useState(null);

  const [
    deleteNotification,
    setDeleteNotification,
  ] = useState(null);

  const [
    readersNotification,
    setReadersNotification,
  ] = useState(null);


  /* ============================================================
     FILTERS
  ============================================================ */

  const [filters, setFilters] =
    useState({
      search: "",
      status: "",
      priority: "",
      targetType: "",
    });


  /* ============================================================
     MODAL BODY SCROLL LOCK
  ============================================================ */

  useEffect(() => {

    const anyModalOpen =
      !!editNotification ||
      !!deleteNotification ||
      !!readersNotification;

    if (!anyModalOpen) {
      return;
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;
    };

  }, [
    editNotification,
    deleteNotification,
    readersNotification,
  ]);


  /* ============================================================
     INITIAL LOAD
  ============================================================ */

  useEffect(() => {

    fetchRoles();

    fetchColleges();

    fetchNotifications();

    fetchUserDirectory();

  }, []);


  /* ============================================================
     HELPERS
  ============================================================ */

  const getRoleName = (role) =>
    role?.label ||
    role?.roleName ||
    role?.name ||
    role?.title ||
    role?.role ||
    role?.value ||
    "Unnamed Role";


  const getRoleValue = (role) =>
    role?.value ||
    role?.role ||
    role?.roleName ||
    role?.id ||
    "";


  const getCollegeName = (college) =>
    college?.name ||
    college?.collegeName ||
    college?.title ||
    "Unnamed College";


  const selectedCollege =
    useMemo(() => {

      return colleges.find(
        (college) =>
          college.id ===
          selectedCollegeId
      );

    }, [
      colleges,
      selectedCollegeId,
    ]);


  const normalizeTargetType = (
    notification
  ) => {

    if (
      notification?.targetType
    ) {
      return notification.targetType;
    }

    return notification?.showToAll
      ? "all"
      : "roles";
  };


  const formatDateTime = (value) => {

    if (!value) {
      return "-";
    }

    try {

      let date;

      if (
        typeof value?.toDate ===
        "function"
      ) {
        date = value.toDate();
      } else if (
        value?.seconds
      ) {
        date = new Date(
          value.seconds * 1000
        );
      } else {
        date = new Date(value);
      }

      if (
        Number.isNaN(
          date.getTime()
        )
      ) {
        return "-";
      }

      return date.toLocaleString(
        "en-IN",
        {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }
      );

    } catch {
      return "-";
    }
  };


  /* ============================================================
     FETCH ROLE MASTER
  ============================================================ */

  const fetchRoles = async () => {

    try {

      const snapshot =
        await getDocs(
          collection(
            db,
            "role_master"
          )
        );

      const list =
        snapshot.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .filter(
            (role) =>
              !role.status ||
              String(
                role.status
              ).toLowerCase() ===
                "active"
          );

      list.sort(
        (a, b) =>
          getRoleName(a).localeCompare(
            getRoleName(b)
          )
      );

      setRoles(list);

    } catch (error) {

      console.error(
        "Role fetch error:",
        error
      );

    }

  };


  /* ============================================================
     FETCH COLLEGES
  ============================================================ */

  const fetchColleges = async () => {

    try {

      const snapshot =
        await getDocs(
          collection(
            db,
            "colleges"
          )
        );

      const list =
        snapshot.docs
          .map((item) => ({
            id: item.id,
            ...item.data(),
          }))
          .filter(
            (college) =>
              !college.status ||
              String(
                college.status
              ).toLowerCase() ===
                "active"
          );

      list.sort(
        (a, b) =>
          getCollegeName(a)
            .localeCompare(
              getCollegeName(b)
            )
      );

      setColleges(list);

    } catch (error) {

      console.error(
        "College fetch error:",
        error
      );

    }

  };


  /* ============================================================
     USER DIRECTORY

     Used to resolve older readBy UID values too.
  ============================================================ */

  const fetchUserDirectory =
    async () => {

      try {

        const snapshot =
          await getDocs(
            collection(
              db,
              "users"
            )
          );

        const map = {};

        snapshot.docs.forEach(
          (item) => {

            const data =
              item.data();

            const user = {
              id: item.id,
              ...data,
            };

            map[item.id] =
              user;

            if (data.uid) {
              map[data.uid] =
                user;
            }

            if (data.userId) {
              map[data.userId] =
                user;
            }

          }
        );

        setUserDirectory(
          map
        );

      } catch (error) {

        console.error(
          "User directory error:",
          error
        );

      }

    };


  /* ============================================================
     FETCH NOTIFICATIONS
  ============================================================ */

  const fetchNotifications =
    async () => {

      try {

        const notificationQuery =
          query(
            collection(
              db,
              "notifications"
            ),
            orderBy(
              "createdAt",
              "desc"
            )
          );

        const snapshot =
          await getDocs(
            notificationQuery
          );

        setNotifications(
          snapshot.docs.map(
            (item) => ({
              id: item.id,
              ...item.data(),
            })
          )
        );

      } catch (error) {

        console.warn(
          "Ordered query failed. Falling back:",
          error
        );

        try {

          const snapshot =
            await getDocs(
              collection(
                db,
                "notifications"
              )
            );

          const list =
            snapshot.docs.map(
              (item) => ({
                id: item.id,
                ...item.data(),
              })
            );

          list.sort(
            (a, b) =>
              (
                b.createdAt
                  ?.seconds || 0
              ) -
              (
                a.createdAt
                  ?.seconds || 0
              )
          );

          setNotifications(
            list
          );

        } catch (secondError) {

          console.error(
            secondError
          );

        }

      }

    };


  /* ============================================================
     FORM
  ============================================================ */

  const handleChange = (
    event
  ) => {

    const {
      name,
      value,
      type,
      checked,
    } = event.target;

    setForm(
      (previous) => ({
        ...previous,
        [name]:
          type === "checkbox"
            ? checked
            : value,
      })
    );
  };


  const handleRoleSelect = (
    role
  ) => {

    const roleValue =
      getRoleValue(role);

    const roleName =
      getRoleName(role);

    setForm(
      (previous) => {

        const exists =
          previous.selectedRoles.some(
            (item) =>
              item.value ===
              roleValue
          );

        if (exists) {

          return {
            ...previous,
            selectedRoles:
              previous.selectedRoles.filter(
                (item) =>
                  item.value !==
                  roleValue
              ),
          };
        }

        return {
          ...previous,
          selectedRoles: [
            ...previous.selectedRoles,
            {
              id: role.id,
              value: roleValue,
              label: roleName,
            },
          ],
        };

      }
    );

  };


  /* ============================================================
     ATTACHMENT
  ============================================================ */

  const validateAttachment = (
    file
  ) => {

    if (!file) {
      return true;
    }

    const extension =
      file.name
        .split(".")
        .pop()
        ?.toLowerCase();

    if (
      ![
        "pdf",
        "doc",
        "docx",
      ].includes(extension)
    ) {

      alert(
        "Only PDF, DOC and DOCX files are allowed."
      );

      return false;
    }

    if (
      file.size >
      10 * 1024 * 1024
    ) {

      alert(
        "Maximum attachment size is 10 MB."
      );

      return false;
    }

    return true;
  };


  const uploadAttachment =
    async (
      file,
      collegeId
    ) => {

      if (!file) {
        return null;
      }

      const safeName =
        file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_"
        );

      const filePath =
        `notifications/${collegeId}/${Date.now()}_${safeName}`;

      const reference =
        storageRef(
          storage,
          filePath
        );

      await uploadBytes(
        reference,
        file
      );

      const url =
        await getDownloadURL(
          reference
        );

      return {
        name: file.name,
        url,
        path: filePath,
        type: file.type || "",
        size: file.size,
      };
    };


  const deleteStorageAttachment =
    async (attachment) => {

      if (
        !attachment?.path
      ) {
        return;
      }

      try {

        await deleteObject(
          storageRef(
            storage,
            attachment.path
          )
        );

      } catch (error) {

        console.warn(
          "Storage delete warning:",
          error
        );

      }
    };


  const formatFileSize = (
    bytes
  ) => {

    if (!bytes) {
      return "";
    }

    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (
      bytes <
      1024 * 1024
    ) {
      return `${(
        bytes / 1024
      ).toFixed(1)} KB`;
    }

    return `${(
      bytes /
      1024 /
      1024
    ).toFixed(1)} MB`;
  };


  /* ============================================================
     CREATE
  ============================================================ */

  const createNotification =
    async (event) => {

      event.preventDefault();

      if (
        !selectedCollegeId
      ) {
        alert(
          "Please select college first."
        );
        return;
      }

      if (
        !form.title.trim() ||
        !form.message.trim()
      ) {
        alert(
          "Title and message are required."
        );
        return;
      }

      if (
        form.targetType ===
          "roles" &&
        form.selectedRoles.length ===
          0
      ) {
        alert(
          "Please select at least one role."
        );
        return;
      }

      if (
        form.validFrom &&
        form.validTill &&
        form.validTill <
          form.validFrom
      ) {
        alert(
          "Valid Till cannot be before Valid From."
        );
        return;
      }

      if (
        !validateAttachment(
          attachmentFile
        )
      ) {
        return;
      }

      try {

        setLoading(true);

        const attachment =
          attachmentFile
            ? await uploadAttachment(
                attachmentFile,
                selectedCollegeId
              )
            : null;

        const loggedInUser =
          auth.currentUser;

        const {
          selectedRoles,
          ...formData
        } = form;

        await addDoc(
          collection(
            db,
            "notifications"
          ),
          {
            ...formData,

            title:
              form.title.trim(),

            message:
              form.message.trim(),

            collegeId:
              selectedCollegeId,

            collegeName:
              getCollegeName(
                selectedCollege
              ),

            collegeCode:
              selectedCollege
                ?.code || "",

            showToAll:
              form.targetType ===
              "all",

            targetRoleDocIds:
              form.targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.id
                  )
                : [],

            targetRoleValues:
              form.targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.value
                  )
                : [],

            targetRoleLabels:
              form.targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.label
                  )
                : [],

            attachment,

            /*
             * OLD compatibility
             */
            readBy: [],

            /*
             * NEW readable audit trail
             */
            readers: [],

            readCount: 0,
            totalViews: 0,

            createdBy:
              loggedInUser?.uid ||
              "",

            createdByEmail:
              loggedInUser?.email ||
              "",

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp(),
          }
        );

        setForm(
          EMPTY_FORM
        );

        setAttachmentFile(
          null
        );

        if (
          createFileRef.current
        ) {
          createFileRef.current.value =
            "";
        }

        setSuccess(
          "Notification created successfully."
        );

        await fetchNotifications();

        setTimeout(
          () =>
            setSuccess(""),
          3000
        );

      } catch (error) {

        console.error(error);

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* ============================================================
     PUBLISH / DRAFT
  ============================================================ */

  const toggleStatus =
    async (item) => {

      try {

        await updateDoc(
          doc(
            db,
            "notifications",
            item.id
          ),
          {
            status:
              item.status ===
              "published"
                ? "draft"
                : "published",

            updatedAt:
              serverTimestamp(),
          }
        );

        await fetchNotifications();

      } catch (error) {

        console.error(error);

        alert(
          error.message
        );

      }

    };


  /* ============================================================
     EDIT
  ============================================================ */

  const prepareEditData = (
    notification
  ) => {

    const selectedRoles =
      notification.selectedRoles ||
      (
        notification
          .targetRoleValues ||
        []
      ).map(
        (value, index) => ({
          id:
            notification
              .targetRoleDocIds?.[
                index
              ] ||
            value,

          value,

          label:
            notification
              .targetRoleLabels?.[
                index
              ] ||
            value,
        })
      );

    setEditNotification({
      ...notification,

      targetType:
        normalizeTargetType(
          notification
        ),

      selectedRoles,
    });

    setEditAttachmentFile(
      null
    );

    setRemoveEditAttachment(
      false
    );
  };


  const toggleEditRole = (
    role
  ) => {

    const roleValue =
      getRoleValue(role);

    setEditNotification(
      (previous) => {

        const selected =
          previous.selectedRoles ||
          [];

        const exists =
          selected.some(
            (item) =>
              item.value ===
              roleValue
          );

        return {
          ...previous,

          selectedRoles:
            exists
              ? selected.filter(
                  (item) =>
                    item.value !==
                    roleValue
                )
              : [
                  ...selected,
                  {
                    id: role.id,
                    value:
                      roleValue,
                    label:
                      getRoleName(
                        role
                      ),
                  },
                ],
        };
      }
    );

  };


  const updateNotification =
    async () => {

      if (
        !editNotification
      ) {
        return;
      }

      if (
        !editNotification
          .title
          ?.trim() ||
        !editNotification
          .message
          ?.trim()
      ) {
        alert(
          "Title and message are required."
        );
        return;
      }

      if (
        editNotification
          .targetType ===
          "roles" &&
        (
          editNotification
            .selectedRoles ||
          []
        ).length === 0
      ) {
        alert(
          "Please select at least one role."
        );
        return;
      }

      if (
        editNotification.validFrom &&
        editNotification.validTill &&
        editNotification.validTill <
          editNotification.validFrom
      ) {
        alert(
          "Valid Till cannot be before Valid From."
        );
        return;
      }

      if (
        !validateAttachment(
          editAttachmentFile
        )
      ) {
        return;
      }

      try {

        setLoading(true);

        const oldAttachment =
          editNotification
            .attachment ||
          null;

        let newAttachment =
          oldAttachment;

        if (
          removeEditAttachment
        ) {
          newAttachment =
            null;
        }

        if (
          editAttachmentFile
        ) {

          newAttachment =
            await uploadAttachment(
              editAttachmentFile,
              editNotification
                .collegeId ||
                selectedCollegeId
            );
        }

        const {
          id,
          selectedRoles = [],
          ...notificationData
        } = editNotification;

        await updateDoc(
          doc(
            db,
            "notifications",
            id
          ),
          {
            ...notificationData,

            title:
              notificationData
                .title
                .trim(),

            message:
              notificationData
                .message
                .trim(),

            showToAll:
              notificationData
                .targetType ===
              "all",

            targetRoleDocIds:
              notificationData
                .targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.id
                  )
                : [],

            targetRoleValues:
              notificationData
                .targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.value
                  )
                : [],

            targetRoleLabels:
              notificationData
                .targetType ===
              "roles"
                ? selectedRoles.map(
                    (role) =>
                      role.label
                  )
                : [],

            attachment:
              newAttachment,

            updatedAt:
              serverTimestamp(),
          }
        );

        if (
          oldAttachment?.path &&
          (
            removeEditAttachment ||
            editAttachmentFile
          ) &&
          oldAttachment.path !==
            newAttachment?.path
        ) {

          await deleteStorageAttachment(
            oldAttachment
          );
        }

        setEditNotification(
          null
        );

        setEditAttachmentFile(
          null
        );

        setRemoveEditAttachment(
          false
        );

        await fetchNotifications();

        setSuccess(
          "Notification updated successfully."
        );

        setTimeout(
          () =>
            setSuccess(""),
          3000
        );

      } catch (error) {

        console.error(error);

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }
    };


  /* ============================================================
     DELETE
  ============================================================ */

  const confirmDelete =
    async () => {

      if (
        !deleteNotification
      ) {
        return;
      }

      try {

        setLoading(true);

        await deleteDoc(
          doc(
            db,
            "notifications",
            deleteNotification.id
          )
        );

        if (
          deleteNotification
            .attachment
        ) {

          await deleteStorageAttachment(
            deleteNotification
              .attachment
          );
        }

        setDeleteNotification(
          null
        );

        await fetchNotifications();

      } catch (error) {

        console.error(error);

        alert(
          error.message
        );

      } finally {

        setLoading(false);

      }

    };


  /* ============================================================
     COPY
  ============================================================ */

  const duplicateNotification =
    async (item) => {

      try {

        const {
          id,
          readers,
          readBy,
          readCount,
          totalViews,
          ...copyData
        } = item;

        const loggedInUser =
          auth.currentUser;

        await addDoc(
          collection(
            db,
            "notifications"
          ),
          {
            ...copyData,

            title:
              `${item.title} - Copy`,

            status:
              "draft",

            readers: [],
            readBy: [],
            readCount: 0,
            totalViews: 0,

            createdBy:
              loggedInUser?.uid ||
              "",

            createdByEmail:
              loggedInUser?.email ||
              "",

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp(),
          }
        );

        await fetchNotifications();

      } catch (error) {

        console.error(error);

        alert(
          error.message
        );

      }

    };


  /* ============================================================
     READERS
  ============================================================ */

  const getUserDisplayName = (
    user
  ) =>
    user?.name ||
    user?.facultyName ||
    user?.fullName ||
    user?.displayName ||
    user?.userName ||
    user?.email ||
    "Unknown User";


  const getReaderRows = (
    notification
  ) => {

    if (!notification) {
      return [];
    }

    const result =
      [];

    const usedUid =
      new Set();

    /*
     * New reader objects
     */
    (
      notification.readers ||
      []
    ).forEach(
      (reader) => {

        const uid =
          reader.uid ||
          reader.userId ||
          "";

        if (uid) {
          usedUid.add(uid);
        }

        result.push({
          uid,
          name:
            reader.name ||
            reader.userName ||
            reader.email ||
            "User",

          email:
            reader.email ||
            "",

          role:
            reader.roleLabel ||
            reader.role ||
            "",

          readAt:
            reader.readAt ||
            null,
        });
      }
    );

    /*
     * Backward compatibility
     * Old notices only have readBy: [uid]
     */
    (
      notification.readBy ||
      []
    ).forEach(
      (uid) => {

        if (
          usedUid.has(uid)
        ) {
          return;
        }

        const user =
          userDirectory[uid];

        result.push({
          uid,

          name:
            user
              ? getUserDisplayName(
                  user
                )
              : uid,

          email:
            user?.email ||
            "",

          role:
            user?.roleName ||
            user?.role ||
            "",

          readAt:
            null,
        });
      }
    );

    return result;
  };


  /* ============================================================
     FILTERS + STATS
  ============================================================ */

  const collegeNotifications =
    useMemo(() => {

      if (
        !selectedCollegeId
      ) {
        return [];
      }

      return notifications.filter(
        (notification) =>
          notification.collegeId ===
          selectedCollegeId
      );

    }, [
      notifications,
      selectedCollegeId,
    ]);


  const filteredNotifications =
    useMemo(() => {

      return collegeNotifications.filter(
        (notification) => {

          const targetType =
            normalizeTargetType(
              notification
            );

          const searchData = [
            notification.title,
            notification.message,
            notification.category,
            notification.priority,
            ...(
              notification
                .targetRoleLabels ||
              []
            ),
            notification
              .attachment
              ?.name,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          return (
            searchData.includes(
              filters.search.toLowerCase()
            ) &&
            (
              !filters.status ||
              notification.status ===
                filters.status
            ) &&
            (
              !filters.priority ||
              notification.priority ===
                filters.priority
            ) &&
            (
              !filters.targetType ||
              targetType ===
                filters.targetType
            )
          );

        }
      );

    }, [
      collegeNotifications,
      filters,
    ]);


  const stats =
    useMemo(() => ({
      total:
        collegeNotifications.length,

      published:
        collegeNotifications.filter(
          (item) =>
            item.status ===
            "published"
        ).length,

      draft:
        collegeNotifications.filter(
          (item) =>
            item.status ===
            "draft"
        ).length,

      pinned:
        collegeNotifications.filter(
          (item) =>
            item.pinned
        ).length,
    }), [
      collegeNotifications,
    ]);


  /* ============================================================
     UI
  ============================================================ */

  return (

    <div className="container-fluid">

      <style>
        {`

          .erp-notice-modal-backdrop{
            position:fixed !important;
            inset:0 !important;
            z-index:999999 !important;
            background:rgba(0,0,0,.58);
            display:flex;
            align-items:flex-start;
            justify-content:center;
            overflow-y:auto;
            padding:35px 15px;
          }

          .erp-notice-modal-box{
            width:100%;
            background:#fff;
            position:relative;
            margin:0 auto;
            box-shadow:0 15px 45px rgba(0,0,0,.28);
            max-height:calc(100vh - 70px);
            overflow-y:auto;
          }

          .erp-notice-modal-header{
            position:sticky;
            top:0;
            z-index:5;
            background:#fff;
            border-bottom:1px solid #e7e7e7;
            padding:14px 18px;
            display:flex;
            align-items:center;
            justify-content:space-between;
          }

          .erp-notice-modal-header h5{
            margin:0;
            font-size:15px;
          }

          .erp-notice-modal-body{
            padding:18px;
          }

          .erp-notice-modal-footer{
            position:sticky;
            bottom:0;
            background:#fff;
            border-top:1px solid #e7e7e7;
            padding:12px 18px;
            text-align:right;
            z-index:5;
          }

          .erp-notice-modal-close{
            border:0;
            background:transparent;
            font-size:24px;
            line-height:1;
            cursor:pointer;
          }

          .notification-table td,
          .notification-table th{
            vertical-align:middle !important;
          }

          .readers-mini{
            font-size:11px;
          }

        `}
      </style>


      {/* PAGE HEADER */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            Communication
          </li>

          <li className="breadcrumb-item active">
            Master Notification Center
          </li>

        </ol>

      </div>


      <div className="content-wrapper">

        {/* COLLEGE */}

        <div className="row gutters">

          <div className="col-xl-12">

            <div className="card">

              <div className="card-header">

                <div className="card-title">
                  <u>
                    Select College First
                  </u>
                </div>

              </div>

              <div className="card-body">

                <select
                  className="form-control"
                  value={
                    selectedCollegeId
                  }
                  onChange={(event) => {

                    setSelectedCollegeId(
                      event.target.value
                    );

                    setForm(
                      EMPTY_FORM
                    );

                    setAttachmentFile(
                      null
                    );

                    setEditNotification(
                      null
                    );

                    setDeleteNotification(
                      null
                    );

                    setReadersNotification(
                      null
                    );

                    if (
                      createFileRef.current
                    ) {
                      createFileRef.current.value =
                        "";
                    }

                  }}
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
                          getCollegeName(
                            college
                          )
                        }

                        {
                          college.code
                            ? ` (${college.code})`
                            : ""
                        }
                      </option>

                    )
                  )}

                </select>

              </div>

            </div>

          </div>

        </div>


        {!selectedCollegeId ? (

          <div className="row gutters">

            <div className="col-xl-12">

              <div className="card">

                <div className="card-body text-center">

                  <h5>
                    Select College
                  </h5>

                  <p className="text-muted mb-0">
                    Select a college to create and manage notifications.
                  </p>

                </div>

              </div>

            </div>

          </div>

        ) : (

          <>

            {/* STATS */}

            <div className="row gutters">

              <div className="col-xl-3 col-md-6">
                <div className="card">
                  <div className="card-body">
                    <small>Total Notifications</small>
                    <h3>{stats.total}</h3>
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-md-6">
                <div className="card">
                  <div className="card-body">
                    <small>Published</small>
                    <h3 className="text-success">
                      {stats.published}
                    </h3>
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-md-6">
                <div className="card">
                  <div className="card-body">
                    <small>Draft</small>
                    <h3 className="text-warning">
                      {stats.draft}
                    </h3>
                  </div>
                </div>
              </div>

              <div className="col-xl-3 col-md-6">
                <div className="card">
                  <div className="card-body">
                    <small>Pinned</small>
                    <h3 className="text-primary">
                      {stats.pinned}
                    </h3>
                  </div>
                </div>
              </div>

            </div>


            <div className="row gutters">

              {/* CREATE */}

              <div className="col-xl-4 col-lg-4 col-md-12">

                <div className="card">

                  <div className="card-header">

                    <div className="card-title">

                      <u>
                        Create Notification -{" "}
                        {
                          getCollegeName(
                            selectedCollege
                          )
                        }
                      </u>

                    </div>

                  </div>


                  <div className="card-body">

                    {success && (

                      <div className="alert alert-success">
                        {success}
                      </div>

                    )}


                    <form
                      onSubmit={
                        createNotification
                      }
                    >

                      <div className="form-group">

                        <label>
                          Notification Title
                        </label>

                        <input
                          className="form-control"
                          name="title"
                          value={
                            form.title
                          }
                          onChange={
                            handleChange
                          }
                          placeholder="Notification Title"
                        />

                      </div>


                      <div className="form-group">

                        <label>
                          Message
                        </label>

                        <textarea
                          className="form-control"
                          rows="4"
                          name="message"
                          value={
                            form.message
                          }
                          onChange={
                            handleChange
                          }
                          placeholder="Notification Message"
                        />

                      </div>


                      <div className="form-group">

                        <label>
                          Category
                        </label>

                        <select
                          className="form-control"
                          name="category"
                          value={
                            form.category
                          }
                          onChange={
                            handleChange
                          }
                        >
                          <option>General</option>
                          <option>Academic</option>
                          <option>Examination</option>
                          <option>Fees</option>
                          <option>Attendance</option>
                          <option>Placement</option>
                          <option>Sports</option>
                          <option>HR</option>
                          <option>Emergency</option>
                          <option>Event</option>
                        </select>

                      </div>


                      <div className="form-group">

                        <label>
                          Priority
                        </label>

                        <select
                          className="form-control"
                          name="priority"
                          value={
                            form.priority
                          }
                          onChange={
                            handleChange
                          }
                        >
                          <option>Low</option>
                          <option>Normal</option>
                          <option>High</option>
                          <option>Critical</option>
                        </select>

                      </div>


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
                          <option value="published">
                            Published
                          </option>
                          <option value="draft">
                            Draft
                          </option>
                          <option value="archived">
                            Archived
                          </option>
                        </select>

                      </div>


                      <div className="form-group">

                        <label>
                          Show Notification To
                        </label>

                        <select
                          className="form-control"
                          value={
                            form.targetType
                          }
                          onChange={(event) => {

                            const value =
                              event.target.value;

                            setForm(
                              (previous) => ({
                                ...previous,

                                targetType:
                                  value,

                                selectedRoles:
                                  value ===
                                  "all"
                                    ? []
                                    : previous
                                        .selectedRoles,
                              })
                            );

                          }}
                        >
                          <option value="all">
                            Show To All Users
                          </option>

                          <option value="roles">
                            Show To Selected Roles
                          </option>
                        </select>

                      </div>


                      {form.targetType ===
                        "roles" && (

                        <div className="border p-3 mb-3">

                          <small className="text-muted">
                            Select Roles
                          </small>

                          {roles.map(
                            (role) => {

                              const value =
                                getRoleValue(
                                  role
                                );

                              return (

                                <div
                                  key={
                                    role.id
                                  }
                                  className="form-check mt-2"
                                >

                                  <input
                                    type="checkbox"
                                    className="form-check-input"
                                    id={
                                      `role_${role.id}`
                                    }
                                    checked={
                                      form
                                        .selectedRoles
                                        .some(
                                          (item) =>
                                            item.value ===
                                            value
                                        )
                                    }
                                    onChange={() =>
                                      handleRoleSelect(
                                        role
                                      )
                                    }
                                  />

                                  <label
                                    className="form-check-label"
                                    htmlFor={
                                      `role_${role.id}`
                                    }
                                  >
                                    {
                                      getRoleName(
                                        role
                                      )
                                    }
                                  </label>

                                </div>
                              );

                            }
                          )}

                        </div>

                      )}


                      <div className="row">

                        <div className="col-md-6">

                          <div className="form-group">

                            <label>
                              Valid From
                            </label>

                            <input
                              type="date"
                              className="form-control"
                              name="validFrom"
                              value={
                                form.validFrom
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
                              Valid Till
                            </label>

                            <input
                              type="date"
                              className="form-control"
                              name="validTill"
                              value={
                                form.validTill
                              }
                              onChange={
                                handleChange
                              }
                            />

                          </div>

                        </div>

                      </div>


                      <div className="form-group">

                        <label>
                          PDF / Word Attachment
                        </label>

                        <input
                          ref={
                            createFileRef
                          }
                          type="file"
                          className="form-control"
                          accept=".pdf,.doc,.docx"
                          onChange={(event) => {

                            const file =
                              event.target
                                .files?.[0] ||
                              null;

                            if (
                              file &&
                              !validateAttachment(
                                file
                              )
                            ) {
                              event.target.value =
                                "";
                              return;
                            }

                            setAttachmentFile(
                              file
                            );

                          }}
                        />

                        <small className="text-muted">
                          PDF, DOC or DOCX. Maximum 10 MB.
                        </small>

                        {attachmentFile && (

                          <div className="alert alert-info mt-2 mb-0">

                            <strong>
                              {
                                attachmentFile.name
                              }
                            </strong>

                            {" • "}

                            {
                              formatFileSize(
                                attachmentFile.size
                              )
                            }

                          </div>

                        )}

                      </div>


                      <div className="form-group">

                        <label>
                          Action Button Text
                        </label>

                        <input
                          className="form-control"
                          name="actionText"
                          value={
                            form.actionText
                          }
                          onChange={
                            handleChange
                          }
                          placeholder="Example: View Details"
                        />

                      </div>


                      <div className="form-group">

                        <label>
                          Action URL / Route
                        </label>

                        <input
                          className="form-control"
                          name="actionUrl"
                          value={
                            form.actionUrl
                          }
                          onChange={
                            handleChange
                          }
                          placeholder="/route or https://..."
                        />

                      </div>


                      <div className="form-group">

                        <label>
                          Internal Admin Note
                        </label>

                        <textarea
                          className="form-control"
                          rows="2"
                          name="adminNote"
                          value={
                            form.adminNote
                          }
                          onChange={
                            handleChange
                          }
                        />

                      </div>


                      <div className="form-check mb-2">

                        <input
                          type="checkbox"
                          className="form-check-input"
                          id="showAsPopup"
                          name="showAsPopup"
                          checked={
                            form.showAsPopup
                          }
                          onChange={
                            handleChange
                          }
                        />

                        <label
                          className="form-check-label"
                          htmlFor="showAsPopup"
                        >
                          Show as popup
                        </label>

                      </div>


                      <div className="form-check mb-3">

                        <input
                          type="checkbox"
                          className="form-check-input"
                          id="pinned"
                          name="pinned"
                          checked={
                            form.pinned
                          }
                          onChange={
                            handleChange
                          }
                        />

                        <label
                          className="form-check-label"
                          htmlFor="pinned"
                        >
                          Pin notification
                        </label>

                      </div>


                      <button
                        className="btn btn-primary"
                        disabled={
                          loading
                        }
                      >
                        {
                          loading
                            ? "Creating..."
                            : "Create Notification"
                        }
                      </button>

                      &nbsp;

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {

                          setForm(
                            EMPTY_FORM
                          );

                          setAttachmentFile(
                            null
                          );

                          if (
                            createFileRef.current
                          ) {
                            createFileRef
                              .current
                              .value = "";
                          }

                        }}
                      >
                        Reset
                      </button>

                    </form>

                  </div>

                </div>

              </div>


              {/* RECORDS */}

              <div className="col-xl-8 col-lg-8 col-md-12">

                <div className="card">

                  <div className="card-header">

                    <div className="card-title">
                      <u>
                        Filter Notifications
                      </u>
                    </div>

                  </div>


                  <div className="card-body">

                    <div className="row">

                      <div className="col-md-4">

                        <input
                          className="form-control"
                          placeholder="Search notification..."
                          value={
                            filters.search
                          }
                          onChange={(event) =>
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


                      <div className="col-md-3">

                        <select
                          className="form-control"
                          value={
                            filters.status
                          }
                          onChange={(event) =>
                            setFilters(
                              (previous) => ({
                                ...previous,
                                status:
                                  event.target.value,
                              })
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
                          <option value="archived">
                            Archived
                          </option>
                        </select>

                      </div>


                      <div className="col-md-3">

                        <select
                          className="form-control"
                          value={
                            filters.priority
                          }
                          onChange={(event) =>
                            setFilters(
                              (previous) => ({
                                ...previous,
                                priority:
                                  event.target.value,
                              })
                            )
                          }
                        >
                          <option value="">
                            All Priority
                          </option>
                          <option>Low</option>
                          <option>Normal</option>
                          <option>High</option>
                          <option>Critical</option>
                        </select>

                      </div>


                      <div className="col-md-2">

                        <select
                          className="form-control"
                          value={
                            filters.targetType
                          }
                          onChange={(event) =>
                            setFilters(
                              (previous) => ({
                                ...previous,
                                targetType:
                                  event.target.value,
                              })
                            )
                          }
                        >
                          <option value="">
                            All
                          </option>
                          <option value="all">
                            All Users
                          </option>
                          <option value="roles">
                            Roles
                          </option>
                        </select>

                      </div>

                    </div>

                  </div>

                </div>


                <div className="card">

                  <div className="card-header">

                    <div className="card-title">

                      <u>
                        Notification Records -{" "}
                        {
                          getCollegeName(
                            selectedCollege
                          )
                        }
                      </u>

                    </div>

                  </div>


                  <div className="card-body">

                    <div className="table-responsive">

                      <table className="table table-bordered table-sm table-hover notification-table">

                        <thead>

                          <tr>
                            <th>Title</th>
                            <th>Target</th>
                            <th>Priority</th>
                            <th>Status</th>
                            <th>Attachment</th>
                            <th>Validity</th>
                            <th>Features</th>
                            <th>Reads</th>
                            <th style={{
                              minWidth:
                                "260px",
                            }}>
                              Actions
                            </th>
                          </tr>

                        </thead>


                        <tbody>

                          {filteredNotifications.map(
                            (notification) => {

                              const targetType =
                                normalizeTargetType(
                                  notification
                                );

                              const readerCount =
                                getReaderRows(
                                  notification
                                ).length;

                              return (

                                <tr
                                  key={
                                    notification.id
                                  }
                                >

                                  <td>

                                    <strong>
                                      {
                                        notification.title
                                      }
                                    </strong>

                                    <br />

                                    <small>
                                      {
                                        notification.category
                                      }
                                    </small>

                                    <br />

                                    <small className="text-muted">

                                      {
                                        notification.message
                                          ?.length > 80
                                          ? `${notification.message.substring(
                                              0,
                                              80
                                            )}...`
                                          : notification.message
                                      }

                                    </small>

                                  </td>


                                  <td>

                                    {targetType ===
                                    "all" ? (

                                      <span className="badge badge-success">
                                        All Users
                                      </span>

                                    ) : (

                                      <>

                                        <span className="badge badge-info">
                                          Role Based
                                        </span>

                                        <br />

                                        <small>
                                          {
                                            (
                                              notification
                                                .targetRoleLabels ||
                                              []
                                            ).join(", ")
                                          }
                                        </small>

                                      </>

                                    )}

                                  </td>


                                  <td>

                                    <span
                                      className={
                                        `badge ${
                                          notification.priority ===
                                          "Critical"
                                            ? "badge-danger"
                                            : notification.priority ===
                                              "High"
                                            ? "badge-warning"
                                            : notification.priority ===
                                              "Low"
                                            ? "badge-secondary"
                                            : "badge-primary"
                                        }`
                                      }
                                    >
                                      {
                                        notification.priority
                                      }
                                    </span>

                                  </td>


                                  <td>

                                    <span
                                      className={
                                        `badge ${
                                          notification.status ===
                                          "published"
                                            ? "badge-success"
                                            : notification.status ===
                                              "draft"
                                            ? "badge-warning"
                                            : "badge-secondary"
                                        }`
                                      }
                                    >
                                      {
                                        notification.status
                                      }
                                    </span>

                                  </td>


                                  <td>

                                    {notification
                                      .attachment
                                      ?.url ? (

                                      <a
                                        href={
                                          notification
                                            .attachment
                                            .url
                                        }
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        {
                                          notification
                                            .attachment
                                            .name
                                        }
                                      </a>

                                    ) : (
                                      "-"
                                    )}

                                  </td>


                                  <td>

                                    <small>

                                      From:{" "}
                                      {
                                        notification.validFrom ||
                                        "Now"
                                      }

                                      <br />

                                      Till:{" "}
                                      {
                                        notification.validTill ||
                                        "No Expiry"
                                      }

                                    </small>

                                  </td>


                                  <td>

                                    {notification.pinned && (

                                      <span className="badge badge-primary mr-1">
                                        Pinned
                                      </span>

                                    )}

                                    {notification.showAsPopup && (

                                      <span className="badge badge-dark">
                                        Popup
                                      </span>

                                    )}

                                  </td>


                                  <td>

                                    <button
                                      type="button"
                                      className="btn btn-sm btn-light border"
                                      onClick={() =>
                                        setReadersNotification(
                                          notification
                                        )
                                      }
                                    >
                                      Readers:{" "}
                                      {
                                        readerCount
                                      }
                                    </button>

                                    <br />

                                    <small className="readers-mini text-muted">

                                      Views:{" "}
                                      {
                                        notification.totalViews ||
                                        0
                                      }

                                    </small>

                                  </td>


                                  <td>

                                    <button
                                      className="btn btn-sm btn-warning mr-1 mb-1"
                                      onClick={() =>
                                        toggleStatus(
                                          notification
                                        )
                                      }
                                    >
                                      {
                                        notification.status ===
                                        "published"
                                          ? "Draft"
                                          : "Publish"
                                      }
                                    </button>

                                    <button
                                      className="btn btn-sm btn-info mr-1 mb-1"
                                      onClick={() =>
                                        prepareEditData(
                                          notification
                                        )
                                      }
                                    >
                                      Edit
                                    </button>

                                    <button
                                      className="btn btn-sm btn-secondary mr-1 mb-1"
                                      onClick={() =>
                                        duplicateNotification(
                                          notification
                                        )
                                      }
                                    >
                                      Copy
                                    </button>

                                    <button
                                      className="btn btn-sm btn-danger mb-1"
                                      onClick={() =>
                                        setDeleteNotification(
                                          notification
                                        )
                                      }
                                    >
                                      Delete
                                    </button>

                                  </td>

                                </tr>
                              );

                            }
                          )}


                          {filteredNotifications.length ===
                            0 && (

                            <tr>

                              <td
                                colSpan="9"
                                className="text-center"
                              >
                                No notifications found.
                              </td>

                            </tr>

                          )}

                        </tbody>

                      </table>

                    </div>

                  </div>

                </div>

              </div>

            </div>

          </>

        )}

      </div>


      {/* ========================================================
          EDIT MODAL - FIXED AT TOP OF VIEWPORT
      ======================================================== */}

      {editNotification && (

        <PortalModal
          width="980px"
          onClose={() =>
            setEditNotification(
              null
            )
          }
        >

          <div className="erp-notice-modal-header">

            <h5>
              Edit Notification
            </h5>

            <button
              type="button"
              className="erp-notice-modal-close"
              onClick={() =>
                setEditNotification(
                  null
                )
              }
            >
              ×
            </button>

          </div>


          <div className="erp-notice-modal-body">

            <div className="form-group">

              <label>
                Title
              </label>

              <input
                className="form-control"
                value={
                  editNotification.title ||
                  ""
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      title:
                        event.target.value,
                    })
                  )
                }
              />

            </div>


            <div className="form-group">

              <label>
                Message
              </label>

              <textarea
                className="form-control"
                rows="4"
                value={
                  editNotification.message ||
                  ""
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      message:
                        event.target.value,
                    })
                  )
                }
              />

            </div>


            <div className="row">

              <div className="col-md-4">

                <div className="form-group">

                  <label>
                    Category
                  </label>

                  <select
                    className="form-control"
                    value={
                      editNotification.category
                    }
                    onChange={(event) =>
                      setEditNotification(
                        (previous) => ({
                          ...previous,
                          category:
                            event.target.value,
                        })
                      )
                    }
                  >
                    <option>General</option>
                    <option>Academic</option>
                    <option>Examination</option>
                    <option>Fees</option>
                    <option>Attendance</option>
                    <option>Placement</option>
                    <option>Sports</option>
                    <option>HR</option>
                    <option>Emergency</option>
                    <option>Event</option>
                  </select>

                </div>

              </div>


              <div className="col-md-4">

                <div className="form-group">

                  <label>
                    Priority
                  </label>

                  <select
                    className="form-control"
                    value={
                      editNotification.priority
                    }
                    onChange={(event) =>
                      setEditNotification(
                        (previous) => ({
                          ...previous,
                          priority:
                            event.target.value,
                        })
                      )
                    }
                  >
                    <option>Low</option>
                    <option>Normal</option>
                    <option>High</option>
                    <option>Critical</option>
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
                    value={
                      editNotification.status
                    }
                    onChange={(event) =>
                      setEditNotification(
                        (previous) => ({
                          ...previous,
                          status:
                            event.target.value,
                        })
                      )
                    }
                  >
                    <option value="published">
                      Published
                    </option>
                    <option value="draft">
                      Draft
                    </option>
                    <option value="archived">
                      Archived
                    </option>
                  </select>

                </div>

              </div>

            </div>


            <div className="form-group">

              <label>
                Target
              </label>

              <select
                className="form-control"
                value={
                  editNotification.targetType
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,

                      targetType:
                        event.target.value,

                      selectedRoles:
                        event.target.value ===
                        "all"
                          ? []
                          : previous
                              .selectedRoles ||
                            [],
                    })
                  )
                }
              >
                <option value="all">
                  Show To All Users
                </option>

                <option value="roles">
                  Show To Selected Roles
                </option>
              </select>

            </div>


            {editNotification.targetType ===
              "roles" && (

              <div className="border p-3 mb-3">

                <div className="row">

                  {roles.map(
                    (role) => {

                      const roleValue =
                        getRoleValue(
                          role
                        );

                      const checked =
                        editNotification
                          .selectedRoles
                          ?.some(
                            (item) =>
                              item.value ===
                              roleValue
                          );

                      return (

                        <div
                          className="col-md-4"
                          key={
                            role.id
                          }
                        >

                          <div className="form-check mb-2">

                            <input
                              type="checkbox"
                              className="form-check-input"
                              id={
                                `edit_role_${role.id}`
                              }
                              checked={
                                checked
                              }
                              onChange={() =>
                                toggleEditRole(
                                  role
                                )
                              }
                            />

                            <label
                              className="form-check-label"
                              htmlFor={
                                `edit_role_${role.id}`
                              }
                            >
                              {
                                getRoleName(
                                  role
                                )
                              }
                            </label>

                          </div>

                        </div>
                      );

                    }
                  )}

                </div>

              </div>

            )}


            <div className="row">

              <div className="col-md-6">

                <div className="form-group">

                  <label>
                    Valid From
                  </label>

                  <input
                    type="date"
                    className="form-control"
                    value={
                      editNotification.validFrom ||
                      ""
                    }
                    onChange={(event) =>
                      setEditNotification(
                        (previous) => ({
                          ...previous,
                          validFrom:
                            event.target.value,
                        })
                      )
                    }
                  />

                </div>

              </div>


              <div className="col-md-6">

                <div className="form-group">

                  <label>
                    Valid Till
                  </label>

                  <input
                    type="date"
                    className="form-control"
                    value={
                      editNotification.validTill ||
                      ""
                    }
                    onChange={(event) =>
                      setEditNotification(
                        (previous) => ({
                          ...previous,
                          validTill:
                            event.target.value,
                        })
                      )
                    }
                  />

                </div>

              </div>

            </div>


            <div className="form-group">

              <label>
                PDF / Word Attachment
              </label>

              {editNotification
                .attachment &&
                !removeEditAttachment && (

                <div className="alert alert-info">

                  Current File:{" "}

                  <a
                    href={
                      editNotification
                        .attachment.url
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {
                      editNotification
                        .attachment.name
                    }
                  </a>

                  <button
                    type="button"
                    className="btn btn-sm btn-danger ml-3"
                    onClick={() =>
                      setRemoveEditAttachment(
                        true
                      )
                    }
                  >
                    Remove
                  </button>

                </div>

              )}


              <input
                ref={
                  editFileRef
                }
                type="file"
                className="form-control"
                accept=".pdf,.doc,.docx"
                onChange={(event) => {

                  const file =
                    event.target
                      .files?.[0] ||
                    null;

                  if (
                    file &&
                    !validateAttachment(
                      file
                    )
                  ) {
                    event.target.value =
                      "";
                    return;
                  }

                  setEditAttachmentFile(
                    file
                  );

                }}
              />

              {editAttachmentFile && (

                <small className="text-success">
                  New File:{" "}
                  {
                    editAttachmentFile.name
                  }
                </small>

              )}

            </div>


            <div className="form-group">

              <label>
                Action Button Text
              </label>

              <input
                className="form-control"
                value={
                  editNotification.actionText ||
                  ""
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      actionText:
                        event.target.value,
                    })
                  )
                }
              />

            </div>


            <div className="form-group">

              <label>
                Action URL / Route
              </label>

              <input
                className="form-control"
                value={
                  editNotification.actionUrl ||
                  ""
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      actionUrl:
                        event.target.value,
                    })
                  )
                }
              />

            </div>


            <div className="form-check mb-2">

              <input
                type="checkbox"
                className="form-check-input"
                id="editShowPopup"
                checked={
                  editNotification.showAsPopup ||
                  false
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      showAsPopup:
                        event.target.checked,
                    })
                  )
                }
              />

              <label
                className="form-check-label"
                htmlFor="editShowPopup"
              >
                Show as popup
              </label>

            </div>


            <div className="form-check">

              <input
                type="checkbox"
                className="form-check-input"
                id="editPinned"
                checked={
                  editNotification.pinned ||
                  false
                }
                onChange={(event) =>
                  setEditNotification(
                    (previous) => ({
                      ...previous,
                      pinned:
                        event.target.checked,
                    })
                  )
                }
              />

              <label
                className="form-check-label"
                htmlFor="editPinned"
              >
                Pin notification
              </label>

            </div>

          </div>


          <div className="erp-notice-modal-footer">

            <button
              className="btn btn-secondary"
              onClick={() =>
                setEditNotification(
                  null
                )
              }
            >
              Cancel
            </button>

            &nbsp;

            <button
              className="btn btn-primary"
              disabled={
                loading
              }
              onClick={
                updateNotification
              }
            >
              {
                loading
                  ? "Saving..."
                  : "Save Changes"
              }
            </button>

          </div>

        </PortalModal>

      )}


      {/* ========================================================
          READERS MODAL
      ======================================================== */}

      {readersNotification && (

        <PortalModal
          width="760px"
          onClose={() =>
            setReadersNotification(
              null
            )
          }
        >

          <div className="erp-notice-modal-header">

            <div>

              <h5>
                Notification Readers
              </h5>

              <small className="text-muted">
                {
                  readersNotification.title
                }
              </small>

            </div>

            <button
              type="button"
              className="erp-notice-modal-close"
              onClick={() =>
                setReadersNotification(
                  null
                )
              }
            >
              ×
            </button>

          </div>


          <div className="erp-notice-modal-body">

            <div className="alert alert-info">

              Total Read:{" "}

              <strong>
                {
                  getReaderRows(
                    readersNotification
                  ).length
                }
              </strong>

              {" • "}

              Total Views:{" "}

              <strong>
                {
                  readersNotification.totalViews ||
                  0
                }
              </strong>

            </div>


            <div className="table-responsive">

              <table className="table table-bordered table-hover">

                <thead>

                  <tr>
                    <th>#</th>
                    <th>User</th>
                    <th>Email</th>
                    <th>Role When Read</th>
                    <th>Read On</th>
                  </tr>

                </thead>


                <tbody>

                  {getReaderRows(
                    readersNotification
                  ).length === 0 ? (

                    <tr>

                      <td
                        colSpan="5"
                        className="text-center text-muted"
                      >
                        Nobody has marked this notification as read yet.
                      </td>

                    </tr>

                  ) : (

                    getReaderRows(
                      readersNotification
                    ).map(
                      (reader, index) => (

                        <tr
                          key={
                            `${reader.uid}_${index}`
                          }
                        >

                          <td>
                            {index + 1}
                          </td>

                          <td>
                            <strong>
                              {
                                reader.name
                              }
                            </strong>

                            {reader.uid && (
                              <>
                                <br />
                                <small className="text-muted">
                                  {reader.uid}
                                </small>
                              </>
                            )}
                          </td>

                          <td>
                            {
                              reader.email ||
                              "-"
                            }
                          </td>

                          <td>
                            {
                              reader.role ||
                              "-"
                            }
                          </td>

                          <td>
                            {
                              reader.readAt
                                ? formatDateTime(
                                    reader.readAt
                                  )
                                : "-"
                            }
                          </td>

                        </tr>

                      )
                    )

                  )}

                </tbody>

              </table>

            </div>

          </div>


          <div className="erp-notice-modal-footer">

            <button
              className="btn btn-secondary"
              onClick={() =>
                setReadersNotification(
                  null
                )
              }
            >
              Close
            </button>

          </div>

        </PortalModal>

      )}


      {/* DELETE MODAL */}

      {deleteNotification && (

        <PortalModal
          width="500px"
          onClose={() =>
            setDeleteNotification(
              null
            )
          }
        >

          <div className="erp-notice-modal-header">

            <h5>
              Confirm Delete
            </h5>

            <button
              className="erp-notice-modal-close"
              onClick={() =>
                setDeleteNotification(
                  null
                )
              }
            >
              ×
            </button>

          </div>


          <div className="erp-notice-modal-body">

            Delete notification{" "}

            <strong>
              {
                deleteNotification.title
              }
            </strong>

            ?

          </div>


          <div className="erp-notice-modal-footer">

            <button
              className="btn btn-secondary"
              onClick={() =>
                setDeleteNotification(
                  null
                )
              }
            >
              Cancel
            </button>

            &nbsp;

            <button
              className="btn btn-danger"
              disabled={
                loading
              }
              onClick={
                confirmDelete
              }
            >
              Delete
            </button>

          </div>

        </PortalModal>

      )}

    </div>
  );
};


export default AdminNotification;
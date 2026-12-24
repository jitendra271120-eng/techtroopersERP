import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  collection,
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
  onAuthStateChanged,
  signOut
} from "firebase/auth";

import {
  useNavigate
} from "react-router-dom";

import {
  communicationAuth,
  db
} from "../firebase/firebase";

export const CommunicationHome = () => {

  const navigate = useNavigate();

  // ================= SESSION =================

  const communicationUserId =
    sessionStorage.getItem(
      "communicationUserId"
    );

  // ================= CURRENT USER =================

  const [currentUser, setCurrentUser] =
    useState(null);

  const [authenticationReady, setAuthenticationReady] =
    useState(false);

  // ================= GROUPS =================

  const [groups, setGroups] =
    useState([]);

  const [groupsLoading, setGroupsLoading] =
    useState(true);

  // ================= PRIVATE CONVERSATIONS =================

  const [
    privateConversations,
    setPrivateConversations
  ] = useState([]);

  const [
    privateLoading,
    setPrivateLoading
  ] = useState(true);

  // ================= ALL ERP USERS =================

  const [users, setUsers] =
    useState([]);

  const [usersLoading, setUsersLoading] =
    useState(true);

  const [userMap, setUserMap] =
    useState({});

  // ================= ROLE MASTER =================

  const [roleMaster, setRoleMaster] =
    useState([]);

  const [selectedRole, setSelectedRole] =
    useState("all");

  // ================= VIEW =================

  const [activeView, setActiveView] =
    useState("chats");

  const [
    conversationFilter,
    setConversationFilter
  ] = useState("all");

  const [searchText, setSearchText] =
    useState("");

  // ================= GENERAL =================

  const [errorMessage, setErrorMessage] =
    useState("");

  const [
    openingUserId,
    setOpeningUserId
  ] = useState("");

  // ================= CHECK AUTHENTICATION =================

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        communicationAuth,
        firebaseUser => {

          setAuthenticationReady(true);

          if (!firebaseUser) {

            clearCommunicationSession();

            navigate(
              "/communication/login",
              {
                replace: true
              }
            );
          }
        }
      );

    return () => unsubscribe();

  }, []);

  // ================= LOAD CURRENT USER =================

  useEffect(() => {

    if (!authenticationReady) {
      return;
    }

    if (!communicationAuth.currentUser) {
      return;
    }

    if (!communicationUserId) {

      clearCommunicationSession();

      navigate(
        "/communication/login",
        {
          replace: true
        }
      );

      return;
    }

    fetchCurrentUser();

  }, [
    authenticationReady,
    communicationUserId
  ]);

  const fetchCurrentUser =
    async () => {

      try {

        const userRef =
          doc(
            db,
            "users",
            communicationUserId
          );

        const userSnapshot =
          await getDoc(userRef);

        if (!userSnapshot.exists()) {

          throw new Error(
            "ERP user profile was not found."
          );
        }

        const userData =
          userSnapshot.data();

        const userStatus =
          String(
            userData.status || ""
          ).toLowerCase();

        if (
          userStatus === "inactive" ||
          userStatus === "disabled"
        ) {

          throw new Error(
            "Your ERP user account is inactive."
          );
        }

        setCurrentUser({
          id: userSnapshot.id,
          ...userData
        });

      } catch (error) {

        console.error(
          "Current communication user error:",
          error
        );

        setErrorMessage(
          error.message ||
          "Unable to load communication profile."
        );
      }
    };

  // ================= LOAD ROLE MASTER =================

  useEffect(() => {

    fetchRoleMaster();

  }, []);

  const fetchRoleMaster =
    async () => {

      try {

        const roleSnapshot =
          await getDocs(
            collection(
              db,
              "role_master"
            )
          );

        const roleList =
          roleSnapshot.docs
            .map(roleDocument => ({
              id: roleDocument.id,
              ...roleDocument.data()
            }))
            .filter(role => {

              const status =
                String(
                  role.status || "active"
                ).toLowerCase();

              return (
                status !== "inactive" &&
                status !== "disabled"
              );
            });

        setRoleMaster(roleList);

      } catch (error) {

        console.error(
          "Role master fetch error:",
          error
        );
      }
    };

  // ================= REAL-TIME USERS =================

  useEffect(() => {

    const unsubscribe =
      onSnapshot(
        collection(
          db,
          "users"
        ),

        snapshot => {

          const userList =
            snapshot.docs
              .map(userDocument => ({
                id: userDocument.id,
                ...userDocument.data()
              }))
              .filter(user => {

                const status =
                  String(
                    user.status || "active"
                  ).toLowerCase();

                return (
                  status !== "inactive" &&
                  status !== "disabled"
                );
              });

          userList.sort(
            (firstUser, secondUser) => {

              return String(
                firstUser.name || ""
              ).localeCompare(
                String(
                  secondUser.name || ""
                )
              );
            }
          );

          const map = {};

          userList.forEach(user => {

            map[user.id] = user;
          });

          setUsers(userList);
          setUserMap(map);
          setUsersLoading(false);
        },

        error => {

          console.error(
            "ERP user listener error:",
            error
          );

          setErrorMessage(
            error.message ||
            "Unable to load ERP users."
          );

          setUsersLoading(false);
        }
      );

    return () => unsubscribe();

  }, []);

  // ================= REAL-TIME GROUPS =================

  useEffect(() => {

    if (!communicationUserId) {
      return;
    }

    const groupQuery =
      query(
        collection(
          db,
          "communication_groups"
        ),
        where(
          "memberIds",
          "array-contains",
          communicationUserId
        )
      );

    const unsubscribe =
      onSnapshot(
        groupQuery,

        snapshot => {

          const groupList =
            snapshot.docs.map(
              groupDocument => ({
                id: groupDocument.id,
                conversationType: "group",
                ...groupDocument.data()
              })
            );

          setGroups(groupList);
          setGroupsLoading(false);
        },

        error => {

          console.error(
            "Communication group error:",
            error
          );

          setErrorMessage(
            error.message ||
            "Unable to load communication groups."
          );

          setGroupsLoading(false);
        }
      );

    return () => unsubscribe();

  }, [communicationUserId]);

  // ================= PRIVATE CONVERSATION LIST =================

  useEffect(() => {

    if (!communicationUserId) {
      return;
    }

    const privateQuery =
      query(
        collection(
          db,
          "communication_conversations"
        ),
        where(
          "participantIds",
          "array-contains",
          communicationUserId
        )
      );

    const unsubscribe =
      onSnapshot(
        privateQuery,

        snapshot => {

          const conversationList =
            snapshot.docs
              .map(conversationDocument => ({
                id: conversationDocument.id,
                conversationType: "private",
                ...conversationDocument.data()
              }))
              .filter(conversation => {

                return (
                  conversation.type ===
                    "private" ||
                  !conversation.type
                );
              });

          setPrivateConversations(
            conversationList
          );

          setPrivateLoading(false);
        },

        error => {

          console.error(
            "Private conversation error:",
            error
          );

          setErrorMessage(
            error.message ||
            "Unable to load private conversations."
          );

          setPrivateLoading(false);
        }
      );

    return () => unsubscribe();

  }, [communicationUserId]);

  // ================= USER STATUS =================

  const getUserRoleValue =
    user => {

      return (
        user?.role ||
        user?.roleValue ||
        user?.userRole ||
        ""
      );
    };

  // ================= ROLE LABEL =================

  const getRoleLabel =
    roleValue => {

      if (!roleValue) {
        return "User";
      }

      const role =
        roleMaster.find(item => {

          const value =
            item.value ||
            item.roleValue ||
            item.id;

          return (
            String(value) ===
            String(roleValue)
          );
        });

      return (
        role?.label ||
        role?.roleName ||
        role?.name ||
        roleValue
      );
    };

  // ================= AVAILABLE ROLE FILTERS =================

  const availableRoles =
    useMemo(() => {

      const roleMap =
        new Map();

      roleMaster.forEach(role => {

        const value =
          role.value ||
          role.roleValue ||
          role.id;

        const label =
          role.label ||
          role.roleName ||
          role.name ||
          value;

        if (value) {

          roleMap.set(
            String(value),
            String(label)
          );
        }
      });

      users.forEach(user => {

        const value =
          getUserRoleValue(user);

        if (
          value &&
          !roleMap.has(
            String(value)
          )
        ) {

          roleMap.set(
            String(value),
            String(value)
          );
        }
      });

      return Array
        .from(roleMap.entries())
        .map(([value, label]) => ({
          value,
          label
        }))
        .sort(
          (firstRole, secondRole) =>
            firstRole.label.localeCompare(
              secondRole.label
            )
        );

    }, [
      roleMaster,
      users
    ]);

  // ================= TIMESTAMP =================

  const getTimestampMilliseconds =
    timestamp => {

      if (!timestamp) {
        return 0;
      }

      if (
        typeof timestamp?.toMillis ===
        "function"
      ) {

        return timestamp.toMillis();
      }

      if (
        typeof timestamp?.toDate ===
        "function"
      ) {

        return timestamp
          .toDate()
          .getTime();
      }

      const convertedDate =
        new Date(timestamp);

      return Number.isNaN(
        convertedDate.getTime()
      )
        ? 0
        : convertedDate.getTime();
    };

  // ================= FORMAT TIME =================

  const formatConversationTime =
    timestamp => {

      if (!timestamp) {
        return "";
      }

      let date;

      if (
        typeof timestamp?.toDate ===
        "function"
      ) {

        date = timestamp.toDate();

      } else {

        date = new Date(timestamp);
      }

      if (
        Number.isNaN(
          date.getTime()
        )
      ) {

        return "";
      }

      const today =
        new Date();

      const isToday =
        date.toDateString() ===
        today.toDateString();

      if (isToday) {

        return date.toLocaleTimeString(
          "en-IN",
          {
            hour: "2-digit",
            minute: "2-digit"
          }
        );
      }

      const yesterday =
        new Date();

      yesterday.setDate(
        yesterday.getDate() - 1
      );

      if (
        date.toDateString() ===
        yesterday.toDateString()
      ) {

        return "Yesterday";
      }

      return date.toLocaleDateString(
        "en-IN",
        {
          day: "2-digit",
          month: "short"
        }
      );
    };

  // ================= INITIALS =================

  const getInitials =
    name => {

      if (!name) {
        return "TT";
      }

      return String(name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(
          word =>
            word
              .charAt(0)
              .toUpperCase()
        )
        .join("");
    };

  // ================= USER IMAGE =================

  const getUserImage =
    user => {

      return (
        user?.profileImage ||
        user?.photoUrl ||
        user?.imageUrl ||
        user?.profilePhoto ||
        ""
      );
    };

  // ================= GROUP IMAGE =================

  const getGroupImage =
    group => {

      return (
        group?.groupImageUrl ||
        group?.imageUrl ||
        group?.photoUrl ||
        ""
      );
    };

  // ================= OTHER PRIVATE USER =================

  const getOtherParticipantId =
    conversation => {

      return (
        conversation
          ?.participantIds
          ?.find(
            participantId =>
              participantId !==
              communicationUserId
          ) || ""
      );
    };

  const getPrivateConversationUser =
    conversation => {

      const otherUserId =
        getOtherParticipantId(
          conversation
        );

      if (
        otherUserId &&
        userMap[otherUserId]
      ) {

        return userMap[otherUserId];
      }

      return {
        id: otherUserId,

        name:
          conversation
            ?.participantNames
            ?.[otherUserId] ||
          "ERP User",

        email:
          conversation
            ?.participantEmails
            ?.[otherUserId] ||
          "",

        role:
          conversation
            ?.participantRoles
            ?.[otherUserId] ||
          "",

        profileImage:
          conversation
            ?.participantImages
            ?.[otherUserId] ||
          ""
      };
    };

  // ================= UNREAD COUNT =================

  const getUnreadCount =
    conversation => {

      if (
        conversation?.unreadCounts &&
        typeof conversation
          .unreadCounts[
            communicationUserId
          ] === "number"
      ) {

        return conversation
          .unreadCounts[
            communicationUserId
          ];
      }

      return 0;
    };

  // ================= TOTAL UNREAD =================

  const totalUnreadMessages =
    useMemo(() => {

      const allItems = [
        ...groups,
        ...privateConversations
      ];

      return allItems.reduce(
        (total, item) => {

          return (
            total +
            getUnreadCount(item)
          );
        },
        0
      );

    }, [
      groups,
      privateConversations,
      communicationUserId
    ]);

  // ================= COMBINED CHAT LIST =================

  const allConversations =
    useMemo(() => {

      const conversationList = [
        ...groups.map(group => ({
          ...group,
          conversationType: "group"
        })),

        ...privateConversations.map(
          conversation => ({
            ...conversation,
            conversationType: "private"
          })
        )
      ];

      conversationList.sort(
        (
          firstConversation,
          secondConversation
        ) => {

          const firstTime =
            getTimestampMilliseconds(
              firstConversation.lastMessageAt ||
              firstConversation.updatedAt ||
              firstConversation.createdAt
            );

          const secondTime =
            getTimestampMilliseconds(
              secondConversation.lastMessageAt ||
              secondConversation.updatedAt ||
              secondConversation.createdAt
            );

          return secondTime - firstTime;
        }
      );

      return conversationList;

    }, [
      groups,
      privateConversations
    ]);

  // ================= FILTER CHAT LIST =================

  const filteredConversations =
    useMemo(() => {

      const searchValue =
        searchText
          .trim()
          .toLowerCase();

      return allConversations.filter(
        conversation => {

          const unreadCount =
            getUnreadCount(
              conversation
            );

          let displayName = "";
          let displayEmail = "";
          let displayRole = "";

          if (
            conversation.conversationType ===
            "group"
          ) {

            displayName =
              conversation.name || "";

          } else {

            const otherUser =
              getPrivateConversationUser(
                conversation
              );

            displayName =
              otherUser.name || "";

            displayEmail =
              otherUser.email || "";

            displayRole =
              getRoleLabel(
                getUserRoleValue(
                  otherUser
                )
              );
          }

          const searchableContent = [
            displayName,
            displayEmail,
            displayRole,
            conversation.description,
            conversation.lastMessage,
            conversation.lastMessageByName
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          const matchesSearch =
            !searchValue ||
            searchableContent.includes(
              searchValue
            );

          let matchesFilter =
            true;

          if (
            conversationFilter ===
            "unread"
          ) {

            matchesFilter =
              unreadCount > 0;
          }

          if (
            conversationFilter ===
            "groups"
          ) {

            matchesFilter =
              conversation
                .conversationType ===
              "group";
          }

          if (
            conversationFilter ===
            "private"
          ) {

            matchesFilter =
              conversation
                .conversationType ===
              "private";
          }

          return (
            matchesSearch &&
            matchesFilter
          );
        }
      );

    }, [
      allConversations,
      searchText,
      conversationFilter,
      userMap,
      roleMaster,
      communicationUserId
    ]);

  // ================= FILTER USER LIST =================

  const filteredUsers =
    useMemo(() => {

      const searchValue =
        searchText
          .trim()
          .toLowerCase();

      return users.filter(user => {

        if (
          user.id ===
          communicationUserId
        ) {

          return false;
        }

        const roleValue =
          getUserRoleValue(user);

        const roleLabel =
          getRoleLabel(roleValue);

        const matchesRole =
          selectedRole === "all" ||
          String(roleValue) ===
            String(selectedRole);

        const searchableContent = [
          user.name,
          user.email,
          user.phone,
          user.mobile,
          user.mobileNumber,
          roleLabel,
          user.collegeName,
          user.departmentName,
          user.branchName,
          user.facultyCode,
          user.enrollmentNumber,
          user.studentCode
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        const matchesSearch =
          !searchValue ||
          searchableContent.includes(
            searchValue
          );

        return (
          matchesRole &&
          matchesSearch
        );
      });

    }, [
      users,
      searchText,
      selectedRole,
      roleMaster,
      communicationUserId
    ]);

  // ================= DISPLAY NAME =================

  const getConversationDisplayName =
    conversation => {

      if (
        conversation.conversationType ===
        "group"
      ) {

        return (
          conversation.name ||
          "Unnamed Group"
        );
      }

      const otherUser =
        getPrivateConversationUser(
          conversation
        );

      return (
        otherUser.name ||
        "ERP User"
      );
    };

  // ================= DISPLAY IMAGE =================

  const getConversationImage =
    conversation => {

      if (
        conversation.conversationType ===
        "group"
      ) {

        return getGroupImage(
          conversation
        );
      }

      const otherUser =
        getPrivateConversationUser(
          conversation
        );

      return getUserImage(
        otherUser
      );
    };

  // ================= LAST MESSAGE PREVIEW =================

  const getLastMessagePreview =
    conversation => {

      if (
        conversation.lastMessage
      ) {

        return conversation.lastMessage;
      }

      if (
        conversation.lastMessageType ===
        "image"
      ) {

        return "📷 Photo";
      }

      if (
        conversation.lastMessageType ===
        "audio"
      ) {

        return "🎤 Voice message";
      }

      if (
        conversation.lastMessageType ===
        "video"
      ) {

        return "🎥 Video";
      }

      if (
        conversation.lastMessageType ===
        "file"
      ) {

        return "📎 Document";
      }

      if (
        conversation.conversationType ===
        "group"
      ) {

        return (
          conversation.description ||
          "You were added to this group."
        );
      }

      return "Start a conversation";
    };

  // ================= OPEN EXISTING CHAT =================

  const handleOpenConversation =
    conversation => {

      if (
        conversation.conversationType ===
        "group"
      ) {

        navigate(
          `/communication/chat/${conversation.id}`
        );

        return;
      }

      navigate(
        `/communication/private/${conversation.id}`
      );
    };

  // ================= PRIVATE CONVERSATION ID =================

  const createPrivateConversationId =
    otherUserId => {

      const participantIds = [
        communicationUserId,
        otherUserId
      ].sort();

      return (
        `private_${participantIds[0]}_${participantIds[1]}`
      );
    };

  // ================= START PRIVATE CHAT =================

  const handleStartPrivateChat =
    async selectedUser => {

      if (
        !selectedUser?.id ||
        !communicationUserId ||
        selectedUser.id ===
          communicationUserId
      ) {

        return;
      }

      setOpeningUserId(
        selectedUser.id
      );

      setErrorMessage("");

      try {

        const conversationId =
          createPrivateConversationId(
            selectedUser.id
          );

        const conversationRef =
          doc(
            db,
            "communication_conversations",
            conversationId
          );

        const conversationSnapshot =
          await getDoc(
            conversationRef
          );

        if (
          !conversationSnapshot.exists()
        ) {

          const participantIds = [
            communicationUserId,
            selectedUser.id
          ].sort();

          await setDoc(
            conversationRef,
            {
              type: "private",

              participantIds,

              participantKey:
                participantIds.join("_"),

              participantNames: {
                [communicationUserId]:
                  currentUser?.name ||
                  "ERP User",

                [selectedUser.id]:
                  selectedUser.name ||
                  "ERP User"
              },

              participantEmails: {
                [communicationUserId]:
                  currentUser?.email ||
                  "",

                [selectedUser.id]:
                  selectedUser.email ||
                  ""
              },

              participantRoles: {
                [communicationUserId]:
                  getUserRoleValue(
                    currentUser
                  ),

                [selectedUser.id]:
                  getUserRoleValue(
                    selectedUser
                  )
              },

              participantImages: {
                [communicationUserId]:
                  getUserImage(
                    currentUser
                  ),

                [selectedUser.id]:
                  getUserImage(
                    selectedUser
                  )
              },

              unreadCounts: {
                [communicationUserId]: 0,
                [selectedUser.id]: 0
              },

              lastMessage: "",
              lastMessageType: "",
              lastMessageBy: "",
              lastMessageByName: "",
              lastMessageAt: null,

              createdBy:
                communicationUserId,

              createdAt:
                serverTimestamp(),

              updatedAt:
                serverTimestamp()
            }
          );
        }

        navigate(
          `/communication/private/${conversationId}`
        );

      } catch (error) {

        console.error(
          "Private conversation error:",
          error
        );

        setErrorMessage(
          error.message ||
          "Unable to open private conversation."
        );

      } finally {

        setOpeningUserId("");
      }
    };

  // ================= CREATE GROUP =================

  const handleCreateGroup =
    () => {

      navigate(
        "/communication/create-group"
      );
    };

  // ================= NOTIFICATIONS =================

  const handleOpenNotifications =
    () => {

      navigate(
        "/communication/notifications"
      );
    };

  // ================= PROFILE =================

  const handleOpenProfile =
    () => {

      navigate(
        "/communication/profile"
      );
    };

  // ================= CHANGE VIEW =================

  const handleViewChange =
    view => {

      setActiveView(view);
      setSearchText("");
      setSelectedRole("all");
      setConversationFilter("all");
    };

  // ================= CLEAR SESSION =================

  const clearCommunicationSession =
    () => {

      sessionStorage.removeItem(
        "communicationAuthenticated"
      );

      sessionStorage.removeItem(
        "communicationUserId"
      );

      sessionStorage.removeItem(
        "communicationAuthUid"
      );

      sessionStorage.removeItem(
        "communicationLoginMethod"
      );

      sessionStorage.removeItem(
        "communicationUserName"
      );

      sessionStorage.removeItem(
        "communicationUserEmail"
      );

      sessionStorage.removeItem(
        "communicationUserRole"
      );
    };

  // ================= LOGOUT =================

  const handleCommunicationLogout =
    async () => {

      try {

        await signOut(
          communicationAuth
        );

      } catch (error) {

        console.error(
          "Communication logout error:",
          error
        );

      } finally {

        clearCommunicationSession();

        navigate(
          "/communication/login",
          {
            replace: true
          }
        );
      }
    };

  // ================= AUTH LOADING =================

  if (!authenticationReady) {

    return (
      <div className="container-fluid">

        <div className="content-wrapper">

          <div className="text-center p-5">

            <div
              className="spinner-border text-primary"
              role="status"
            >
              <span className="sr-only">
                Loading...
              </span>
            </div>

            <p className="text-muted mt-3">
              Checking communication login...
            </p>

          </div>

        </div>

      </div>
    );
  }

  const conversationLoading =
    groupsLoading ||
    privateLoading;

  return (
    <div className="container-fluid">

      {/* ================= PAGE HEADER ================= */}

      <div className="page-header">

        <ol className="breadcrumb">

          <li className="breadcrumb-item">
            ERP
          </li>

          <li className="breadcrumb-item active">
            Communication
          </li>

        </ol>

      </div>

      {/* ================= CONTENT ================= */}

      <div className="content-wrapper">

        <div className="row gutters">

          {/* ================= LEFT COMMUNICATION PANEL ================= */}

          <div className="col-xl-5 col-lg-5 col-md-6 col-sm-12">

            <div
              className="card"
              style={{
                height:
                  "calc(100vh - 155px)"
              }}
            >

              {/* ================= USER HEADER ================= */}

              <div className="card-header">

                <div className="row align-items-center">

                  <div className="col-auto">

                    <button
                      type="button"
                      className="btn btn-link p-0"
                      onClick={
                        handleOpenProfile
                      }
                    >

                      {getUserImage(
                        currentUser
                      ) ? (

                        <img
                          src={
                            getUserImage(
                              currentUser
                            )
                          }
                          alt={
                            currentUser?.name ||
                            "ERP User"
                          }
                          className="rounded-circle"
                          width="45"
                          height="45"
                          style={{
                            objectFit: "cover"
                          }}
                        />

                      ) : (

                        <span
                          className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center"
                          style={{
                            width: "45px",
                            height: "45px",
                            fontWeight: "bold"
                          }}
                        >
                          {getInitials(
                            currentUser?.name
                          )}
                        </span>

                      )}

                    </button>

                  </div>

                  <div className="col">

                    <div className="card-title mb-0">

                      {currentUser?.name ||
                        "ERP User"}

                    </div>

                    <small className="text-muted">

                      {getRoleLabel(
                        getUserRoleValue(
                          currentUser
                        )
                      )}

                    </small>

                  </div>

                  <div className="col-auto">

                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm mr-1"
                      onClick={
                        handleOpenNotifications
                      }
                      title="Notifications"
                    >
                      🔔

                      {totalUnreadMessages >
                        0 && (

                        <span className="badge badge-danger ml-1">

                          {totalUnreadMessages >
                          99
                            ? "99+"
                            : totalUnreadMessages}

                        </span>

                      )}

                    </button>

                    <button
                      type="button"
                      className="btn btn-primary btn-sm mr-1"
                      onClick={
                        handleCreateGroup
                      }
                      title="Create group"
                    >
                      +
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm"
                      onClick={
                        handleCommunicationLogout
                      }
                      title="Communication logout"
                    >
                      ⋮
                    </button>

                  </div>

                </div>

              </div>

              {/* ================= CHATS / USERS TABS ================= */}

              <div className="card-body border-bottom pb-2">

                <div className="row mb-3">

                  <div className="col-6">

                    <button
                      type="button"
                      className={
                        activeView === "chats"
                          ? "btn btn-success btn-block"
                          : "btn btn-outline-secondary btn-block"
                      }
                      onClick={() =>
                        handleViewChange(
                          "chats"
                        )
                      }
                    >
                      Chats

                      {totalUnreadMessages >
                        0 && (

                        <span className="badge badge-light ml-2">

                          {totalUnreadMessages}

                        </span>

                      )}

                    </button>

                  </div>

                  <div className="col-6">

                    <button
                      type="button"
                      className={
                        activeView === "users"
                          ? "btn btn-success btn-block"
                          : "btn btn-outline-secondary btn-block"
                      }
                      onClick={() =>
                        handleViewChange(
                          "users"
                        )
                      }
                    >
                      All Users

                      <span className="badge badge-light ml-2">

                        {Math.max(
                          users.length - 1,
                          0
                        )}

                      </span>

                    </button>

                  </div>

                </div>

                {/* ================= SEARCH ================= */}

                <div className="input-group">

                  <div className="input-group-prepend">

                    <span className="input-group-text">
                      🔍
                    </span>

                  </div>

                  <input
                    type="text"
                    className="form-control"
                    placeholder={
                      activeView === "chats"
                        ? "Search conversations"
                        : "Search users by name, email or department"
                    }
                    value={searchText}
                    onChange={event =>
                      setSearchText(
                        event.target.value
                      )
                    }
                  />

                  {searchText && (

                    <div className="input-group-append">

                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() =>
                          setSearchText("")
                        }
                      >
                        ×
                      </button>

                    </div>

                  )}

                </div>

                {/* ================= CHAT FILTERS ================= */}

                {activeView === "chats" && (

                  <div className="mt-3">

                    <button
                      type="button"
                      className={
                        conversationFilter === "all"
                          ? "btn btn-success btn-sm mr-1 mb-1"
                          : "btn btn-outline-secondary btn-sm mr-1 mb-1"
                      }
                      onClick={() =>
                        setConversationFilter(
                          "all"
                        )
                      }
                    >
                      All
                    </button>

                    <button
                      type="button"
                      className={
                        conversationFilter === "unread"
                          ? "btn btn-success btn-sm mr-1 mb-1"
                          : "btn btn-outline-secondary btn-sm mr-1 mb-1"
                      }
                      onClick={() =>
                        setConversationFilter(
                          "unread"
                        )
                      }
                    >
                      Unread
                    </button>

                    <button
                      type="button"
                      className={
                        conversationFilter === "private"
                          ? "btn btn-success btn-sm mr-1 mb-1"
                          : "btn btn-outline-secondary btn-sm mr-1 mb-1"
                      }
                      onClick={() =>
                        setConversationFilter(
                          "private"
                        )
                      }
                    >
                      Private
                    </button>

                    <button
                      type="button"
                      className={
                        conversationFilter === "groups"
                          ? "btn btn-success btn-sm mb-1"
                          : "btn btn-outline-secondary btn-sm mb-1"
                      }
                      onClick={() =>
                        setConversationFilter(
                          "groups"
                        )
                      }
                    >
                      Groups
                    </button>

                  </div>

                )}

                {/* ================= ROLE FILTER ================= */}

                {activeView === "users" && (

                  <div className="mt-3">

                    <label>
                      Filter Users by Role
                    </label>

                    <select
                      className="form-control"
                      value={selectedRole}
                      onChange={event =>
                        setSelectedRole(
                          event.target.value
                        )
                      }
                    >

                      <option value="all">
                        All Roles
                      </option>

                      {availableRoles.map(
                        role => (

                          <option
                            key={role.value}
                            value={role.value}
                          >
                            {role.label}
                          </option>

                        )
                      )}

                    </select>

                  </div>

                )}

              </div>

              {/* ================= ERROR ================= */}

              {errorMessage && (

                <div className="alert alert-danger m-3">

                  {errorMessage}

                  <button
                    type="button"
                    className="close"
                    onClick={() =>
                      setErrorMessage("")
                    }
                  >
                    <span>×</span>
                  </button>

                </div>

              )}

              {/* ================= CHAT LIST ================= */}

              {activeView === "chats" && (

                <div
                  className="list-group list-group-flush"
                  style={{
                    flex: 1,
                    overflowY: "auto"
                  }}
                >

                  {conversationLoading && (

                    <div className="text-center p-5">

                      <div
                        className="spinner-border text-primary"
                        role="status"
                      >
                        <span className="sr-only">
                          Loading...
                        </span>
                      </div>

                      <p className="text-muted mt-3">
                        Loading conversations...
                      </p>

                    </div>

                  )}

                  {!conversationLoading &&
                  filteredConversations.length ===
                    0 && (

                    <div className="text-center p-5">

                      <h5>
                        No conversations found
                      </h5>

                      <p className="text-muted">

                        Open the All Users tab to
                        start a private chat, or
                        create a new group.

                      </p>

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          handleViewChange(
                            "users"
                          )
                        }
                      >
                        View All Users
                      </button>

                    </div>

                  )}

                  {!conversationLoading &&
                  filteredConversations.map(
                    conversation => {

                      const unreadCount =
                        getUnreadCount(
                          conversation
                        );

                      const displayName =
                        getConversationDisplayName(
                          conversation
                        );

                      const displayImage =
                        getConversationImage(
                          conversation
                        );

                      return (

                        <button
                          key={
                            `${conversation.conversationType}_${conversation.id}`
                          }
                          type="button"
                          className="list-group-item list-group-item-action"
                          onClick={() =>
                            handleOpenConversation(
                              conversation
                            )
                          }
                        >

                          <div className="row align-items-center">

                            <div className="col-auto">

                              {displayImage ? (

                                <img
                                  src={displayImage}
                                  alt={displayName}
                                  className="rounded-circle"
                                  width="55"
                                  height="55"
                                  style={{
                                    objectFit:
                                      "cover"
                                  }}
                                />

                              ) : (

                                <span
                                  className={
                                    conversation.conversationType ===
                                    "group"
                                      ? "rounded-circle bg-success text-white d-flex align-items-center justify-content-center"
                                      : "rounded-circle bg-primary text-white d-flex align-items-center justify-content-center"
                                  }
                                  style={{
                                    width: "55px",
                                    height: "55px",
                                    fontWeight:
                                      "bold",
                                    fontSize:
                                      "16px"
                                  }}
                                >
                                  {getInitials(
                                    displayName
                                  )}
                                </span>

                              )}

                            </div>

                            <div className="col">

                              <div className="d-flex justify-content-between align-items-center">

                                <h6 className="mb-1 text-truncate">

                                  {displayName}

                                  {conversation.conversationType ===
                                    "group" && (

                                    <small className="text-muted ml-1">
                                      👥
                                    </small>

                                  )}

                                </h6>

                                <small
                                  className={
                                    unreadCount > 0
                                      ? "text-success"
                                      : "text-muted"
                                  }
                                >

                                  {formatConversationTime(
                                    conversation.lastMessageAt ||
                                    conversation.updatedAt ||
                                    conversation.createdAt
                                  )}

                                </small>

                              </div>

                              <div className="d-flex justify-content-between align-items-center">

                                <div
                                  className="text-muted text-truncate"
                                  style={{
                                    maxWidth:
                                      "85%",
                                    fontSize:
                                      "12px"
                                  }}
                                >

                                  {conversation.lastMessageBy ===
                                    communicationUserId && (
                                    <span>
                                      ✓{" "}
                                    </span>
                                  )}

                                  {conversation
                                    .lastMessageByName &&
                                  conversation.lastMessageBy !==
                                    communicationUserId &&
                                  conversation.conversationType ===
                                    "group" && (

                                    <strong>

                                      {
                                        conversation
                                          .lastMessageByName
                                      }
                                      :{" "}

                                    </strong>

                                  )}

                                  {getLastMessagePreview(
                                    conversation
                                  )}

                                </div>

                                {unreadCount >
                                  0 && (

                                  <span className="badge badge-success badge-pill">

                                    {unreadCount >
                                    99
                                      ? "99+"
                                      : unreadCount}

                                  </span>

                                )}

                              </div>

                              {conversation.conversationType ===
                                "group" ? (

                                <small className="text-muted">

                                  {conversation.memberCount ||
                                    conversation.memberIds
                                      ?.length ||
                                    0}{" "}
                                  members

                                </small>

                              ) : (

                                <small className="text-muted">

                                  {getRoleLabel(
                                    getUserRoleValue(
                                      getPrivateConversationUser(
                                        conversation
                                      )
                                    )
                                  )}

                                </small>

                              )}

                            </div>

                          </div>

                        </button>

                      );
                    }
                  )}

                </div>

              )}

              {/* ================= ALL USERS LIST ================= */}

              {activeView === "users" && (

                <div
                  className="list-group list-group-flush"
                  style={{
                    flex: 1,
                    overflowY: "auto"
                  }}
                >

                  {usersLoading && (

                    <div className="text-center p-5">

                      <div
                        className="spinner-border text-primary"
                        role="status"
                      >
                        <span className="sr-only">
                          Loading...
                        </span>
                      </div>

                      <p className="text-muted mt-3">
                        Loading ERP users...
                      </p>

                    </div>

                  )}

                  {!usersLoading &&
                  filteredUsers.length ===
                    0 && (

                    <div className="text-center p-5">

                      <h5>
                        No users found
                      </h5>

                      <p className="text-muted">

                        Try changing the role
                        filter or search keyword.

                      </p>

                    </div>

                  )}

                  {!usersLoading &&
                  filteredUsers.map(user => {

                    const userImage =
                      getUserImage(user);

                    const roleValue =
                      getUserRoleValue(user);

                    return (

                      <button
                        key={user.id}
                        type="button"
                        className="list-group-item list-group-item-action"
                        disabled={
                          openingUserId ===
                          user.id
                        }
                        onClick={() =>
                          handleStartPrivateChat(
                            user
                          )
                        }
                      >

                        <div className="row align-items-center">

                          <div className="col-auto">

                            {userImage ? (

                              <img
                                src={userImage}
                                alt={
                                  user.name ||
                                  "ERP User"
                                }
                                className="rounded-circle"
                                width="52"
                                height="52"
                                style={{
                                  objectFit:
                                    "cover"
                                }}
                              />

                            ) : (

                              <span
                                className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center"
                                style={{
                                  width: "52px",
                                  height: "52px",
                                  fontWeight:
                                    "bold"
                                }}
                              >
                                {getInitials(
                                  user.name
                                )}
                              </span>

                            )}

                          </div>

                          <div className="col">

                            <div className="d-flex justify-content-between align-items-center">

                              <h6 className="mb-1">

                                {user.name ||
                                  "ERP User"}

                              </h6>

                              <span className="badge badge-primary">

                                {getRoleLabel(
                                  roleValue
                                )}

                              </span>

                            </div>

                            <div
                              className="text-muted text-truncate"
                              style={{
                                fontSize:
                                  "12px"
                              }}
                            >

                              {user.email ||
                                user.phone ||
                                user.mobile ||
                                "No contact information"}

                            </div>

                            <small className="text-muted">

                              {[
                                user.collegeName,
                                user.departmentName,
                                user.branchName
                              ]
                                .filter(Boolean)
                                .join(" • ") ||
                                "TechTrooper ERP"}

                            </small>

                          </div>

                          <div className="col-auto">

                            <span className="btn btn-success btn-sm">

                              {openingUserId ===
                              user.id
                                ? "Opening..."
                                : "Chat"}

                            </span>

                          </div>

                        </div>

                      </button>

                    );
                  })}

                </div>

              )}

            </div>

          </div>

          {/* ================= RIGHT WELCOME PANEL ================= */}

          <div className="col-xl-7 col-lg-7 col-md-6 d-none d-md-block">

            <div
              className="card"
              style={{
                height:
                  "calc(100vh - 155px)"
              }}
            >

              <div className="card-body d-flex align-items-center justify-content-center">

                <div className="text-center">

                  <div
                    className="rounded-circle bg-light d-inline-flex align-items-center justify-content-center mb-4"
                    style={{
                      width: "140px",
                      height: "140px",
                      fontSize: "42px"
                    }}
                  >
                    {activeView === "users"
                      ? "👤"
                      : "💬"}
                  </div>

                  <h3>
                    {activeView === "users"
                      ? "Choose an ERP User"
                      : "TechTrooper Communication"}
                  </h3>

                  <p className="text-muted">

                    {activeView === "users"
                      ? "Choose any active ERP user from the list to begin a private conversation."
                      : "Select a private chat or group from the left side to open the conversation."}

                  </p>

                  <p className="text-muted">

                    Messages, photos, documents,
                    videos, voice notes and
                    real-time notifications will
                    be supported.

                  </p>

                  <hr />

                  <small className="text-muted">
                    🔒 Secure communication for authenticated ERP users
                  </small>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

export default CommunicationHome;
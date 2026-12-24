import React, { useEffect, useMemo, useState } from "react";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { db } from "../firebase/firebase";

import {
  getAllERPUrls,
  getStaticPageMeta,
  normalizeMenuPath,
  normalizePermissionDocument,
  normalizePermissions,
  suggestDashboardUrl,
} from "../Utils/adminMenuConfig";

/* ============================================================
   ACTIONS
============================================================ */

const ACTIONS = [
  { key: "view", label: "View" },
  { key: "add", label: "Add" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" },
  { key: "activate", label: "Activate" },
  { key: "deactivate", label: "Deactivate" },
  { key: "print", label: "Print" },
  { key: "import", label: "Import" },
  { key: "export", label: "Export" },
  { key: "approve", label: "Approve" },
  { key: "reject", label: "Reject" },
  { key: "download", label: "Download" },
];

const createId = (prefix = "id") =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const normalizeExtendedPermissions = (source = {}) => ({
  ...normalizePermissions(source),
  activate: source?.activate === true,
  deactivate: source?.deactivate === true,
});

const emptyPermissions = () =>
  normalizeExtendedPermissions({});

const createEmptySubMenu = () => ({
  subMenuId: createId("submenu"),
  subMenuName: "",
  pageUrl: "",
  subMenuOrder: 1,
  permissions: emptyPermissions(),
});

const createEmptyMasterMenu = () => ({
  menuId: createId("menu"),
  masterMenuName: "",
  menuOrder: 1,
  subMenus: [createEmptySubMenu()],
});

/* ============================================================
   USER HELPERS
============================================================ */

const normalizeRoleKey = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

const getUserName = (user = {}) =>
  String(
    user.name ||
      user.fullName ||
      user.facultyName ||
      user.studentName ||
      user.displayName ||
      user.userName ||
      user.email ||
      "User"
  ).trim();

const getRawUserRoles = (user = {}) => {
  const values = [];

  if (Array.isArray(user.roles)) {
    values.push(...user.roles);
  }

  [
    user.primaryRole,
    user.role,
    user.roleValue,
    user.roleKey,
    user.roleName,
    user.roleId,
  ]
    .filter(Boolean)
    .forEach((role) => values.push(role));

  return values;
};

const getRawRoleValue = (role) => {
  if (!role) return "";

  if (typeof role === "string") {
    return role.trim();
  }

  return String(
    role.value ||
      role.role ||
      role.roleValue ||
      role.roleKey ||
      role.roleId ||
      role.id ||
      role.label ||
      role.name ||
      role.roleName ||
      ""
  ).trim();
};

/* ============================================================
   COMPONENT
============================================================ */

export const AdminPermissionManager = () => {
  /* ============================================================
     PERMISSION TARGET

     role = existing role-wise permission
     user = individual username-wise permission
  ============================================================ */

  const [permissionTarget, setPermissionTarget] = useState("role");

  /* ROLE */
  const [roles, setRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState("");

  /* USER */
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [userSearch, setUserSearch] = useState("");

  /* COMMON PERMISSION EDITOR */
  const [dashboardMenuName, setDashboardMenuName] = useState("Dashboard");
  const [dashboardUrl, setDashboardUrl] = useState("");
  const [menus, setMenus] = useState([createEmptyMasterMenu()]);

  const [loadingRoles, setLoadingRoles] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingPermissions, setLoadingPermissions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });

  /* ============================================================
     MESSAGE
  ============================================================ */

  const showMessage = (type, text) => {
    setMessage({ type, text });

    window.setTimeout(() => {
      setMessage({ type: "", text: "" });
    }, 3500);
  };

  /* ============================================================
     ROLE MASTER
  ============================================================ */

  useEffect(() => {
    const loadRoles = async () => {
      try {
        setLoadingRoles(true);

        const snapshot = await getDocs(collection(db, "role_master"));

        let list = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));

        list = list.filter((role) => {
          if (!role.status) return true;
          return String(role.status).trim().toLowerCase() === "active";
        });

        list = list.filter((role) => role.value && role.label);

        list.sort((a, b) =>
          String(a.label).localeCompare(String(b.label))
        );

        setRoles(list);

        if (list.length > 0) {
          const firstNonSuperAdmin =
            list.find(
              (role) =>
                String(role.value).replace(/[\s_-]/g, "").toLowerCase() !==
                "superadmin"
            ) || list[0];

          setSelectedRole(firstNonSuperAdmin.value);
        }
      } catch (error) {
        console.error("Unable to load role master:", error);
        showMessage("danger", "Unable to load roles.");
      } finally {
        setLoadingRoles(false);
      }
    };

    loadRoles();
  }, []);

  const selectedRoleData = useMemo(
    () => roles.find((role) => role.value === selectedRole),
    [roles, selectedRole]
  );

  /* ============================================================
     USERS
  ============================================================ */

  useEffect(() => {
    const loadUsers = async () => {
      try {
        setLoadingUsers(true);

        const snapshot = await getDocs(collection(db, "users"));

        let list = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));

        list.sort((a, b) => {
          const nameCompare = getUserName(a).localeCompare(getUserName(b));

          if (nameCompare !== 0) return nameCompare;

          return String(a.email || "").localeCompare(String(b.email || ""));
        });

        setUsers(list);

        if (list.length > 0) {
          setSelectedUserId((previous) => previous || list[0].id);
        }
      } catch (error) {
        console.error("Unable to load users:", error);
        showMessage("danger", "Unable to load users.");
      } finally {
        setLoadingUsers(false);
      }
    };

    loadUsers();
  }, []);

  const selectedUserData = useMemo(
    () => users.find((user) => user.id === selectedUserId) || null,
    [users, selectedUserId]
  );

  const filteredUsers = useMemo(() => {
    const keyword = String(userSearch || "").trim().toLowerCase();

    if (!keyword) return users;

    return users.filter((user) => {
      const roleText = getRawUserRoles(user)
        .map(getRawRoleValue)
        .join(" ");

      return [
        getUserName(user),
        user.email,
        user.mobile,
        user.mobileNumber,
        user.employeeCode,
        user.facultyCode,
        user.rollNumber,
        roleText,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(keyword)
        );
    });
  }, [users, userSearch]);

  const resolveRoleValue = (rawRole) => {
    const rawValue = getRawRoleValue(rawRole);
    const normalized = normalizeRoleKey(rawValue);

    if (!normalized) return "";

    const master = roles.find((role) =>
      [role.id, role.value, role.label, role.name, role.roleName]
        .filter(Boolean)
        .some((candidate) => normalizeRoleKey(candidate) === normalized)
    );

    return String(master?.value || rawValue || "").trim();
  };

  const getUserPrimaryRoleValue = (user) => {
    if (!user) return "";

    const rawRoles = getRawUserRoles(user);

    for (const rawRole of rawRoles) {
      const value = resolveRoleValue(rawRole);

      if (value) return value;
    }

    return "";
  };

  const getUserRoleLabels = (user) => {
    if (!user) return [];

    const result = [];

    getRawUserRoles(user).forEach((rawRole) => {
      const value = resolveRoleValue(rawRole);

      if (!value) return;

      const master = roles.find(
        (role) => normalizeRoleKey(role.value) === normalizeRoleKey(value)
      );

      const label =
        master?.label ||
        (typeof rawRole === "object"
          ? rawRole.label || rawRole.name || value
          : value);

      if (
        !result.some(
          (item) => normalizeRoleKey(item.value) === normalizeRoleKey(value)
        )
      ) {
        result.push({
          value,
          label,
        });
      }
    });

    return result;
  };

  const resetPermissionEditor = (suggestedRole = "") => {
    setDashboardMenuName("Dashboard");
    setDashboardUrl(suggestedRole ? suggestDashboardUrl(suggestedRole) : "");
    setMenus([createEmptyMasterMenu()]);
  };

  const getRawSubMenuPermissions = (
    data,
    normalizedMenu,
    normalizedSub,
    menuIndex,
    subIndex
  ) => {
    const normalizedUrl = normalizeMenuPath(normalizedSub?.pageUrl || "");

    if (Array.isArray(data?.menus)) {
      const rawMenu =
        data.menus.find(
          (item) =>
            item?.menuId &&
            normalizedMenu?.menuId &&
            item.menuId === normalizedMenu.menuId
        ) || data.menus[menuIndex];

      if (rawMenu && Array.isArray(rawMenu.subMenus)) {
        const rawSub =
          rawMenu.subMenus.find(
            (item) =>
              (item?.subMenuId &&
                normalizedSub?.subMenuId &&
                item.subMenuId === normalizedSub.subMenuId) ||
              (normalizeMenuPath(
                item?.pageUrl || item?.path || item?.url || ""
              ) === normalizedUrl)
          ) || rawMenu.subMenus[subIndex];

        if (rawSub) {
          return rawSub.permissions || rawSub.actions || {};
        }
      }
    }

    if (Array.isArray(data?.pages)) {
      const rawPage = data.pages.find(
        (item) =>
          normalizeMenuPath(
            item?.pageUrl || item?.path || item?.url || ""
          ) === normalizedUrl
      );

      if (rawPage) {
        return rawPage.permissions || rawPage.actions || {};
      }
    }

    return normalizedSub?.permissions || {};
  };

  const applyPermissionDocument = (data, fallbackRole = "") => {
    const normalized = normalizePermissionDocument(data || {});

    setDashboardMenuName(
      normalized.dashboard?.menuName ||
        normalized.dashboardName ||
        data?.dashboard?.menuName ||
        data?.dashboardName ||
        "Dashboard"
    );

    setDashboardUrl(
      normalized.dashboardUrl ||
        normalized.dashboard?.pageUrl ||
        data?.dashboard?.pageUrl ||
        (fallbackRole ? suggestDashboardUrl(fallbackRole) : "")
    );

    if (normalized.menus.length > 0) {
      setMenus(
        normalized.menus.map((menu, menuIndex) => ({
          menuId: menu.menuId || createId("menu"),
          masterMenuName: menu.masterMenuName || "",
          menuOrder: menu.menuOrder || menuIndex + 1,
          subMenus:
            menu.subMenus.length > 0
              ? menu.subMenus.map((sub, subIndex) => ({
                  subMenuId: sub.subMenuId || createId("submenu"),
                  subMenuName: sub.subMenuName || "",
                  pageUrl: sub.pageUrl || "",
                  subMenuOrder: sub.subMenuOrder || subIndex + 1,
                  permissions: normalizeExtendedPermissions(
                    getRawSubMenuPermissions(
                      data,
                      menu,
                      sub,
                      menuIndex,
                      subIndex
                    )
                  ),
                }))
              : [createEmptySubMenu()],
        }))
      );
    } else {
      setMenus([createEmptyMasterMenu()]);
    }
  };

  /* ============================================================
     LOAD ROLE PERMISSION
  ============================================================ */

  const loadRolePermissions = async (roleValue) => {
    if (!roleValue) return;

    try {
      setLoadingPermissions(true);

      const snapshot = await getDoc(
        doc(db, "role_page_permissions", roleValue)
      );

      if (!snapshot.exists()) {
        resetPermissionEditor(roleValue);
        return;
      }

      applyPermissionDocument(snapshot.data(), roleValue);
    } catch (error) {
      console.error("Unable to load role permission:", error);
      showMessage("danger", "Unable to load role permission.");
    } finally {
      setLoadingPermissions(false);
    }
  };

  const loadUserPermissions = async (userId) => {
    if (!userId) return;

    const user = users.find((item) => item.id === userId) || null;
    const fallbackRole = getUserPrimaryRoleValue(user);

    try {
      setLoadingPermissions(true);

      const snapshot = await getDoc(
        doc(db, "user_page_permissions", userId)
      );

      if (!snapshot.exists()) {
        /*
         * New username-wise permission starts empty, but its dashboard
         * receives a sensible suggestion from the user's first role.
         */
        resetPermissionEditor(fallbackRole);
        return;
      }

      applyPermissionDocument(snapshot.data(), fallbackRole);
    } catch (error) {
      console.error("Unable to load user permission:", error);
      showMessage("danger", "Unable to load user-wise permission.");
    } finally {
      setLoadingPermissions(false);
    }
  };

  useEffect(() => {
    if (permissionTarget !== "role") return;

    if (selectedRole) {
      loadRolePermissions(selectedRole);
    }
  }, [permissionTarget, selectedRole]);

  useEffect(() => {
    if (permissionTarget !== "user") return;

    if (selectedUserId && users.length > 0) {
      loadUserPermissions(selectedUserId);
    }
  }, [permissionTarget, selectedUserId, users.length]);

  /* ============================================================
     MASTER MENU OPERATIONS
  ============================================================ */

  const addMasterMenu = () => {
    setMenus((previous) => [
      ...previous,
      {
        ...createEmptyMasterMenu(),
        menuOrder: previous.length + 1,
      },
    ]);
  };

  const removeMasterMenu = (menuId) => {
    setMenus((previous) => {
      const next = previous.filter((menu) => menu.menuId !== menuId);

      if (next.length === 0) {
        return [createEmptyMasterMenu()];
      }

      return next.map((menu, index) => ({
        ...menu,
        menuOrder: index + 1,
      }));
    });
  };

  const changeMasterMenuName = (menuId, value) => {
    setMenus((previous) =>
      previous.map((menu) =>
        menu.menuId === menuId
          ? {
              ...menu,
              masterMenuName: value,
            }
          : menu
      )
    );
  };

  /* ============================================================
     SUB MENU OPERATIONS
  ============================================================ */

  const addSubMenu = (menuId) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: [
            ...menu.subMenus,
            {
              ...createEmptySubMenu(),
              subMenuOrder: menu.subMenus.length + 1,
            },
          ],
        };
      })
    );
  };

  const removeSubMenu = (menuId, subMenuId) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        let next = menu.subMenus.filter(
          (sub) => sub.subMenuId !== subMenuId
        );

        if (next.length === 0) {
          next = [createEmptySubMenu()];
        }

        next = next.map((sub, index) => ({
          ...sub,
          subMenuOrder: index + 1,
        }));

        return {
          ...menu,
          subMenus: next,
        };
      })
    );
  };

  const changeSubMenuField = (menuId, subMenuId, field, value) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: menu.subMenus.map((sub) => {
            if (sub.subMenuId !== subMenuId) return sub;

            return {
              ...sub,
              [field]: value,
            };
          }),
        };
      })
    );
  };

  const normalizeSubMenuUrl = (menuId, subMenuId) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: menu.subMenus.map((sub) => {
            if (sub.subMenuId !== subMenuId) return sub;

            const pageUrl = normalizeMenuPath(sub.pageUrl);
            const meta = getStaticPageMeta(pageUrl);

            return {
              ...sub,
              pageUrl,
              subMenuName:
                sub.subMenuName || meta?.menuName || "",
            };
          }),
          masterMenuName:
            menu.masterMenuName ||
            getStaticPageMeta(
              menu.subMenus.find((sub) => sub.subMenuId === subMenuId)
                ?.pageUrl
            )?.groupName ||
            menu.masterMenuName,
        };
      })
    );
  };

  /* ============================================================
     PERMISSION OPERATIONS
  ============================================================ */

  const changePermission = (
    menuId,
    subMenuId,
    actionKey,
    checked
  ) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: menu.subMenus.map((sub) => {
            if (sub.subMenuId !== subMenuId) return sub;

            const permissions = {
              ...sub.permissions,
            };

            if (actionKey === "view" && checked === false) {
              ACTIONS.forEach((action) => {
                permissions[action.key] = false;
              });
            } else {
              if (actionKey !== "view" && checked) {
                permissions.view = true;
              }

              permissions[actionKey] = checked;
            }

            return {
              ...sub,
              permissions,
            };
          }),
        };
      })
    );
  };

  const isAllSelected = (subMenu) =>
    ACTIONS.every(
      (action) => subMenu.permissions?.[action.key] === true
    );

  const toggleAll = (menuId, subMenuId) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: menu.subMenus.map((sub) => {
            if (sub.subMenuId !== subMenuId) return sub;

            const checked = !isAllSelected(sub);
            const permissions = {};

            ACTIONS.forEach((action) => {
              permissions[action.key] = checked;
            });

            return {
              ...sub,
              permissions,
            };
          }),
        };
      })
    );
  };

  const setViewOnly = (menuId, subMenuId) => {
    setMenus((previous) =>
      previous.map((menu) => {
        if (menu.menuId !== menuId) return menu;

        return {
          ...menu,
          subMenus: menu.subMenus.map((sub) =>
            sub.subMenuId === subMenuId
              ? {
                  ...sub,
                  permissions: {
                    ...emptyPermissions(),
                    view: true,
                  },
                }
              : sub
          ),
        };
      })
    );
  };

  /* ============================================================
     SAVE
  ============================================================ */

  const savePermissions = async () => {
    if (permissionTarget === "role" && !selectedRole) {
      showMessage("warning", "Please select a role.");
      return;
    }

    if (permissionTarget === "user" && !selectedUserId) {
      showMessage("warning", "Please select a user.");
      return;
    }

    if (permissionTarget === "user" && !selectedUserData) {
      showMessage("danger", "Selected user could not be found.");
      return;
    }

    const cleanDashboardMenuName =
      String(dashboardMenuName || "Dashboard").trim() || "Dashboard";

    const cleanDashboardUrl = normalizeMenuPath(dashboardUrl);

    if (!cleanDashboardUrl) {
      showMessage("danger", "Default Dashboard URL is required.");
      return;
    }

    try {
      setSaving(true);

      const dashboardPermissions = {
        ...emptyPermissions(),
        view: true,
      };

      const finalMenus = [];

      /*
       * IMPORTANT:
       * Dashboard is always stored as an accessible page.
       * This prevents App.jsx from redirecting the selected role to
       * /unauthorized immediately after login.
       */
      const flatPages = [
        {
          isDashboard: true,
          masterMenuName: "",
          subMenuName: cleanDashboardMenuName,
          pageUrl: cleanDashboardUrl,
          menuOrder: 0,
          subMenuOrder: 0,
          permissions: dashboardPermissions,
        },
      ];

      /* Dashboard URL is reserved and should not be repeated as submenu. */
      const usedUrls = new Set([cleanDashboardUrl.toLowerCase()]);

      for (let menuIndex = 0; menuIndex < menus.length; menuIndex += 1) {
        const menu = menus[menuIndex];
        const masterMenuName = String(menu.masterMenuName || "").trim();

        const enteredSubMenus = menu.subMenus.filter(
          (sub) =>
            String(sub.subMenuName || "").trim() ||
            String(sub.pageUrl || "").trim()
        );

        if (!masterMenuName && enteredSubMenus.length === 0) {
          continue;
        }

        if (!masterMenuName) {
          showMessage(
            "danger",
            `Master Menu Name is required for Menu ${menuIndex + 1}.`
          );
          return;
        }

        if (enteredSubMenus.length === 0) {
          showMessage(
            "danger",
            `Add at least one Sub Menu under "${masterMenuName}".`
          );
          return;
        }

        const finalSubMenus = [];

        for (
          let subIndex = 0;
          subIndex < enteredSubMenus.length;
          subIndex += 1
        ) {
          const sub = enteredSubMenus[subIndex];
          const subMenuName = String(sub.subMenuName || "").trim();
          const pageUrl = normalizeMenuPath(sub.pageUrl);

          if (!subMenuName) {
            showMessage(
              "danger",
              `Sub Menu Name is required under "${masterMenuName}".`
            );
            return;
          }

          if (!pageUrl) {
            showMessage(
              "danger",
              `URL is required for "${subMenuName}".`
            );
            return;
          }

          const lowerUrl = pageUrl.toLowerCase();

          if (usedUrls.has(lowerUrl)) {
            showMessage(
              "danger",
              lowerUrl === cleanDashboardUrl.toLowerCase()
                ? `Dashboard URL ${pageUrl} is already reserved as the role landing page. Do not add it again as a Sub Menu.`
                : `Duplicate URL found: ${pageUrl}`
            );
            return;
          }

          usedUrls.add(lowerUrl);

          const finalSub = {
            subMenuId: sub.subMenuId || createId("submenu"),
            subMenuName,
            pageUrl,
            subMenuOrder: subIndex + 1,
            permissions: normalizeExtendedPermissions(sub.permissions),
          };

          finalSubMenus.push(finalSub);

          flatPages.push({
            masterMenuName,
            subMenuName,
            pageUrl,
            menuOrder: finalMenus.length + 1,
            subMenuOrder: subIndex + 1,
            permissions: normalizeExtendedPermissions(sub.permissions),
          });
        }

        finalMenus.push({
          menuId: menu.menuId || createId("menu"),
          masterMenuName,
          menuOrder: finalMenus.length + 1,
          subMenus: finalSubMenus,
        });
      }

      const commonPermissionData = {
        dashboardName: cleanDashboardMenuName,
        dashboardUrl: cleanDashboardUrl,

        dashboard: {
          menuName: cleanDashboardMenuName,
          pageUrl: cleanDashboardUrl,
          menuOrder: 0,
          permissions: dashboardPermissions,
        },

        menus: finalMenus,
        pages: flatPages,
        updatedAt: serverTimestamp(),
      };

      if (permissionTarget === "role") {
        await setDoc(
          doc(db, "role_page_permissions", selectedRole),
          {
            ...commonPermissionData,

            targetType: "ROLE",
            roleValue: selectedRole,
            roleLabel: selectedRoleData?.label || selectedRole,

            permissionType:
              "DASHBOARD_MASTER_SUBMENU_PERMISSION",
          },
          { merge: true }
        );
      } else {
        const userRoles = getUserRoleLabels(selectedUserData);

        await setDoc(
          doc(db, "user_page_permissions", selectedUserId),
          {
            ...commonPermissionData,

            targetType: "USER",

            userDocumentId: selectedUserId,

            userUid:
              selectedUserData?.uid ||
              selectedUserData?.userId ||
              "",

            userName:
              getUserName(selectedUserData),

            userEmail:
              selectedUserData?.email ||
              "",

            assignedRoles:
              userRoles.map((role) => role.value),

            assignedRoleLabels:
              userRoles.map((role) => role.label),

            permissionType:
              "USER_DASHBOARD_MASTER_SUBMENU_PERMISSION",
          },
          { merge: true }
        );
      }

      setDashboardMenuName(cleanDashboardMenuName);
      setDashboardUrl(cleanDashboardUrl);
      setMenus(
        finalMenus.length > 0
          ? finalMenus
          : [createEmptyMasterMenu()]
      );

      showMessage(
        "success",
        permissionTarget === "role"
          ? `Dashboard, menu and permissions saved for role ${
              selectedRoleData?.label || selectedRole
            }.`
          : `Dashboard, menu and permissions saved for user ${getUserName(
              selectedUserData
            )}.`
      );
    } catch (error) {
      console.error("Unable to save permission:", error);
      showMessage("danger", "Unable to save permission settings.");
    } finally {
      setSaving(false);
    }
  };

  const selectedUserRoles = useMemo(
    () => getUserRoleLabels(selectedUserData),
    [selectedUserData, roles]
  );

  const selectedTargetName =
    permissionTarget === "role"
      ? selectedRoleData?.label || selectedRole || "Role"
      : getUserName(selectedUserData || {});

  const reloadCurrentPermission = () => {
    if (permissionTarget === "role") {
      loadRolePermissions(selectedRole);
    } else {
      loadUserPermissions(selectedUserId);
    }
  };

  /* ============================================================
     URL OPTIONS
  ============================================================ */

  const routeOptions = useMemo(() => {
    const urls = new Set();

    getAllERPUrls().forEach((item) => {
      if (item.path) urls.add(item.path);
    });

    const currentDashboardUrl = normalizeMenuPath(dashboardUrl);
    if (currentDashboardUrl) urls.add(currentDashboardUrl);

    menus.forEach((menu) => {
      menu.subMenus.forEach((sub) => {
        const url = normalizeMenuPath(sub.pageUrl);
        if (url) urls.add(url);
      });
    });

    return Array.from(urls).sort();
  }, [menus, dashboardUrl]);

  /* ============================================================
     STATS
  ============================================================ */

  const statistics = useMemo(() => {
    let totalMenus = 0;
    let totalSubMenus = 0;

    /* Dashboard is always accessible when a dashboard URL is configured. */
    let accessiblePages = normalizeMenuPath(dashboardUrl) ? 1 : 0;

    menus.forEach((menu) => {
      if (String(menu.masterMenuName || "").trim()) totalMenus += 1;

      menu.subMenus.forEach((sub) => {
        if (String(sub.pageUrl || "").trim()) totalSubMenus += 1;
        if (sub.permissions?.view === true) accessiblePages += 1;
      });
    });

    return {
      totalMenus,
      totalSubMenus,
      accessiblePages,
    };
  }, [menus, dashboardUrl]);

  /* ============================================================
     UI
  ============================================================ */

  return (
    <div className="container-fluid">
      <datalist id="erp-route-options">
        {routeOptions.map((url) => (
          <option key={url} value={url} />
        ))}
      </datalist>

      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">Admin Tools</li>
          <li className="breadcrumb-item">Security</li>
          <li className="breadcrumb-item active">
            Menu, Role & User Permission Manager
          </li>
        </ol>
      </div>

      <div className="content-wrapper">
        {message.text && (
          <div className="alert alert-dismissible fade show alert-" role="alert">
            <div className={`alert alert-${message.type} mb-0`}>
              {message.text}
            </div>
          </div>
        )}

        {/* ====================================================
            STEP 1 TARGET
        ==================================================== */}

        <div className="row gutters">
          <div className="col-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>Step 1 - Select Permission Target</u>
                </div>
              </div>

              <div className="card-body">
                <div className="row">
                  <div className="col-lg-3 col-md-4">
                    <div className="form-group">
                      <label>Permission Type</label>

                      <select
                        className="form-control"
                        value={permissionTarget}
                        onChange={(event) => {
                          const target = event.target.value;

                          setPermissionTarget(target);
                          setMessage({ type: "", text: "" });
                        }}
                      >
                        <option value="role">Role Wise</option>
                        <option value="user">Username Wise</option>
                      </select>

                      <small className="text-muted">
                        Role Wise applies to everyone in the role. Username Wise
                        creates a separate permission profile for one user.
                      </small>
                    </div>
                  </div>

                  {permissionTarget === "role" ? (
                    <>
                      <div className="col-lg-4 col-md-4">
                        <div className="form-group">
                          <label>Select Role</label>

                          <select
                            className="form-control"
                            value={selectedRole}
                            disabled={loadingRoles}
                            onChange={(event) =>
                              setSelectedRole(event.target.value)
                            }
                          >
                            {loadingRoles && (
                              <option value="">Loading roles...</option>
                            )}

                            {!loadingRoles && roles.length === 0 && (
                              <option value="">No active roles found</option>
                            )}

                            {roles.map((role) => (
                              <option key={role.id} value={role.value}>
                                {role.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="col-lg-2 col-md-2">
                        <div className="form-group">
                          <label>Role Key</label>

                          <input
                            className="form-control"
                            value={selectedRole || ""}
                            readOnly
                          />
                        </div>
                      </div>

                      <div className="col-lg-3 col-md-2">
                        <div className="form-group">
                          <label>Role Name</label>

                          <input
                            className="form-control"
                            value={selectedRoleData?.label || ""}
                            readOnly
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="col-lg-3 col-md-4">
                        <div className="form-group">
                          <label>Search User</label>

                          <input
                            type="text"
                            className="form-control"
                            placeholder="Name, email, role..."
                            value={userSearch}
                            onChange={(event) =>
                              setUserSearch(event.target.value)
                            }
                          />
                        </div>
                      </div>

                      <div className="col-lg-6 col-md-4">
                        <div className="form-group">
                          <label>Select Username</label>

                          <select
                            className="form-control"
                            value={selectedUserId}
                            disabled={loadingUsers}
                            onChange={(event) =>
                              setSelectedUserId(event.target.value)
                            }
                          >
                            {loadingUsers && (
                              <option value="">Loading users...</option>
                            )}

                            {!loadingUsers && users.length === 0 && (
                              <option value="">No users found</option>
                            )}

                            {filteredUsers.map((user) => (
                              <option key={user.id} value={user.id}>
                                {getUserName(user)}
                                {user.email ? ` — ${user.email}` : ""}
                              </option>
                            ))}
                          </select>

                          <small className="text-muted">
                            User permission is stored separately from role
                            permission.
                          </small>
                        </div>
                      </div>

                      <div className="col-12">
                        <div className="alert alert-info mb-0">
                          <div className="row">
                            <div className="col-md-3">
                              <small className="d-block">User</small>
                              <strong>
                                {selectedUserData
                                  ? getUserName(selectedUserData)
                                  : "—"}
                              </strong>
                            </div>

                            <div className="col-md-4">
                              <small className="d-block">Email</small>
                              <strong>
                                {selectedUserData?.email || "—"}
                              </strong>
                            </div>

                            <div className="col-md-5">
                              <small className="d-block">Assigned Roles</small>
                              <strong>
                                {selectedUserRoles.length > 0
                                  ? selectedUserRoles
                                      .map((role) => role.label)
                                      .join(", ")
                                  : "No role found"}
                              </strong>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ====================================================
            STEP 2 DASHBOARD
        ==================================================== */}

        <div className="row gutters">
          <div className="col-12">
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  <u>Step 2 - Default Dashboard / Landing Page</u>
                </div>
              </div>

              <div className="card-body">
                <div className="row align-items-end">
                  <div className="col-lg-3 col-md-4">
                    <div className="form-group mb-md-0">
                      <label>Dashboard Menu Name</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Dashboard"
                        value={dashboardMenuName}
                        onChange={(event) =>
                          setDashboardMenuName(event.target.value)
                        }
                      />
                      <small className="text-muted">
                        This is shown first in the role menu.
                      </small>
                    </div>
                  </div>

                  <div className="col-lg-5 col-md-5">
                    <div className="form-group mb-md-0">
                      <label>Default Dashboard / Welcome Page URL</label>
                      <input
                        type="text"
                        list="erp-route-options"
                        className="form-control"
                        placeholder="Example: /faculty"
                        value={dashboardUrl}
                        onChange={(event) =>
                          setDashboardUrl(event.target.value)
                        }
                        onBlur={() =>
                          setDashboardUrl(normalizeMenuPath(dashboardUrl))
                        }
                      />
                      <small className="text-muted">
                        {permissionTarget === "role"
                          ? "After login or role switch, this role lands here before the other Master Menus."
                          : "When user-wise permission is applied, this user lands here before the other Master Menus."}{" "}
                        View permission is added automatically.
                      </small>
                    </div>
                  </div>

                  <div className="col-lg-4 col-md-3">
                    <div className="alert alert-info mb-0 py-2">
                      <div>
                        <strong>{dashboardMenuName || "Dashboard"}</strong>
                      </div>
                      <div className="mt-1">
                        Landing page: <strong>{normalizeMenuPath(dashboardUrl) || "Not set"}</strong>
                      </div>
                      <small className="d-block mt-1">
                        Dashboard access: Enabled automatically
                      </small>

                      <small className="d-block mt-1">
                        Permission target: <strong>{selectedTargetName}</strong>
                      </small>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {permissionTarget === "user" && (
          <div className="row gutters">
            <div className="col-12">
              <div className="alert alert-warning">
                <strong>Username-wise permission:</strong>{" "}
                This page stores individual access in{" "}
                <code>user_page_permissions/{selectedUserId || "userDocumentId"}</code>.
                Your App.jsx/AdminNavbar should check this user document first
                and then fall back to the role permission when no user-specific
                permission exists.
              </div>
            </div>
          </div>
        )}

        {/* ====================================================
            STATS
        ==================================================== */}

        <div className="row gutters">
          <div className="col-md-4">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">Master Menus</small>
                <h3 className="mb-0 mt-2">{statistics.totalMenus}</h3>
              </div>
            </div>
          </div>

          <div className="col-md-4">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">Sub Menus</small>
                <h3 className="mb-0 mt-2">{statistics.totalSubMenus}</h3>
              </div>
            </div>
          </div>

          <div className="col-md-4">
            <div className="card">
              <div className="card-body">
                <small className="text-muted">Accessible Pages</small>
                <h3 className="mb-0 mt-2 text-success">
                  {statistics.accessiblePages}
                </h3>
              </div>
            </div>
          </div>
        </div>

        {/* ====================================================
            STEP 3 MENUS
        ==================================================== */}

        <div className="row gutters">
          <div className="col-12">
            <div className="card">
              <div className="card-header">
                <div className="row align-items-center w-100">
                  <div className="col-md-7">
                    <div className="card-title">
                      <u>
                        Step 3 - Master Menu → Sub Menu → Permission
                        {permissionTarget === "user" ? " (Username Wise)" : ""}
                      </u>
                    </div>
                    <small className="text-muted">
                      Create one Master Menu and add as many Sub Menus as
                      required under it. Activate and Deactivate are independent
                      permissions and are included in the All checkbox.
                    </small>
                  </div>

                  <div className="col-md-5 text-md-right mt-2 mt-md-0">
                    <button
                      type="button"
                      className="btn btn-success mr-2"
                      onClick={addMasterMenu}
                    >
                      + Add Master Menu
                    </button>

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving || loadingPermissions}
                      onClick={savePermissions}
                    >
                      {saving ? "Saving..." : "Save All"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="card-body">
                {loadingPermissions ? (
                  <div className="text-center p-5">
                    <div
                      className="spinner-border text-primary"
                      role="status"
                    />
                    <div className="text-muted mt-2">
                      Loading role menu permissions...
                    </div>
                  </div>
                ) : (
                  menus.map((menu, menuIndex) => (
                    <div
                      className="card border mb-4"
                      key={menu.menuId}
                    >
                      <div className="card-header bg-light">
                        <div className="row align-items-end">
                          <div className="col-lg-7 col-md-7">
                            <div className="form-group mb-0">
                              <label>
                                Master Menu Name #{menuIndex + 1}
                              </label>
                              <input
                                type="text"
                                className="form-control"
                                placeholder="Example: Faculty"
                                value={menu.masterMenuName}
                                onChange={(event) =>
                                  changeMasterMenuName(
                                    menu.menuId,
                                    event.target.value
                                  )
                                }
                              />
                            </div>
                          </div>

                          <div className="col-lg-5 col-md-5 text-md-right mt-2 mt-md-0">
                            <button
                              type="button"
                              className="btn btn-success btn-sm mr-2"
                              onClick={() => addSubMenu(menu.menuId)}
                            >
                              + Add Sub Menu
                            </button>

                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                removeMasterMenu(menu.menuId)
                              }
                            >
                              Remove Master Menu
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="card-body p-0">
                        <div className="table-responsive">
                          <table className="table table-bordered table-hover mb-0">
                            <thead>
                              <tr>
                                <th style={{ minWidth: "45px" }}>#</th>
                                <th style={{ minWidth: "190px" }}>
                                  Sub Menu Name
                                </th>
                                <th style={{ minWidth: "260px" }}>
                                  Page URL
                                </th>

                                {ACTIONS.map((action) => (
                                  <th
                                    key={action.key}
                                    className="text-center"
                                    style={{ minWidth: "75px" }}
                                  >
                                    {action.label}
                                  </th>
                                ))}

                                <th
                                  className="text-center"
                                  style={{ minWidth: "65px" }}
                                >
                                  All
                                </th>

                                <th
                                  className="text-center"
                                  style={{ minWidth: "90px" }}
                                >
                                  Remove
                                </th>
                              </tr>
                            </thead>

                            <tbody>
                              {menu.subMenus.map((sub, subIndex) => (
                                <tr key={sub.subMenuId}>
                                  <td>{subIndex + 1}</td>

                                  <td>
                                    <input
                                      type="text"
                                      className="form-control"
                                      placeholder="Example: My Subject"
                                      value={sub.subMenuName}
                                      onChange={(event) =>
                                        changeSubMenuField(
                                          menu.menuId,
                                          sub.subMenuId,
                                          "subMenuName",
                                          event.target.value
                                        )
                                      }
                                    />
                                  </td>

                                  <td>
                                    <input
                                      type="text"
                                      list="erp-route-options"
                                      className="form-control"
                                      placeholder="Example: /facultySubject"
                                      value={sub.pageUrl}
                                      onChange={(event) =>
                                        changeSubMenuField(
                                          menu.menuId,
                                          sub.subMenuId,
                                          "pageUrl",
                                          event.target.value
                                        )
                                      }
                                      onBlur={() =>
                                        normalizeSubMenuUrl(
                                          menu.menuId,
                                          sub.subMenuId
                                        )
                                      }
                                    />

                                    <small className="text-muted d-block mt-1">
                                      Saved URL: {normalizeMenuPath(sub.pageUrl) || "—"}
                                    </small>

                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-primary mt-2"
                                      onClick={() =>
                                        setViewOnly(
                                          menu.menuId,
                                          sub.subMenuId
                                        )
                                      }
                                    >
                                      View Only
                                    </button>
                                  </td>

                                  {ACTIONS.map((action) => (
                                    <td
                                      key={action.key}
                                      className="text-center align-middle"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={
                                          sub.permissions?.[action.key] ===
                                          true
                                        }
                                        onChange={(event) =>
                                          changePermission(
                                            menu.menuId,
                                            sub.subMenuId,
                                            action.key,
                                            event.target.checked
                                          )
                                        }
                                      />
                                    </td>
                                  ))}

                                  <td className="text-center align-middle">
                                    <input
                                      type="checkbox"
                                      checked={isAllSelected(sub)}
                                      onChange={() =>
                                        toggleAll(
                                          menu.menuId,
                                          sub.subMenuId
                                        )
                                      }
                                    />
                                  </td>

                                  <td className="text-center align-middle">
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      onClick={() =>
                                        removeSubMenu(
                                          menu.menuId,
                                          sub.subMenuId
                                        )
                                      }
                                    >
                                      Remove
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="card-footer text-right">
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => addSubMenu(menu.menuId)}
                        >
                          + Add Another Sub Menu under {menu.masterMenuName || "this Menu"}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="card-footer text-right">
                <button
                  type="button"
                  className="btn btn-secondary mr-2"
                  disabled={loadingPermissions}
                  onClick={reloadCurrentPermission}
                >
                  Reload
                </button>

                <button
                  type="button"
                  className="btn btn-success mr-2"
                  onClick={addMasterMenu}
                >
                  + Add Master Menu
                </button>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving || loadingPermissions}
                  onClick={savePermissions}
                >
                  {saving
                    ? "Saving..."
                    : permissionTarget === "role"
                    ? "Save Role Dashboard + Menus + Permissions"
                    : "Save User Dashboard + Menus + Permissions"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminPermissionManager;

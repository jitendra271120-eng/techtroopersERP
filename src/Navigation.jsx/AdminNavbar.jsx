import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  createPortal,
} from "react-dom";

import {
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
} from "../firebase/firebase";

import {
  adminMenuConfig,
} from "../Utils/adminMenuConfig";

import LogoutButton from "../Login/LogoutButton";


const AdminNavbar = () => {

  const navigate =
    useNavigate();

  const location =
    useLocation();
/* ============================================================
   MOBILE MENU AUTO CLOSE
============================================================ */

const closeMobileMenu = () => {
  const navbar = document.getElementById(
    "erpAdminNavbar"
  );

  const toggler = document.querySelector(
    '.navbar-toggler[data-target="#erpAdminNavbar"]'
  );

  if (navbar) {
    navbar.classList.remove("show");
  }

  if (toggler) {
    toggler.classList.add("collapsed");

    toggler.setAttribute(
      "aria-expanded",
      "false"
    );
  }

  /* CLOSE OPEN SUBMENUS ALSO */

  document
    .querySelectorAll(
      ".custom-navbar .dropdown.show"
    )
    .forEach((dropdown) => {
      dropdown.classList.remove("show");
    });

  document
    .querySelectorAll(
      ".custom-navbar .dropdown-menu.show"
    )
    .forEach((dropdownMenu) => {
      dropdownMenu.classList.remove("show");
    });
};


/* ============================================================
   AUTO CLOSE AFTER ROUTE CHANGE
============================================================ */

useEffect(() => {
  closeMobileMenu();
}, [location.pathname]);

  /* ============================================================
     USER
  ============================================================ */

  const [
    firebaseUser,
    setFirebaseUser,
  ] = useState(null);

  const [
    erpUser,
    setErpUser,
  ] = useState(null);

  const [
    loadingUser,
    setLoadingUser,
  ] = useState(true);


  /* ============================================================
     ROLE
  ============================================================ */

  const [
    roleMaster,
    setRoleMaster,
  ] = useState([]);

  const [
    availableRoles,
    setAvailableRoles,
  ] = useState([]);

  const [
    activeRole,
    setActiveRole,
  ] = useState("");


  /* ============================================================
     DYNAMIC MENU / PERMISSION

     Non-superAdmin roles are loaded from:

     role_page_permissions/{role}

     Expected structure:

     {
       dashboardUrl: "/facultySubject",
       menus: [
         {
           masterMenuName: "Faculty",
           subMenus: [
             {
               subMenuName: "My Subject",
               pageUrl: "/facultySubject",
               permissions: {
                 view: true,
                 add: false,
                 edit: true,
                 delete: false,
                 print: true,
                 import: false,
                 export: false,
                 approve: false,
                 reject: false,
                 download: false
               }
             }
           ]
         }
       ]
     }

     Old `pages: []` permission data is also supported so that
     existing saved permissions do not stop working.
  ============================================================ */

  const [
    rolePermissionConfig,
    setRolePermissionConfig,
  ] = useState(null);

  /*
   * Username-wise permission created from AdminPermissionManager.
   *
   * Firestore:
   * user_page_permissions/{users-document-id}
   *
   * It EXTENDS the current role menu. If the same URL exists in both
   * places, the user-specific permission overrides the role permission.
   */
  const [
    userPermissionConfig,
    setUserPermissionConfig,
  ] = useState(null);

  const [
    loadingMenu,
    setLoadingMenu,
  ] = useState(true);


  /* ============================================================
     NOTIFICATIONS
  ============================================================ */

  const [
    headerNotifications,
    setHeaderNotifications,
  ] = useState([]);

  const [
    notificationsLoading,
    setNotificationsLoading,
  ] = useState(false);

  const [
    notificationError,
    setNotificationError,
  ] = useState("");

  const [
    selectedNotification,
    setSelectedNotification,
  ] = useState(null);

  const [
    userDirectory,
    setUserDirectory,
  ] = useState({});


  /* ============================================================
     NORMALIZE
  ============================================================ */

  const normalizeRole = (
    value
  ) =>

    String(
      value || ""
    )
      .trim()
      .toLowerCase()
      .replace(
        /[\s_-]/g,
        ""
      );


  /* ============================================================
     DYNAMIC MENU HELPERS
  ============================================================ */

  const isSuperAdminRole = (
    value
  ) =>
    normalizeRole(
      value
    ) ===
    "superadmin";


  const normalizePath = (
    value
  ) => {

    if (!value) {
      return "";
    }

    let path =
      String(value)
        .trim();

    if (!path) {
      return "";
    }

    try {

      if (
        path.startsWith(
          "http://"
        ) ||
        path.startsWith(
          "https://"
        )
      ) {

        path =
          new URL(
            path
          ).pathname;
      }

    } catch (error) {

      console.error(
        "Invalid menu URL:",
        error
      );
    }

    if (
      path.includes("?")
    ) {
      path =
        path.split("?")[0];
    }

    if (
      path.includes("#")
    ) {
      path =
        path.split("#")[0];
    }

    if (
      !path.startsWith("/")
    ) {
      path =
        "/" + path;
    }

    path =
      path.replace(
        /\/+/g,
        "/"
      );

    if (
      path.length > 1
    ) {
      path =
        path.replace(
          /\/+$/,
          ""
        );
    }

    return path;
  };


  const humanizePath = (
    value
  ) => {

    const path =
      normalizePath(
        value
      );

    if (
      !path ||
      path === "/"
    ) {
      return "Page";
    }

    let label =
      path
        .split("/")
        .filter(Boolean)
        .pop() ||
      "Page";

    label =
      label.replace(
        /([a-z])([A-Z])/g,
        "$1 $2"
      );

    label =
      label.replace(
        /[-_]/g,
        " "
      );

    return label.replace(
      /\b\w/g,
      (character) =>
        character.toUpperCase()
    );
  };


  const getDashboardUrl = (
    permissionData
  ) => {

    return normalizePath(
      permissionData
        ?.dashboardUrl ||
      permissionData
        ?.defaultDashboardUrl ||
      permissionData
        ?.defaultDashboard ||
      permissionData
        ?.landingUrl ||
      ""
    );
  };


  const buildDynamicMenu = (
    permissionData
  ) => {

    if (!permissionData) {
      return [];
    }

    const result = [];

    /*
     * DEFAULT DASHBOARD
     *
     * Dashboard is always shown as the first menu item when a
     * dashboard URL has been configured for the selected role.
     */
    const dashboardUrl =
      getDashboardUrl(
        permissionData
      );

    if (dashboardUrl) {

      result.push({
        label:
          permissionData
            ?.dashboardName ||
          "Dashboard",

        path:
          dashboardUrl,

        hasSubmenu:
          false,

        isDashboard:
          true,
      });
    }


    /*
     * NEW STRUCTURE
     *
     * menus -> masterMenuName -> subMenus[]
     */
    const masterMenus =
      Array.isArray(
        permissionData?.menus
      )
        ? permissionData.menus
        : [];

    masterMenus
      .slice()
      .sort(
        (a, b) =>
          Number(
            a?.menuOrder ||
            a?.order ||
            999
          ) -
          Number(
            b?.menuOrder ||
            b?.order ||
            999
          )
      )
      .forEach(
        (
          masterMenu,
          masterIndex
        ) => {

          const children =
            (
              Array.isArray(
                masterMenu
                  ?.subMenus
              )
                ? masterMenu
                    .subMenus
                : []
            )
              .filter(
                (subMenu) =>
                  subMenu
                    ?.permissions
                    ?.view ===
                  true
              )
              .slice()
              .sort(
                (a, b) =>
                  Number(
                    a?.menuOrder ||
                    a?.order ||
                    999
                  ) -
                  Number(
                    b?.menuOrder ||
                    b?.order ||
                    999
                  )
              )
              .map(
                (
                  subMenu,
                  subIndex
                ) => {

                  const path =
                    normalizePath(
                      subMenu
                        ?.pageUrl ||
                      subMenu
                        ?.path ||
                      subMenu
                        ?.url
                    );

                  if (!path) {
                    return null;
                  }

                  return {
                    label:
                      subMenu
                        ?.subMenuName ||
                      subMenu
                        ?.menuName ||
                      subMenu
                        ?.pageName ||
                      subMenu
                        ?.label ||
                      humanizePath(
                        path
                      ),

                    path,

                    hasSubmenu:
                      false,

                    permissions:
                      subMenu
                        ?.permissions ||
                      {},

                    menuOrder:
                      subMenu
                        ?.menuOrder ||
                      subMenu
                        ?.order ||
                      subIndex +
                        1,
                  };
                }
              )
              .filter(Boolean);

          if (
            children.length ===
            0
          ) {
            return;
          }

          result.push({
            label:
              masterMenu
                ?.masterMenuName ||
              masterMenu
                ?.menuName ||
              masterMenu
                ?.label ||
              `Menu ${
                masterIndex +
                1
              }`,

            hasSubmenu:
              true,

            children,

            menuOrder:
              masterMenu
                ?.menuOrder ||
              masterMenu
                ?.order ||
              masterIndex +
                1,
          });
        }
      );


    /*
     * BACKWARD COMPATIBILITY
     *
     * Previous AdminPermissionManager stored:
     *
     * pages: [
     *   {
     *     groupName,
     *     menuName,
     *     pageUrl,
     *     permissions
     *   }
     * ]
     *
     * Keep supporting those records so nothing already saved is lost.
     */
    if (
      masterMenus.length ===
        0 &&
      Array.isArray(
        permissionData?.pages
      )
    ) {

      const groupMap =
        new Map();

      permissionData.pages
        .filter(
          (page) =>
            page?.permissions
              ?.view === true
        )
        .slice()
        .sort(
          (a, b) =>
            Number(
              a?.menuOrder ||
              999
            ) -
            Number(
              b?.menuOrder ||
              999
            )
        )
        .forEach(
          (
            page,
            pageIndex
          ) => {

            const path =
              normalizePath(
                page?.pageUrl ||
                page?.path ||
                page?.url
              );

            if (!path) {
              return;
            }

            const label =
              page?.menuName ||
              page?.pageName ||
              page?.pageLabel ||
              page?.label ||
              humanizePath(
                path
              );

            const groupName =
              String(
                page?.groupName ||
                page?.menuGroup ||
                ""
              ).trim();

            if (!groupName) {

              result.push({
                label,
                path,
                hasSubmenu:
                  false,
                permissions:
                  page
                    ?.permissions ||
                  {},
                menuOrder:
                  page
                    ?.menuOrder ||
                  pageIndex +
                    1,
              });

              return;
            }

            const groupKey =
              groupName
                .toLowerCase();

            let group =
              groupMap.get(
                groupKey
              );

            if (!group) {

              group = {
                label:
                  groupName,

                hasSubmenu:
                  true,

                children:
                  [],
              };

              groupMap.set(
                groupKey,
                group
              );

              result.push(
                group
              );
            }

            group.children.push({
              label,
              path,
              hasSubmenu:
                false,
              permissions:
                page
                  ?.permissions ||
                {},
            });
          }
        );
    }

    return result;
  };


  /* ============================================================
     USER + ROLE MENU MERGE

     Role permission is the base menu.

     Username-wise permission can:
     - add extra menus/pages;
     - override an existing page permission;
     - hide a role page by saving that URL with view=false.

     Example:
       Student role -> Dashboard + Student
       Arvind user  -> Hostel / Hostel Dashboard

     Result:
       Dashboard + Student + Hostel
  ============================================================ */

  const getConfiguredPagePaths = (
    permissionData
  ) => {

    const paths =
      new Set();


    if (
      !permissionData
    ) {

      return paths;

    }


    (
      Array.isArray(
        permissionData?.menus
      )
        ? permissionData.menus
        : []
    ).forEach(
      (menu) => {

        (
          Array.isArray(
            menu?.subMenus
          )
            ? menu.subMenus
            : []
        ).forEach(
          (subMenu) => {

            const path =
              normalizePath(
                subMenu?.pageUrl ||
                subMenu?.path ||
                subMenu?.url ||
                ""
              );


            if (path) {

              paths.add(
                path.toLowerCase()
              );

            }

          }
        );

      }
    );


    (
      Array.isArray(
        permissionData?.pages
      )
        ? permissionData.pages
        : []
    ).forEach(
      (page) => {

        if (
          page?.isDashboard ===
          true
        ) {

          return;

        }


        const path =
          normalizePath(
            page?.pageUrl ||
            page?.path ||
            page?.url ||
            ""
          );


        if (path) {

          paths.add(
            path.toLowerCase()
          );

        }

      }
    );


    return paths;
  };


  const removePathsFromMenu = (
    menu,
    pathsToRemove
  ) => {

    return (
      Array.isArray(menu)
        ? menu
        : []
    )
      .map(
        (item) => {

          /*
           * Dashboard is rebuilt separately below.
           */

          if (
            item?.isDashboard ||
            item?.systemDashboard
          ) {

            return null;

          }


          if (
            item?.hasSubmenu &&
            Array.isArray(
              item.children
            )
          ) {

            const children =
              item.children.filter(
                (child) => {

                  const path =
                    normalizePath(
                      child?.path ||
                      ""
                    );


                  return !(
                    path &&
                    pathsToRemove.has(
                      path.toLowerCase()
                    )
                  );

                }
              );


            if (
              children.length ===
              0
            ) {

              return null;

            }


            return {
              ...item,
              children,
            };

          }


          if (
            item?.path
          ) {

            const path =
              normalizePath(
                item.path
              );


            if (
              path &&
              pathsToRemove.has(
                path.toLowerCase()
              )
            ) {

              return null;

            }

          }


          return item;

        }
      )
      .filter(Boolean);
  };


  const stripDashboardItems = (
    menu
  ) =>

    (
      Array.isArray(menu)
        ? menu
        : []
    ).filter(
      (item) =>
        !item?.isDashboard &&
        !item?.systemDashboard
    );


  const mergeVisibleMenus = (
    baseMenu,
    extraMenu
  ) => {

    const result =
      (
        Array.isArray(baseMenu)
          ? baseMenu
          : []
      ).map(
        (item) => ({
          ...item,

          children:
            Array.isArray(
              item.children
            )
              ? item.children.map(
                  (child) => ({
                    ...child,
                  })
                )
              : item.children,
        })
      );


    (
      Array.isArray(extraMenu)
        ? extraMenu
        : []
    ).forEach(
      (extraItem) => {

        /*
         * GROUP / MASTER MENU
         */

        if (
          extraItem?.hasSubmenu &&
          Array.isArray(
            extraItem.children
          )
        ) {

          const existingGroup =
            result.find(
              (item) =>
                item?.hasSubmenu &&
                String(
                  item?.label ||
                  ""
                )
                  .trim()
                  .toLowerCase() ===
                String(
                  extraItem?.label ||
                  ""
                )
                  .trim()
                  .toLowerCase()
            );


          if (
            existingGroup
          ) {

            extraItem.children.forEach(
              (extraChild) => {

                const extraPath =
                  normalizePath(
                    extraChild?.path ||
                    ""
                  );


                const childIndex =
                  existingGroup.children.findIndex(
                    (child) =>
                      normalizePath(
                        child?.path ||
                        ""
                      ).toLowerCase() ===
                      extraPath.toLowerCase()
                  );


                if (
                  childIndex >= 0
                ) {

                  existingGroup.children[
                    childIndex
                  ] = {
                    ...extraChild,
                  };

                } else {

                  existingGroup.children.push({
                    ...extraChild,
                  });

                }

              }
            );


            return;

          }


          result.push({
            ...extraItem,

            children:
              extraItem.children.map(
                (child) => ({
                  ...child,
                })
              ),
          });


          return;

        }


        /*
         * STANDALONE PAGE
         */

        const extraPath =
          normalizePath(
            extraItem?.path ||
            ""
          );


        if (
          !extraPath
        ) {

          return;

        }


        const existingIndex =
          result.findIndex(
            (item) =>
              !item?.hasSubmenu &&
              normalizePath(
                item?.path ||
                ""
              ).toLowerCase() ===
              extraPath.toLowerCase()
          );


        if (
          existingIndex >= 0
        ) {

          result[
            existingIndex
          ] = {
            ...extraItem,
          };

        } else {

          result.push({
            ...extraItem,
          });

        }

      }
    );


    return result;
  };


  const buildEffectiveMenu = (
    roleData,
    userData
  ) => {

    const roleMenu =
      buildDynamicMenu(
        roleData
      );


    const userMenu =
      buildDynamicMenu(
        userData
      );


    /*
     * A URL explicitly present in user permission overrides
     * the same URL from the role, even if user View=false.
     */

    const userConfiguredPaths =
      getConfiguredPagePaths(
        userData
      );


    const baseWithoutOverrides =
      removePathsFromMenu(
        roleMenu,
        userConfiguredPaths
      );


    const merged =
      mergeVisibleMenus(
        stripDashboardItems(
          baseWithoutOverrides
        ),
        stripDashboardItems(
          userMenu
        )
      );


    /*
     * User dashboard takes priority only when explicitly saved.
     * Otherwise keep the current role dashboard.
     */

    const dashboardUrl =
      getDashboardUrl(
        userData
      ) ||
      getDashboardUrl(
        roleData
      );


    if (
      dashboardUrl
    ) {

      merged.unshift({
        label:
          userData?.dashboardName ||
          userData?.dashboard
            ?.menuName ||
          roleData?.dashboardName ||
          roleData?.dashboard
            ?.menuName ||
          "Dashboard",

        path:
          dashboardUrl,

        hasSubmenu:
          false,

        isDashboard:
          true,
      });

    }


    return merged;
  };


  const flattenMenuPaths = (
    menu
  ) => {

    const paths = [];

    (
      Array.isArray(menu)
        ? menu
        : []
    ).forEach(
      (item) => {

        if (
          item?.path
        ) {
          paths.push(
            normalizePath(
              item.path
            )
          );
        }

        (
          item?.children ||
          []
        ).forEach(
          (child) => {

            if (
              child?.path
            ) {
              paths.push(
                normalizePath(
                  child.path
                )
              );
            }
          }
        );
      }
    );

    return [
      ...new Set(
        paths.filter(Boolean)
      ),
    ];
  };


  const getFirstMenuPath = (
    menu
  ) => {

    for (
      const item
      of (
        Array.isArray(menu)
          ? menu
          : []
      )
    ) {

      if (
        item?.path
      ) {
        return normalizePath(
          item.path
        );
      }

      const child =
        item?.children
          ?.find(
            (value) =>
              value?.path
          );

      if (child?.path) {

        return normalizePath(
          child.path
        );
      }
    }

    return "/";
  };


  /* ============================================================
     AUTH
  ============================================================ */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        async (user) => {

          if (!user) {

            setFirebaseUser(
              null
            );

            setErpUser(
              null
            );

            setRoleMaster(
              []
            );

            setAvailableRoles(
              []
            );

            setActiveRole(
              ""
            );

            setHeaderNotifications(
              []
            );

            setLoadingUser(
              false
            );

            return;
          }


          setFirebaseUser(
            user
          );


          try {

            setLoadingUser(
              true
            );

            const masters =
              await fetchRoleMaster();

            await loadERPUser(
              user,
              masters
            );

          } catch (error) {

            console.error(
              "Navbar initialization:",
              error
            );

          } finally {

            setLoadingUser(
              false
            );

          }

        }
      );


    return () =>
      unsubscribe();

  }, []);


  /* ============================================================
     ROLE MASTER
  ============================================================ */

  const fetchRoleMaster =
    async () => {

      try {

        const snapshot =
          await getDocs(
            collection(
              db,
              "role_master"
            )
          );

        const list =
          snapshot.docs.map(
            (item) => ({
              id: item.id,
              ...item.data(),
            })
          );

        setRoleMaster(
          list
        );

        return list;

      } catch (error) {

        console.error(
          "Role master:",
          error
        );

        return [];
      }

    };


  /* ============================================================
     ROLE HELPERS
  ============================================================ */

  const formatRoleName = (
    role
  ) => {

    if (!role) {
      return "-";
    }

    return String(role)
      .replace(
        /_/g,
        " "
      )
      .replace(
        /([a-z])([A-Z])/g,
        "$1 $2"
      )
      .replace(
        /\b\w/g,
        (character) =>
          character.toUpperCase()
      );
  };


  const resolveMenuRoleKey = (
    value
  ) => {

    if (!value) {
      return "";
    }

    /*
     * IMPORTANT:
     *
     * Roles are no longer required to exist as keys inside
     * adminMenuConfig.
     *
     * adminMenuConfig remains the static master menu for
     * superAdmin, while faculty/student/hod/hr/etc. are now
     * loaded dynamically from role_page_permissions.
     */

    const rawValue =
      typeof value ===
        "object"
        ? (
            value.value ||
            value.role ||
            value.roleId ||
            value.id ||
            value.label ||
            value.name ||
            value.roleName ||
            ""
          )
        : String(value);

    if (!rawValue) {
      return "";
    }

    if (
      normalizeRole(
        rawValue
      ) ===
      "superadmin"
    ) {
      return "superAdmin";
    }

    return String(
      rawValue
    ).trim();
  };


  const findRoleMaster = (
    rawRole,
    masters
  ) => {

    if (!rawRole) {
      return null;
    }

    const candidates =
      typeof rawRole ===
        "object"
        ? [
            rawRole.id,
            rawRole.roleId,
            rawRole.value,
            rawRole.role,
            rawRole.label,
            rawRole.name,
            rawRole.roleName,
          ]
        : [rawRole];

    const normalizedCandidates =
      candidates
        .filter(Boolean)
        .map(
          normalizeRole
        );

    return (
      masters.find(
        (role) => {

          return [
            role.id,
            role.value,
            role.label,
            role.name,
            role.roleName,
          ]
            .filter(Boolean)
            .map(
              normalizeRole
            )
            .some(
              (value) =>
                normalizedCandidates.includes(
                  value
                )
            );
        }
      ) || null
    );
  };


  const extractUserRoles = (
    user,
    masters
  ) => {

    const rawRoles = [];

    if (
      Array.isArray(
        user?.roles
      )
    ) {
      rawRoles.push(
        ...user.roles
      );
    }

    [
      user?.role,
      user?.roleName,
      user?.roleId,
      user?.primaryRole,
    ]
      .filter(Boolean)
      .forEach(
        (role) =>
          rawRoles.push(
            role
          )
      );


    const result = [];


    rawRoles.forEach(
      (rawRole) => {

        const master =
          findRoleMaster(
            rawRole,
            masters
          );

        const rawValue =
          typeof rawRole ===
            "object"
            ? (
                rawRole.value ||
                rawRole.role ||
                rawRole.roleId ||
                rawRole.id ||
                rawRole.label ||
                rawRole.name ||
                ""
              )
            : String(rawRole);

        const rawLabel =
          typeof rawRole ===
            "object"
            ? (
                rawRole.label ||
                rawRole.name ||
                rawRole.roleName ||
                rawValue
              )
            : String(rawRole);


        const possibilities = [
          master?.value,
          master?.label,
          master?.name,
          master?.roleName,
          rawValue,
          rawLabel,
        ].filter(Boolean);


        let key = "";

        for (
          const possibility
          of possibilities
        ) {

          key =
            resolveMenuRoleKey(
              possibility
            );

          if (key) {
            break;
          }
        }


        if (!key) {
          return;
        }

        if (
          result.some(
            (item) =>
              item.key === key
          )
        ) {
          return;
        }

        result.push({
          key,

          label:
            master?.label ||
            master?.name ||
            master?.roleName ||
            rawLabel ||
            formatRoleName(
              key
            ),

          id:
            master?.id ||
            "",

          value:
            master?.value ||
            key,
        });

      }
    );


    if (
      result.length === 0
    ) {

      const savedRole =
        localStorage.getItem(
          "role"
        );

      const key =
        resolveMenuRoleKey(
          savedRole
        );

      if (key) {

        result.push({
          key,
          label:
            formatRoleName(
              key
            ),
          value: key,
        });
      }
    }

    return result;
  };


  /* ============================================================
     LOAD ERP USER
  ============================================================ */

  const loadERPUser =
    async (
      authUser,
      masters
    ) => {

      let userData =
        null;


      try {

        const snapshot =
          await getDoc(
            doc(
              db,
              "users",
              authUser.uid
            )
          );

        if (
          snapshot.exists()
        ) {

          userData = {
            id: snapshot.id,
            ...snapshot.data(),
          };
        }

      } catch (error) {

        console.error(
          "UID lookup:",
          error
        );
      }


      if (
        !userData &&
        authUser.email
      ) {

        try {

          const snapshot =
            await getDocs(
              query(
                collection(
                  db,
                  "users"
                ),
                where(
                  "email",
                  "==",
                  authUser.email
                )
              )
            );

          if (
            !snapshot.empty
          ) {

            userData = {
              id:
                snapshot.docs[0].id,

              ...snapshot.docs[0]
                .data(),
            };
          }

        } catch (error) {

          console.error(
            "Email lookup:",
            error
          );
        }
      }


      if (!userData) {

        userData = {
          id:
            authUser.uid,

          uid:
            authUser.uid,

          name:
            authUser.displayName ||
            "",

          email:
            authUser.email ||
            "",

          photoURL:
            authUser.photoURL ||
            "",

          roles: [],
        };
      }


      setErpUser(
        userData
      );


      const userRoles =
        extractUserRoles(
          userData,
          masters
        );

      setAvailableRoles(
        userRoles
      );


      const storedRole =
        localStorage.getItem(
          "activeRole"
        ) ||
        localStorage.getItem(
          "role"
        ) ||
        "";


      const validStoredRole =
        userRoles.find(
          (role) =>
            role.key ===
            storedRole
        );


      const initialRole =
        validStoredRole?.key ||
        userRoles[0]?.key ||
        "";


      if (initialRole) {

        setActiveRole(
          initialRole
        );

        localStorage.setItem(
          "role",
          initialRole
        );

        localStorage.setItem(
          "activeRole",
          initialRole
        );

        // Permission system: keep the currently selected ERP role
        // available to every page, including pages already mounted.
        localStorage.setItem(
          "erpActiveRole",
          initialRole
        );

        window.dispatchEvent(
          new CustomEvent(
            "erpActiveRoleChanged",
            {
              detail:
                initialRole,
            }
          )
        );
      }

    };


  /* ============================================================
     USER DETAILS
  ============================================================ */

  const userName =
    useMemo(() => {

      return (
        erpUser?.name ||
        erpUser?.facultyName ||
        erpUser?.fullName ||
        erpUser?.displayName ||
        erpUser?.userName ||
        firebaseUser
          ?.displayName ||
        firebaseUser
          ?.email
          ?.split("@")[0] ||
        "User"
      );

    }, [
      erpUser,
      firebaseUser,
    ]);


  const userEmail =
    erpUser?.email ||
    firebaseUser?.email ||
    "";


  const userMobile =
    erpUser?.mobile ||
    erpUser?.mobileNumber ||
    erpUser?.phone ||
    erpUser?.phoneNumber ||
    firebaseUser
      ?.phoneNumber ||
    "";


  const userPhoto =
    erpUser?.photoURL ||
    erpUser?.photo ||
    erpUser?.profilePhoto ||
    erpUser?.profileImage ||
    firebaseUser
      ?.photoURL ||
    "";


  const employeeCode =
    erpUser?.facultyCode ||
    erpUser?.employeeCode ||
    erpUser?.employeeId ||
    "";


  const userDepartment =
    erpUser?.departmentName ||
    "";


  const getInitials = (
    name
  ) => {

    const parts =
      String(name || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (
      parts.length === 0
    ) {
      return "U";
    }

    if (
      parts.length === 1
    ) {
      return parts[0]
        .substring(0, 2)
        .toUpperCase();
    }

    return (
      parts[0][0] +
      parts[
        parts.length - 1
      ][0]
    ).toUpperCase();
  };


  const initials =
    getInitials(
      userName
    );


  const activeRoleLabel =
    useMemo(() => {

      const role =
        availableRoles.find(
          (item) =>
            item.key ===
            activeRole
        );

      return (
        role?.label ||
        formatRoleName(
          activeRole
        )
      );

    }, [
      activeRole,
      availableRoles,
    ]);


  const isAuditRole =
    useMemo(() => {

      const role =
        normalizeRole(
          activeRole
        );

      return (
        role ===
          "superadmin" ||
        role ===
          "admin"
      );

    }, [
      activeRole,
    ]);


  /* ============================================================
     DYNAMIC MENU PERMISSION LISTENER

     superAdmin:
       Uses existing adminMenuConfig.superAdmin.

     Other roles:
       Base permission:
         role_page_permissions/{activeRole}

       Username-wise extension / override:
         user_page_permissions/{erpUser.id}
  ============================================================ */

  useEffect(() => {

    if (
      !activeRole
    ) {

      setRolePermissionConfig(
        null
      );

      setUserPermissionConfig(
        null
      );

      setLoadingMenu(
        false
      );

      return;
    }


    /*
     * SUPER ADMIN
     *
     * Full existing menu. User/role page permission is not required.
     */

    if (
      isSuperAdminRole(
        activeRole
      )
    ) {

      setRolePermissionConfig(
        null
      );

      setUserPermissionConfig(
        null
      );

      setLoadingMenu(
        false
      );

      return;
    }


    setLoadingMenu(
      true
    );

    setRolePermissionConfig(
      null
    );

    setUserPermissionConfig(
      null
    );


    let roleLoaded =
      false;

    let userLoaded =
      !erpUser?.id;


    const finishLoading =
      () => {

        if (
          roleLoaded &&
          userLoaded
        ) {

          setLoadingMenu(
            false
          );

        }

      };


    /* ==========================================================
       ROLE PERMISSION
    ========================================================== */

    const rolePermissionRef =
      doc(
        db,
        "role_page_permissions",
        activeRole
      );


    const unsubscribeRole =
      onSnapshot(

        rolePermissionRef,

        (snapshot) => {

          if (
            snapshot.exists()
          ) {

            setRolePermissionConfig({
              id:
                snapshot.id,

              ...snapshot.data(),
            });

          } else {

            setRolePermissionConfig(
              null
            );

          }


          roleLoaded =
            true;

          finishLoading();

        },

        (error) => {

          console.error(
            `Role menu permission loading failed for ${activeRole}:`,
            error
          );


          setRolePermissionConfig(
            null
          );


          roleLoaded =
            true;

          finishLoading();

        }

      );


    /* ==========================================================
       USERNAME-WISE PERMISSION
    ========================================================== */

    let unsubscribeUser =
      () => {};


    if (
      erpUser?.id
    ) {

      const userPermissionRef =
        doc(
          db,
          "user_page_permissions",
          erpUser.id
        );


      unsubscribeUser =
        onSnapshot(

          userPermissionRef,

          (snapshot) => {

            if (
              snapshot.exists()
            ) {

              setUserPermissionConfig({
                id:
                  snapshot.id,

                ...snapshot.data(),
              });

            } else {

              setUserPermissionConfig(
                null
              );

            }


            userLoaded =
              true;

            finishLoading();

          },

          (error) => {

            console.error(
              `User menu permission loading failed for ${erpUser.id}:`,
              error
            );


            setUserPermissionConfig(
              null
            );


            userLoaded =
              true;

            finishLoading();

          }

        );

    }


    finishLoading();


    return () => {

      unsubscribeRole();

      unsubscribeUser();

    };

  }, [
    activeRole,
    erpUser?.id,
  ]);


  /* ============================================================
     MENU

     NOTE:
     Nothing from the notification/profile/header code is changed.

     Only menu source changes:
       superAdmin -> adminMenuConfig.superAdmin
       others     -> role permission + username-wise permission
  ============================================================ */

  const currentMenu =
    useMemo(
      () => {

        if (
          isSuperAdminRole(
            activeRole
          )
        ) {

          return (
            adminMenuConfig
              ?.superAdmin ||
            []
          );
        }


        return buildEffectiveMenu(
          rolePermissionConfig,
          userPermissionConfig
        );

      },
      [
        activeRole,
        rolePermissionConfig,
        userPermissionConfig,
      ]
    );


  const effectiveDashboardUrl =
    useMemo(
      () => {

        if (
          isSuperAdminRole(
            activeRole
          )
        ) {

          return getFirstMenuPath(
            adminMenuConfig
              ?.superAdmin ||
            []
          );
        }


        return (
          getDashboardUrl(
            userPermissionConfig
          ) ||
          getDashboardUrl(
            rolePermissionConfig
          ) ||
          getFirstMenuPath(
            currentMenu
          )
        );

      },
      [
        activeRole,
        rolePermissionConfig,
        userPermissionConfig,
        currentMenu,
      ]
    );


  const getFirstPathForRole = (
    role
  ) => {

    if (
      isSuperAdminRole(
        role
      )
    ) {

      return getFirstMenuPath(
        adminMenuConfig
          ?.superAdmin ||
        []
      );
    }


    if (
      normalizeRole(
        role
      ) ===
      normalizeRole(
        activeRole
      )
    ) {

      if (
        effectiveDashboardUrl
      ) {

        return effectiveDashboardUrl;
      }

      return getFirstMenuPath(
        currentMenu
      );
    }

    return "/";
  };


  const getAllRolePaths = (
    role
  ) => {

    if (
      isSuperAdminRole(
        role
      )
    ) {

      return flattenMenuPaths(
        adminMenuConfig
          ?.superAdmin ||
        []
      );
    }


    if (
      normalizeRole(
        role
      ) ===
      normalizeRole(
        activeRole
      )
    ) {

      return flattenMenuPaths(
        currentMenu
      );
    }

    return [];
  };


  const handleRoleSwitch = (
    newRole
  ) => {

    if (
      !newRole ||
      newRole ===
        activeRole
    ) {
      return;
    }

    if (
      !availableRoles.some(
        (role) =>
          role.key ===
          newRole
      )
    ) {
      return;
    }

    setActiveRole(
      newRole
    );

    setSelectedNotification(
      null
    );

    localStorage.setItem(
      "role",
      newRole
    );

    localStorage.setItem(
      "activeRole",
      newRole
    );

    // Permission system: this is the role selected from the top navbar.
    // Permission-controlled pages read this value instead of the user's
    // original/default role.
    localStorage.setItem(
      "erpActiveRole",
      newRole
    );


    // Existing ERP role event - kept for current project behaviour.
    window.dispatchEvent(
      new CustomEvent(
        "erpRoleChanged",
        {
          detail: {
            role:
              newRole,
          },
        }
      )
    );


    // Permission-specific event. Pages listening for permissions update
    // immediately when the top role selector changes.
    window.dispatchEvent(
      new CustomEvent(
        "erpActiveRoleChanged",
        {
          detail:
            newRole,
        }
      )
    );


    /*
     * Do not navigate using the OLD role menu here.
     *
     * `activeRole` changes first, then the Firestore listener above
     * loads the new role's Dashboard + Master Menu + Sub Menus.
     * The navigation effect below handles the redirect only after
     * the new role menu has finished loading.
     */

  };


  /* ============================================================
     ROLE LANDING / DASHBOARD REDIRECT

     1. On login:
        If the current page is not allowed for the selected role,
        user lands on dashboardUrl.

     2. On role switch:
        Wait for the newly selected role permission document, then
        keep the current page if it is allowed; otherwise open that
        role's configured dashboard.

     3. superAdmin:
        Existing behaviour stays untouched.
  ============================================================ */

  useEffect(() => {

    if (
      !activeRole ||
      loadingMenu ||
      isSuperAdminRole(
        activeRole
      )
    ) {
      return;
    }


    const routes =
      getAllRolePaths(
        activeRole
      );


    const currentPath =
      normalizePath(
        location.pathname
      );


    const currentRouteAllowed =
      routes.some(
        (path) =>
          currentPath ===
            path ||
          (
            path !== "/" &&
            currentPath.startsWith(
              `${path}/`
            )
          )
      );


    if (
      currentRouteAllowed
    ) {
      return;
    }


    const landingPath =
      effectiveDashboardUrl ||
      getFirstMenuPath(
        currentMenu
      );


    if (
      landingPath &&
      landingPath !== "/" &&
      landingPath !==
        currentPath
    ) {

      navigate(
        landingPath,
        {
          replace: true,
        }
      );
    }

  }, [
    activeRole,
    loadingMenu,
    rolePermissionConfig,
    userPermissionConfig,
    effectiveDashboardUrl,
    currentMenu,
    location.pathname,
    navigate,
  ]);


  const isChildMenuActive = (
    children
  ) =>

    Array.isArray(children) &&
    children.some(
      (child) =>
        child.path &&
        (
          location.pathname ===
            child.path ||
          location.pathname.startsWith(
            `${child.path}/`
          )
        )
    );


  /* ============================================================
     NOTIFICATION DATE
  ============================================================ */

  const getTodayString = () => {

    const now =
      new Date();

    return `${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(
      2,
      "0"
    )}-${String(
      now.getDate()
    ).padStart(
      2,
      "0"
    )}`;
  };


  const notificationIsCurrent = (
    notification
  ) => {

    /*
     * Admin / Super Admin are allowed to audit
     * scheduled published notices too.
     */
    if (
      isAuditRole
    ) {
      return true;
    }

    const today =
      getTodayString();

    if (
      notification.validFrom &&
      notification.validFrom >
        today
    ) {
      return false;
    }

    if (
      notification.validTill &&
      notification.validTill <
        today
    ) {
      return false;
    }

    return true;
  };


  /* ============================================================
     COLLEGE FILTER
  ============================================================ */

  const notificationMatchesCollege = (
    notification
  ) => {

    const userCollegeId =
      erpUser?.collegeId ||
      erpUser?.college ||
      "";

    /*
     * User has a college:
     * even Admin only audits his/her college.
     */
    if (userCollegeId) {

      return (
        String(
          notification.collegeId ||
          ""
        ) ===
        String(userCollegeId)
      );
    }

    /*
     * Global Super Admin/Admin
     */
    if (
      isAuditRole
    ) {
      return true;
    }

    return false;
  };


  /* ============================================================
     ROLE FILTER
  ============================================================ */

  const notificationMatchesRole = (
    notification
  ) => {

    /*
     * Super Admin/Admin audit view:
     * they may see all published notices in scope.
     */
    if (
      isAuditRole
    ) {
      return true;
    }

    if (
      notification.showToAll ||
      notification.targetType ===
        "all"
    ) {
      return true;
    }

    const targets = [
      ...(
        notification
          .targetRoleValues ||
        []
      ),
      ...(
        notification
          .targetRoleLabels ||
        []
      ),
      ...(
        notification
          .targetRoleDocIds ||
        []
      ),
    ]
      .filter(Boolean)
      .map(
        normalizeRole
      );


    const current =
      availableRoles.find(
        (role) =>
          role.key ===
          activeRole
      );


    const candidates = [
      activeRole,
      current?.key,
      current?.label,
      current?.id,
      current?.value,
    ]
      .filter(Boolean)
      .map(
        normalizeRole
      );


    return candidates.some(
      (candidate) =>
        targets.includes(
          candidate
        )
    );
  };


  /* ============================================================
     NOTIFICATION LISTENER
  ============================================================ */

  useEffect(() => {

    if (
      !erpUser ||
      !activeRole
    ) {

      setHeaderNotifications(
        []
      );

      return;
    }


    setNotificationsLoading(
      true
    );


    const unsubscribe =
      onSnapshot(

        query(
          collection(
            db,
            "notifications"
          ),
          where(
            "status",
            "==",
            "published"
          )
        ),

        (snapshot) => {

          let list =
            snapshot.docs.map(
              (item) => ({
                id: item.id,
                ...item.data(),
              })
            );


          list = list.filter(
            notificationMatchesCollege
          );

          list = list.filter(
            notificationMatchesRole
          );

          list = list.filter(
            notificationIsCurrent
          );


          list.sort(
            (a, b) => {

              if (
                a.pinned &&
                !b.pinned
              ) {
                return -1;
              }

              if (
                !a.pinned &&
                b.pinned
              ) {
                return 1;
              }

              return (
                (
                  b.createdAt
                    ?.seconds ||
                  0
                ) -
                (
                  a.createdAt
                    ?.seconds ||
                  0
                )
              );
            }
          );


          setHeaderNotifications(
            list
          );

          setNotificationError(
            ""
          );

          setNotificationsLoading(
            false
          );

        },

        (error) => {

          console.error(
            "Notification listener:",
            error
          );

          setNotificationError(
            error.message
          );

          setNotificationsLoading(
            false
          );

        }
      );


    return () =>
      unsubscribe();

  }, [
    erpUser,
    activeRole,
    roleMaster,
    availableRoles,
    isAuditRole,
  ]);


  /* ============================================================
     USER DIRECTORY FOR AUDIT READ LIST
  ============================================================ */

  useEffect(() => {

    if (
      !isAuditRole
    ) {
      return;
    }

    const loadUsers =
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
            "User directory:",
            error
          );
        }

      };

    loadUsers();

  }, [
    isAuditRole,
  ]);


  /* ============================================================
     UNREAD
  ============================================================ */

  const unreadNotifications =
    useMemo(() => {

      const uid =
        firebaseUser?.uid ||
        "";

      return headerNotifications.filter(
        (notification) =>
          !(
            notification.readBy ||
            []
          ).includes(uid)
      );

    }, [
      headerNotifications,
      firebaseUser,
    ]);


  const unreadCount =
    unreadNotifications.length;


  /* ============================================================
     READERS
  ============================================================ */

  const getReaderRows = (
    notification
  ) => {

    const result = [];

    const added =
      new Set();


    (
      notification?.readers ||
      []
    ).forEach(
      (reader) => {

        const uid =
          reader.uid ||
          reader.userId ||
          "";

        if (uid) {
          added.add(uid);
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


    (
      notification?.readBy ||
      []
    ).forEach(
      (uid) => {

        if (
          added.has(uid)
        ) {
          return;
        }

        const user =
          userDirectory[uid];

        result.push({
          uid,

          name:
            user?.name ||
            user?.facultyName ||
            user?.fullName ||
            user?.email ||
            uid,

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
     MARK AS READ
  ============================================================ */

  const markNotificationRead =
    async (
      notification
    ) => {

      const uid =
        firebaseUser?.uid;

      if (!uid) {
        return;
      }


      const alreadyRead =
        (
          notification.readBy ||
          []
        ).includes(uid);


      if (alreadyRead) {
        return;
      }


      const readerEntry = {
        uid,

        name:
          userName,

        email:
          userEmail,

        role:
          activeRole,

        roleLabel:
          activeRoleLabel,

        readAt:
          Timestamp.now(),
      };


      try {

        await updateDoc(
          doc(
            db,
            "notifications",
            notification.id
          ),
          {
            readBy:
              arrayUnion(
                uid
              ),

            readers:
              arrayUnion(
                readerEntry
              ),

            readCount:
              increment(1),
          }
        );


        setSelectedNotification(
          (previous) => {

            if (
              !previous ||
              previous.id !==
                notification.id
            ) {
              return previous;
            }

            return {
              ...previous,

              readBy: [
                ...(
                  previous.readBy ||
                  []
                ),
                uid,
              ],

              readers: [
                ...(
                  previous.readers ||
                  []
                ),
                readerEntry,
              ],
            };
          }
        );

      } catch (error) {

        console.error(
          "Mark read:",
          error
        );

      }

    };


  const markAllNotificationsRead =
    async () => {

      await Promise.all(
        unreadNotifications.map(
          (notification) =>
            markNotificationRead(
              notification
            )
        )
      );
    };


  /* ============================================================
     VIEW NOTICE

     Opening = view.
     Reading remains explicit.
  ============================================================ */

  const openNotification =
    async (
      notification
    ) => {

      setSelectedNotification(
        notification
      );

      try {

        await updateDoc(
          doc(
            db,
            "notifications",
            notification.id
          ),
          {
            totalViews:
              increment(1),
          }
        );

      } catch (error) {

        console.error(
          "View tracking:",
          error
        );
      }


      /*
       * Close Bootstrap dropdown behind popup.
       */
      document
        .querySelectorAll(
          ".header-actions .dropdown.show, .header-actions .dropdown-menu.show"
        )
        .forEach(
          (element) =>
            element.classList.remove(
              "show"
            )
        );
    };


  /* ============================================================
     ACTION
  ============================================================ */

  const openNotificationAction = (
    notification
  ) => {

    if (
      !notification?.actionUrl
    ) {
      return;
    }

    setSelectedNotification(
      null
    );

    if (
      notification.actionUrl.startsWith(
        "/"
      )
    ) {

      navigate(
        notification.actionUrl
      );

      return;
    }

    window.open(
      notification.actionUrl,
      "_blank",
      "noopener,noreferrer"
    );
  };


  /* ============================================================
     DATE
  ============================================================ */

  const formatDateTime = (
    value
  ) => {

    if (!value) {
      return "-";
    }

    let date;

    if (
      typeof value?.toDate ===
      "function"
    ) {
      date =
        value.toDate();
    } else if (
      value?.seconds
    ) {
      date =
        new Date(
          value.seconds *
            1000
        );
    } else {
      date =
        new Date(value);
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
  };


  /* ============================================================
     ATTACHMENT
  ============================================================ */

  const getExtension = (
    attachment
  ) =>
    attachment?.name
      ?.split(".")
      .pop()
      ?.toLowerCase() ||
    "";


  /* ============================================================
     LOADING
  ============================================================ */

  if (
    loadingUser &&
    !erpUser
  ) {
    return null;
  }

  if (
    !activeRole
  ) {
    return null;
  }


  /*
   * For dynamic roles, wait until Firestore has finished checking
   * the menu configuration. This prevents the old role's menu from
   * flashing for a moment during role switching.
   */
  if (
    loadingMenu &&
    !isSuperAdminRole(
      activeRole
    )
  ) {
    return null;
  }


  const preventLink = (
    event
  ) =>
    event.preventDefault();


  /* ============================================================
     SELF-CONTAINED MENU ICONS
     No Font Awesome / Bootstrap Icons dependency.
     Icons are inline SVG, so they always render.
  ============================================================ */

  const getMenuIconType = (
    item
  ) => {

    const text =
      `${item?.label || ""} ${item?.path || ""}`
        .toLowerCase()
        .replace(/[_-]/g, " ");

    if (
      text.includes("dashboard") ||
      text.includes("home")
    ) {
      return "dashboard";
    }

    if (
      text.includes("admins hub") ||
      text.includes("admin hub") ||
      text.includes("administration")
    ) {
      return "admin";
    }

    if (
      text.includes("register")
    ) {
      return "register";
    }

    if (
      text.includes("student")
    ) {
      return "student";
    }

    if (
      text.includes("subject") ||
      text.includes("course") ||
      text.includes("academic")
    ) {
      return "subject";
    }

    if (
      text.includes("exam") ||
      text.includes("result") ||
      text.includes("question") ||
      text.includes("mark")
    ) {
      return "exam";
    }

    if (
      text.includes("faculty") ||
      text.includes("teacher")
    ) {
      return "faculty";
    }

    if (
      text.trim() === "hr" ||
      text.includes(" hr ") ||
      text.includes("human resource") ||
      text.includes("employee")
    ) {
      return "hr";
    }

    if (
      text.includes("co po") ||
      text.includes("copo") ||
      text.includes("outcome")
    ) {
      return "copo";
    }

    if (
      text.includes("hostel")
    ) {
      return "hostel";
    }

    if (
      text.includes("transport") ||
      text.includes("vehicle") ||
      text.includes("bus") ||
      text.includes("driver")
    ) {
      return "transport";
    }

    if (
      text.includes("attendance") ||
      text.includes("biometric")
    ) {
      return "attendance";
    }

    if (
      text.includes("fee") ||
      text.includes("payment") ||
      text.includes("finance") ||
      text.includes("account") ||
      text.includes("fine")
    ) {
      return "finance";
    }

    if (
      text.includes("timetable") ||
      text.includes("time table") ||
      text.includes("schedule") ||
      text.includes("calendar")
    ) {
      return "calendar";
    }

    if (
      text.includes("library") ||
      text.includes("book")
    ) {
      return "library";
    }

    if (
      text.includes("placement") ||
      text.includes("career") ||
      text.includes("job")
    ) {
      return "placement";
    }

    if (
      text.includes("report") ||
      text.includes("analytics") ||
      text.includes("summary")
    ) {
      return "report";
    }

    if (
      text.includes("notice") ||
      text.includes("notification") ||
      text.includes("announcement")
    ) {
      return "notification";
    }

    if (
      text.includes("permission") ||
      text.includes("setting") ||
      text.includes("config") ||
      text.includes("master")
    ) {
      return "settings";
    }

    return "apps";
  };


  const MenuIcon = ({
    item
  }) => {

    const type =
      getMenuIconType(
        item
      );

    const props = {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
    };


    switch (
      type
    ) {

      case "dashboard":
        return (
          <svg {...props}>
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </svg>
        );

      case "admin":
        return (
          <svg {...props}>
            <circle cx="9" cy="7" r="3" />
            <path d="M3.5 20c.4-4 2.2-6 5.5-6s5.1 2 5.5 6" />
            <circle cx="18" cy="8" r="2" />
            <path d="M16 13h4M18 11v4" />
          </svg>
        );

      case "register":
        return (
          <svg {...props}>
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M8 7h5M8 11h4M8 15h3" />
            <path d="M16 12v6M13 15h6" />
          </svg>
        );

      case "student":
        return (
          <svg {...props}>
            <path d="m3 8 9-5 9 5-9 5z" />
            <path d="M7 11.5V16c2.9 2.2 7.1 2.2 10 0v-4.5" />
            <path d="M21 8v6" />
          </svg>
        );

      case "subject":
        return (
          <svg {...props}>
            <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
            <path d="M8 4v16M11 8h5M11 12h5M11 16h4" />
          </svg>
        );

      case "exam":
        return (
          <svg {...props}>
            <path d="M7 3h8l4 4v14H7z" />
            <path d="M15 3v5h5" />
            <path d="M10 12h6M10 16h6M10 8h2" />
          </svg>
        );

      case "faculty":
        return (
          <svg {...props}>
            <circle cx="8" cy="7" r="3" />
            <path d="M3 20c.4-4 2.1-6 5-6s4.6 2 5 6" />
            <path d="M15 5h6v10h-6zM16.5 8h3M16.5 11h3" />
          </svg>
        );

      case "hr":
        return (
          <svg {...props}>
            <circle cx="8" cy="8" r="3" />
            <circle cx="17" cy="9" r="2.3" />
            <path d="M3 20c.4-4 2.2-6 5-6s4.6 2 5 6" />
            <path d="M14.5 15c3.2-.5 5.4 1.2 6 5" />
          </svg>
        );

      case "copo":
        return (
          <svg {...props}>
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="3" />
            <path d="M12 4v5M20 12h-5M12 20v-5M4 12h5" />
          </svg>
        );

      case "hostel":
        return (
          <svg {...props}>
            <path d="M3 21V8l9-5 9 5v13" />
            <path d="M7 21v-7h10v7" />
            <path d="M8 10h2M14 10h2" />
          </svg>
        );

      case "transport":
        return (
          <svg {...props}>
            <rect x="4" y="4" width="16" height="14" rx="3" />
            <path d="M7 4v5h10V4M4 12h16" />
            <circle cx="8" cy="19" r="1.5" />
            <circle cx="16" cy="19" r="1.5" />
          </svg>
        );

      case "attendance":
        return (
          <svg {...props}>
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M8 2v3M16 2v3M4 8h16" />
            <path d="m8 14 2 2 5-5" />
          </svg>
        );

      case "finance":
        return (
          <svg {...props}>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 9h18" />
            <circle cx="8" cy="14" r="2" />
            <path d="M14 14h4" />
          </svg>
        );

      case "calendar":
        return (
          <svg {...props}>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M7 3v4M17 3v4M3 10h18" />
            <path d="M7 14h3M14 14h3M7 18h3" />
          </svg>
        );

      case "library":
        return (
          <svg {...props}>
            <path d="M4 5h6a3 3 0 0 1 3 3v12H7a3 3 0 0 0-3 1z" />
            <path d="M20 5h-6a3 3 0 0 0-3 3v12h6a3 3 0 0 1 3 1z" />
          </svg>
        );

      case "placement":
        return (
          <svg {...props}>
            <rect x="4" y="7" width="16" height="12" rx="2" />
            <path d="M9 7V5h6v2M4 12h16" />
            <path d="M10 12v2h4v-2" />
          </svg>
        );

      case "report":
        return (
          <svg {...props}>
            <path d="M5 20V10M12 20V4M19 20v-7" />
            <path d="M3 20h18" />
          </svg>
        );

      case "notification":
        return (
          <svg {...props}>
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
            <path d="M10 21h4" />
          </svg>
        );

      case "settings":
        return (
          <svg {...props}>
            <circle cx="12" cy="12" r="3" />
            <path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1A7 7 0 0 0 14.8 6L14.5 3h-5L9.2 6a7 7 0 0 0-1.7 1.1l-2.4-1-2 3.4L5.1 11A7 7 0 0 0 5 12c0 .3 0 .7.1 1l-2 1.5 2 3.4 2.4-1A7 7 0 0 0 9.2 18l.3 3h5l.3-3a7 7 0 0 0 1.7-1.1l2.4 1 2-3.4-2-1.5c.1-.3.1-.7.1-1z" />
          </svg>
        );

      default:
        return (
          <svg {...props}>
            <rect x="4" y="4" width="6" height="6" rx="1" />
            <rect x="14" y="4" width="6" height="6" rx="1" />
            <rect x="4" y="14" width="6" height="6" rx="1" />
            <rect x="14" y="14" width="6" height="6" rx="1" />
          </svg>
        );
    }
  };


  /* ============================================================
     UI
  ============================================================ */

  return (

    <>

      <style>

        {`

          /* ============================================================
             REDESIGNED ERP TOP HEADER
             - Uses the existing project/theme
             - No external CSS file or UI library required
          ============================================================ */

          .erp-top-header{
            min-height:64px;
            background:
              linear-gradient(
                90deg,
                #0b2f57 0%,
                #0d3a68 56%,
                #0b315b 100%
              ) !important;
            border-bottom:1px solid rgba(255,255,255,.08);
            box-shadow:0 4px 18px rgba(3,24,47,.16);
            position:relative;
            z-index:1035;
          }

          .erp-top-header .container-fluid{
            padding-left:18px;
            padding-right:16px;
          }

          .erp-topbar-row{
            min-height:64px;
          }

          /* BRAND */

          .erp-top-header .erp-brand{
            display:inline-flex !important;
            align-items:center;
            gap:8px;
            min-height:64px;
            padding:0 !important;
            margin:0 !important;
            color:#fff !important;
            text-decoration:none !important;
            line-height:1 !important;
            white-space:nowrap;
          }

          .erp-top-header .erp-brand:hover{
            color:#fff !important;
            text-decoration:none !important;
          }

          .erp-top-header .erp-brand-title{
            font-size:18px !important;
            font-weight:700 !important;
            letter-spacing:-.2px;
            color:#fff !important;
          }

          .erp-top-header .erp-brand-badge{
            display:inline-flex !important;
            align-items:center;
            justify-content:center;
            height:22px;
            padding:0 8px;
            border-radius:5px;
            background:#ffffff !important;
            color:#0c3560 !important;
            font-size:10px !important;
            font-weight:800 !important;
            letter-spacing:.8px;
            text-transform:uppercase;
            box-shadow:0 2px 7px rgba(0,0,0,.10);
          }

          .erp-top-header .erp-brand-subtitle{
            display:inline-block;
            margin-left:2px;
            color:rgba(255,255,255,.58);
            font-size:9px !important;
            font-weight:500;
            letter-spacing:.25px;
          }

          /* RIGHT SIDE */

          .erp-header-actions{
            display:flex !important;
            align-items:center !important;
            justify-content:flex-end;
            gap:8px;
            min-height:64px;
            margin:0 !important;
            padding:0 !important;
          }

          .erp-header-actions > li{
            display:flex;
            align-items:center;
            min-height:40px;
            margin:0 !important;
          }

          .erp-header-actions,
          .erp-header-actions a,
          .erp-header-actions select,
          .erp-header-actions button,
          .erp-header-actions .user-name{
            font-size:11px !important;
          }

          /* ROLE SWITCH */

          .erp-role-area{
            position:relative;
          }

          .erp-role-switch{
            min-width:178px;
            height:38px !important;
            padding:0 34px 0 12px !important;
            border:1px solid rgba(255,255,255,.22) !important;
            border-radius:6px !important;
            background:#fff !important;
            color:#17324d !important;
            font-size:11px !important;
            font-weight:600;
            box-shadow:0 2px 8px rgba(0,0,0,.08);
            cursor:pointer;
          }

          .erp-role-switch:focus{
            border-color:#b8cce0 !important;
            box-shadow:0 0 0 2px rgba(255,255,255,.14) !important;
          }

          .erp-single-role{
            display:inline-flex;
            align-items:center;
            min-height:36px;
            padding:0 13px;
            border:1px solid rgba(255,255,255,.20);
            border-radius:6px;
            background:rgba(255,255,255,.10);
            color:#fff;
            font-size:10px;
            font-weight:600;
          }

          /* PHONE */

          .erp-contact-chip{
            display:inline-flex !important;
            align-items:center;
            gap:6px;
            min-height:36px;
            padding:0 10px !important;
            border:1px solid rgba(255,255,255,.14);
            border-radius:6px;
            color:rgba(255,255,255,.84) !important;
            text-decoration:none !important;
            background:rgba(255,255,255,.05);
          }

          .erp-contact-chip:hover{
            color:#fff !important;
            background:rgba(255,255,255,.10);
          }

          /* HEADER ICON BUTTON */

          .erp-header-icon-btn{
            width:38px;
            height:38px;
            display:inline-flex !important;
            align-items:center;
            justify-content:center;
            padding:0 !important;
            border:1px solid rgba(255,255,255,.15);
            border-radius:6px;
            color:#fff !important;
            background:rgba(255,255,255,.06);
            transition:.18s ease;
          }

          .erp-header-icon-btn:hover{
            color:#fff !important;
            background:rgba(255,255,255,.13);
            border-color:rgba(255,255,255,.24);
          }

          .erp-header-icon-btn .icon-bell{
            font-size:16px;
          }

          .erp-header-icon-btn .count-label{
            top:-5px !important;
            right:-5px !important;
            min-width:17px;
            height:17px;
            line-height:17px;
            padding:0 4px;
            border-radius:9px;
            background:#ff5b61 !important;
            color:#fff !important;
            font-size:8px !important;
            font-weight:700;
            box-shadow:0 0 0 2px #0c3560;
          }

          /* USER CHIP */

          .erp-user-chip{
            display:flex !important;
            align-items:center !important;
            gap:9px;
            min-height:42px;
            padding:4px 7px 4px 11px !important;
            border:1px solid rgba(255,255,255,.14);
            border-radius:8px;
            background:rgba(255,255,255,.06);
            color:#fff !important;
            text-decoration:none !important;
            transition:.18s ease;
          }

          .erp-user-chip:hover{
            background:rgba(255,255,255,.11);
            border-color:rgba(255,255,255,.22);
            color:#fff !important;
          }

          .erp-user-copy{
            display:flex;
            flex-direction:column;
            align-items:flex-end;
            justify-content:center;
            line-height:1.15;
            min-width:0;
          }

          .erp-user-chip .user-name{
            display:block;
            max-width:145px;
            overflow:hidden;
            text-overflow:ellipsis;
            white-space:nowrap;
            color:#fff !important;
            font-size:10.5px !important;
            font-weight:600;
          }

          .erp-user-chip .erp-user-role{
            display:block;
            margin-top:3px;
            max-width:145px;
            overflow:hidden;
            text-overflow:ellipsis;
            white-space:nowrap;
            color:rgba(255,255,255,.58) !important;
            font-size:8.5px !important;
            font-weight:500;
          }

          .erp-user-chip .avatar{
            width:36px !important;
            height:36px !important;
            min-width:36px;
            display:inline-flex !important;
            align-items:center;
            justify-content:center;
            border:2px solid rgba(255,255,255,.90);
            border-radius:50%;
            background:#fff !important;
            color:#0c3560 !important;
            font-size:10px !important;
            font-weight:800;
            position:relative;
          }

          .erp-user-chip .avatar .status{
            width:9px !important;
            height:9px !important;
            right:-1px !important;
            bottom:1px !important;
            border:2px solid #0c3560;
          }

          .erp-user-chevron{
            display:inline-block;
            margin:0 2px 2px 0;
            color:rgba(255,255,255,.58);
            font-size:13px;
          }

          /* LOGOUT */

          .erp-logout-slot{
            padding-left:2px;
          }

          .erp-logout-slot .btn,
          .erp-logout-slot button,
          .erp-logout-slot a{
            min-height:38px !important;
            padding:0 15px !important;
            display:inline-flex !important;
            align-items:center;
            justify-content:center;
            border-radius:6px !important;
            border:1px solid rgba(255,255,255,.16) !important;
            background:#f14f55 !important;
            color:#fff !important;
            box-shadow:none !important;
            font-size:10px !important;
            font-weight:700 !important;
            text-decoration:none !important;
          }

          .erp-logout-slot .btn:hover,
          .erp-logout-slot button:hover,
          .erp-logout-slot a:hover{
            background:#db4148 !important;
            color:#fff !important;
          }

          /* ============================================================
             ICON ABOVE + TITLE BELOW ADMIN MENU
             Compact ERP/POS style navigation
          ============================================================ */

          .custom-navbar{
            min-height:82px;
            padding:0 8px !important;
            background:#ffffff !important;
            border:1px solid #e8edf2;
            border-top:0;
            box-shadow:0 3px 12px rgba(25,48,72,.06);
          }

          .custom-navbar .navbar-collapse{
            width:100%;
          }

          .custom-navbar .navbar-nav{
            width:100%;
            display:flex;
            align-items:stretch;
            flex-wrap:wrap;
            margin:0 !important;
            padding:0 !important;
          }

          .custom-navbar .navbar-nav > .nav-item{
            min-width:82px;
            display:flex;
            align-items:stretch;
            justify-content:center;
            margin:0 !important;
            border-right:1px solid #edf1f4;
            position:relative;
          }

          .custom-navbar .navbar-nav > .nav-item:last-child{
            border-right:0;
          }

          .custom-navbar .navbar-nav > .nav-item > .nav-link{
            min-width:82px;
            min-height:80px;
            padding:9px 9px 8px !important;
            display:flex !important;
            flex-direction:column;
            align-items:center;
            justify-content:center;
            gap:5px;
            text-align:center;
            line-height:1.15 !important;
            color:#6d7782 !important;
            background:transparent !important;
            text-decoration:none !important;
            position:relative;
            white-space:normal;
            transition:background .18s ease,color .18s ease;
          }

          .custom-navbar .navbar-nav > .nav-item > .nav-link:hover{
            background:#f6f8fb !important;
            color:#0c3560 !important;
          }

          .erp-main-menu-icon{
            width:31px;
            height:31px;
            display:flex;
            align-items:center;
            justify-content:center;
            color:#34536d;
            line-height:1;
          }

          .erp-main-menu-icon svg{
            width:27px;
            height:27px;
            display:block;
            color:inherit;
            overflow:visible;
          }

          .erp-main-menu-title{
            display:block;
            max-width:92px;
            overflow:hidden;
            text-overflow:ellipsis;
            font-size:12px !important;
            color:#333;
            letter-spacing:.02px;
          }

          .custom-navbar
          .navbar-nav
          > .nav-item
          > .nav-link.active-page,
          .custom-navbar
          .navbar-nav
          > .nav-item.current-menu
          > .nav-link{
            background:#edf5fb !important;
            color:#0c3560 !important;
          }

          .custom-navbar
          .navbar-nav
          > .nav-item
          > .nav-link.active-page::before,
          .custom-navbar
          .navbar-nav
          > .nav-item.current-menu
          > .nav-link::before{
            content:"";
            position:absolute;
            left:12px;
            right:12px;
            bottom:0;
            height:3px;
            background:#0c3560;
            border-radius:3px 3px 0 0;
          }

          .custom-navbar
          .navbar-nav
          > .nav-item
          > .nav-link:hover
          .erp-main-menu-icon,
          .custom-navbar
          .navbar-nav
          > .nav-item
          > .nav-link.active-page
          .erp-main-menu-icon,
          .custom-navbar
          .navbar-nav
          > .nav-item.current-menu
          > .nav-link
          .erp-main-menu-icon{
            color:#0c3560;
          }

          .custom-navbar
          .navbar-nav
          > .nav-item.dropdown
          > .dropdown-toggle::after{
            position:absolute;
            right:7px;
            bottom:11px;
            margin:0 !important;
            border-top:3px solid;
            border-right:3px solid transparent;
            border-left:3px solid transparent;
            opacity:.55;
            display: none
          }

          /* Dropdown remains normal text list */

          .custom-navbar .dropdown-item{
            font-size:13px !important;
          }

          .custom-navbar
          .nav-item.dropdown.current-menu
          > .dropdown-menu{
            display:none;
          }

          .custom-navbar
          .nav-item.dropdown.show
          > .dropdown-menu,
          .custom-navbar
          .dropdown-menu.show{
            display:block !important;
          }

          .custom-navbar
          .dropdown-menu:not(.show){
            display:none;
          }

          .custom-navbar .dropdown-menu{
            padding:5px !important;
            margin:0 !important;
            min-width:220px;
            border:1px solid #e0e6ec;
            border-radius:5px;
            background:#fff;
            box-shadow:0 12px 28px rgba(24,45,66,.14);
          }

          .custom-navbar
          .dropdown-menu
          .dropdown-item{
            min-height:34px;
            padding:8px 11px !important;
            line-height:1.3 !important;
            border-radius:3px;
            color:#171717;
          }

          .custom-navbar
          .dropdown-menu
          .dropdown-item:hover{
            background:#f3f7fb;
            color:#0c3560;
          }

          .custom-navbar
          .dropdown-menu
          .dropdown-item.active-page{
            background:#eaf3fb !important;
            color:#0c3560 !important;
            font-weight:600;
          }

          @media (max-width:991.98px){
            .custom-navbar{
              min-height:auto;
              padding:6px !important;
            }

            .custom-navbar .navbar-nav{
              display:grid;
              grid-template-columns:repeat(4,minmax(0,1fr));
              gap:4px;
              padding-top:6px !important;
            }

            .custom-navbar .navbar-nav > .nav-item{
              width:100%;
              min-width:0;
              border:1px solid #edf1f4;
            }

            .custom-navbar .navbar-nav > .nav-item > .nav-link{
              width:100%;
              min-width:0;
              min-height:72px;
              padding:8px 4px !important;
            }

            .custom-navbar .dropdown-menu{
              position:absolute !important;
              width:220px;
            }
          }

          @media (max-width:575.98px){
            .custom-navbar .navbar-nav{
              grid-template-columns:repeat(3,minmax(0,1fr));
            }

            .erp-main-menu-icon{
              width:27px;
              height:27px;
            }

            .erp-main-menu-icon i{
              font-size:23px !important;
              line-height:27px !important;
            }

            .erp-main-menu-title{
              max-width:78px;
              font-size:9px !important;
            }
          }

          /* RESPONSIVE TOP HEADER */

          @media (max-width: 991.98px){
            .erp-top-header .erp-brand-subtitle{
              display:none;
            }

            .erp-user-chip .erp-user-role{
              display:none;
            }

            .erp-user-chip .user-name{
              max-width:105px;
            }
          }

          @media (max-width: 767.98px){
            .erp-top-header,
            .erp-topbar-row,
            .erp-header-actions{
              min-height:56px;
            }

            .erp-top-header .container-fluid{
              padding-left:12px;
              padding-right:10px;
            }

            .erp-top-header .erp-brand{
              min-height:56px;
            }

            .erp-top-header .erp-brand-title{
              font-size:15px !important;
            }

            .erp-top-header .erp-brand-badge{
              height:19px;
              padding:0 6px;
              font-size:8px !important;
            }

            .erp-header-actions{
              gap:5px;
            }

            .erp-user-chip{
              min-height:38px;
              padding:2px 4px !important;
              border-color:transparent;
              background:transparent;
            }

            .erp-user-copy,
            .erp-user-chevron{
              display:none;
            }

            .erp-user-chip .avatar{
              width:34px !important;
              height:34px !important;
              min-width:34px;
            }

            .erp-header-icon-btn{
              width:36px;
              height:36px;
            }
          }


          /* NOTIFICATION DROPDOWN */

          .erp-notification-menu{
            width:370px;
            max-width:92vw;
            font-size:11px !important;
          }

          .erp-notification-menu h5{
            font-size:14px !important;
          }

          .erp-notification-menu h6{
            font-size:12px !important;
          }

          .erp-notification-menu p,
          .erp-notification-menu small{
            font-size:10.5px !important;
          }

          .erp-notification-scroll{
            max-height:420px;
            overflow-y:auto;
          }

          /*
           * NO LEFT AVATAR / IMAGE / ICON
           */

          .erp-notice-row{
            width:100%;
            border:0;
            background:#fff;
            text-align:left;
            padding:11px 14px;
            display:block;
            border-bottom:1px solid #eee;
            cursor:pointer;
          }

          .erp-notice-row:hover{
            background:#f6f8fb;
          }

          .erp-notice-row.unread{
            background:#f1f6ff;
          }

          .erp-notice-row-title{
            display:flex;
            justify-content:space-between;
            align-items:center;
            gap:8px;
          }

          .erp-notice-row-title strong{
            font-size:11px;
          }

          .erp-notice-row-message{
            margin:4px 0;
            line-height:1.4;
            color:#666;
          }

          .erp-notice-actions{
            display:flex;
            gap:5px;
            margin-top:7px;
          }

          .erp-notice-actions .btn{
            font-size:9px !important;
            padding:3px 6px;
          }


          /* POPUP */

          .erp-read-popup-backdrop{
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

          .erp-read-popup{
            width:760px;
            max-width:96vw;
            max-height:calc(100vh - 70px);
            overflow-y:auto;
            background:#fff;
            box-shadow:0 15px 45px rgba(0,0,0,.3);
            font-size:11px;
          }

          .erp-read-popup-header{
            position:sticky;
            top:0;
            background:#fff;
            z-index:4;
            padding:14px 18px;
            border-bottom:1px solid #e5e5e5;
            display:flex;
            align-items:flex-start;
            justify-content:space-between;
          }

          .erp-read-popup-header h4{
            font-size:16px !important;
            margin:0 0 6px 0;
          }

          .erp-read-popup-body{
            padding:18px;
          }

          .erp-read-popup-footer{
            position:sticky;
            bottom:0;
            background:#fff;
            z-index:4;
            border-top:1px solid #e5e5e5;
            padding:11px 18px;
            text-align:right;
          }

          .erp-read-popup .btn{
            font-size:10px !important;
          }

          .erp-read-message{
            white-space:pre-wrap;
            font-size:12px;
            line-height:1.65;
            color:#333;
          }

          .erp-read-meta{
            background:#f7f8fa;
            border:1px solid #e8e8e8;
            padding:12px;
            margin-bottom:15px;
          }

          .erp-read-meta small{
            display:block;
            color:#888;
            text-transform:uppercase;
            font-size:9px !important;
          }

          .erp-read-meta strong{
            font-size:11px;
          }

          .erp-read-file{
            border:1px solid #e4e4e4;
            padding:12px;
            margin-top:15px;
            display:flex;
            justify-content:space-between;
            align-items:center;
            gap:15px;
          }

          .erp-readers-box{
            margin-top:15px;
            border:1px solid #e4e4e4;
          }

          .erp-readers-title{
            padding:9px 12px;
            background:#f7f8fa;
            font-weight:600;
          }

          .erp-readers-box table{
            margin:0;
            font-size:10px;
          }

        `}

      </style>


      {/* HEADER */}

      <header className="header erp-top-header">

        <div className="container-fluid">

          <div className="row gutters align-items-center erp-topbar-row">

            <div className="col-xl-4 col-lg-4 col-md-4 col-sm-4 col-4">

              <NavLink
                className="logo erp-brand"
                to={
                  getFirstPathForRole(
                    activeRole
                  )
                }
              >
               <img src="logo.png"/>
              </NavLink>

            </div>


            <div className="col-xl-8 col-lg-8 col-md-8 col-sm-8 col-8">

              <ul className="header-actions erp-header-actions">


                {/* ROLE */}

                <li className="d-none d-md-block erp-role-area">

                  {availableRoles.length >
                  1 ? (

                    <select
                      className="form-control form-control-sm erp-role-switch"
                      value={
                        activeRole
                      }
                      onChange={(event) =>
                        handleRoleSwitch(
                          event.target.value
                        )
                      }
                    >

                      {availableRoles.map(
                        (role) => (

                          <option
                            key={
                              role.key
                            }
                            value={
                              role.key
                            }
                          >
                            {
                              role.label
                            }
                          </option>

                        )
                      )}

                    </select>

                  ) : (

                    <span className="erp-single-role">
                      {
                        activeRoleLabel
                      }
                    </span>

                  )}

                </li>


                {/* PHONE */}

                {userMobile && (

                  <li className="d-none d-lg-block">

                    <a
                      href={`tel:${userMobile}`}
                      className="contact erp-contact-chip"
                    >
                      <i className="icon-phone" />{" "}
                      {userMobile}
                    </a>

                  </li>

                )}


                {/* BELL */}

                <li className="dropdown d-none d-sm-block">

                  <a
                    href="#!"
                    id="notifications"
                    data-toggle="dropdown"
                    aria-haspopup="true"
                    aria-expanded="false"
                    onClick={
                      preventLink
                    }
                    className="erp-header-icon-btn"
                    style={{
                      position:
                        "relative",
                    }}
                  >

                    <i className="icon-bell" />

                    {unreadCount > 0 && (

                      <span className="count-label">
                        {
                          unreadCount >
                          99
                            ? "99+"
                            : unreadCount
                        }
                      </span>

                    )}

                  </a>


                  <div
                    className="dropdown-menu lrg dropdown-menu-right erp-notification-menu"
                    aria-labelledby="notifications"
                  >

                    <div className="dropdown-menu-header">

                      <div className="d-flex justify-content-between align-items-center">

                        <div>

                          <h5 className="mb-1">
                            Notifications
                          </h5>

                          <p className="m-0 sub-title">
                            {unreadCount} unread
                          </p>

                        </div>


                        {unreadCount > 0 && (

                          <button
                            type="button"
                            className="btn btn-sm btn-light"
                            onClick={(event) => {

                              event.preventDefault();

                              event.stopPropagation();

                              markAllNotificationsRead();

                            }}
                          >
                            Mark All Read
                          </button>

                        )}

                      </div>

                    </div>


                    <div className="erp-notification-scroll">

                      {notificationsLoading ? (

                        <div className="p-4 text-center text-muted">
                          Loading notifications...
                        </div>

                      ) : notificationError ? (

                        <div className="p-4 text-center text-danger">
                          Unable to load notifications.
                        </div>

                      ) : headerNotifications.length ===
                        0 ? (

                        <div className="p-4 text-center text-muted">
                          No notifications
                        </div>

                      ) : (

                        headerNotifications.map(
                          (notification) => {

                            const isRead =
                              (
                                notification.readBy ||
                                []
                              ).includes(
                                firebaseUser?.uid
                              );

                            return (

                              <div
                                key={
                                  notification.id
                                }
                                className={
                                  `erp-notice-row ${
                                    !isRead
                                      ? "unread"
                                      : ""
                                  }`
                                }
                                role="button"
                                tabIndex="0"
                                onClick={() =>
                                  openNotification(
                                    notification
                                  )
                                }
                              >

                                <div className="erp-notice-row-title">

                                  <strong>
                                    {
                                      notification.title
                                    }
                                  </strong>


                                  {!isRead && (

                                    <span className="badge badge-primary">
                                      New
                                    </span>

                                  )}

                                </div>


                                <div className="erp-notice-row-message">

                                  {
                                    notification.message
                                      ?.length >
                                    90
                                      ? `${notification.message.substring(
                                          0,
                                          90
                                        )}...`
                                      : notification.message
                                  }

                                </div>


                                <div>

                                  <small className="text-muted">
                                    {
                                      notification.category ||
                                      "General"
                                    }
                                  </small>


                                  {notification.pinned && (

                                    <span className="badge badge-primary ml-2">
                                      Pinned
                                    </span>

                                  )}


                                  {notification.priority ===
                                    "High" && (

                                    <span className="badge badge-warning ml-2">
                                      High
                                    </span>

                                  )}


                                  {notification.priority ===
                                    "Critical" && (

                                    <span className="badge badge-danger ml-2">
                                      Critical
                                    </span>

                                  )}


                                  {isAuditRole &&
                                    notification.validFrom &&
                                    notification.validFrom >
                                      getTodayString() && (

                                    <span className="badge badge-info ml-2">
                                      Scheduled
                                    </span>

                                  )}

                                </div>


                                <div className="erp-notice-actions">

                                  {!isRead && (

                                    <button
                                      type="button"
                                      className="btn btn-success"
                                      onClick={(event) => {

                                        event.stopPropagation();

                                        markNotificationRead(
                                          notification
                                        );

                                      }}
                                    >
                                      Mark as Read
                                    </button>

                                  )}



                                </div>

                              </div>
                            );

                          }
                        )

                      )}

                    </div>


                    <div className="text-center p-2 border-top">

                      <small className="text-muted">

                        Current Role:{" "}

                        <strong>
                          {
                            activeRoleLabel
                          }
                        </strong>

                      </small>

                    </div>

                  </div>

                </li>


                {/* USER */}

                <li className="dropdown">

                  <a
                    href="#!"
                    id="userSettings"
                    className="user-settings erp-user-chip"
                    data-toggle="dropdown"
                    aria-haspopup="true"
                    aria-expanded="false"
                    onClick={
                      preventLink
                    }
                  >

                    <span className="erp-user-copy">
                      <span className="user-name">
                        {userName}
                      </span>
                      <small className="erp-user-role">
                        {activeRoleLabel}
                      </small>
                    </span>

                    <span className="avatar erp-avatar">

                      {userPhoto ? (

                        <img
                          src={
                            userPhoto
                          }
                          alt={
                            userName
                          }
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit:
                              "cover",
                            borderRadius:
                              "50%",
                          }}
                        />

                      ) : (
                        initials
                      )}

                      <span className="status online" />

                    </span>

                    <span className="erp-user-chevron">⌄</span>

                  </a>


                  <div
                    className="dropdown-menu dropdown-menu-right"
                    aria-labelledby="userSettings"
                    style={{
                      minWidth:
                        "280px",
                    }}
                  >

                    <div className="header-profile-actions">

                      <div className="header-user-profile">

                        <h5>
                          {userName}
                        </h5>

                        <p className="mb-1">
                          {
                            activeRoleLabel
                          }
                        </p>

                        <small className="text-muted">
                          {
                            userEmail
                          }
                        </small>

                      </div>


                      {employeeCode && (

                        <div className="px-3 py-2 border-bottom">

                          <small className="text-muted">
                            Employee Code
                          </small>

                          <div>
                            {
                              employeeCode
                            }
                          </div>

                        </div>

                      )}


                      {userDepartment && (

                        <div className="px-3 py-2 border-bottom">

                          <small className="text-muted">
                            Department
                          </small>

                          <div>
                            {
                              userDepartment
                            }
                          </div>

                        </div>

                      )}


                      {availableRoles.length >
                        1 && (

                        <div className="px-3 py-3 border-bottom">

                          <label>
                            Switch Role
                          </label>

                          <select
                            className="form-control form-control-sm"
                            value={
                              activeRole
                            }
                            onChange={(event) =>
                              handleRoleSwitch(
                                event.target.value
                              )
                            }
                          >

                            {availableRoles.map(
                              (role) => (

                                <option
                                  key={
                                    role.key
                                  }
                                  value={
                                    role.key
                                  }
                                >
                                  {
                                    role.label
                                  }
                                </option>

                              )
                            )}

                          </select>

                        </div>

                      )}


                      <div className="px-3 py-3">

                        <LogoutButton />

                      </div>

                    </div>

                  </div>

                </li>


                <li className="d-none d-md-block erp-logout-slot">
                  <LogoutButton />
                </li>

              </ul>

            </div>

          </div>

        </div>

      </header>


      {/* MAIN NAV */}

      <div className="container-fluid">

        <nav className="navbar navbar-expand-lg custom-navbar">

          <button
            className="navbar-toggler"
            type="button"
            data-toggle="collapse"
            data-target="#erpAdminNavbar"
          >

            <span className="navbar-toggler-icon">
              <i />
              <i />
              <i />
            </span>

          </button>


          <div
            className="collapse navbar-collapse"
            id="erpAdminNavbar"
          >

            <ul className="navbar-nav">

              {currentMenu.map(
                (item, index) => {

                  if (
                    item.hasSubmenu &&
                    Array.isArray(
                      item.children
                    )
                  ) {

                    const childActive =
                      isChildMenuActive(
                        item.children
                      );

                    return (

                      <li
                        key={
                          `${activeRole}_${index}`
                        }
                        className={
                          `nav-item dropdown ${
                            childActive
                              ? "current-menu"
                              : ""
                          }`
                        }
                      >

                        <a
                          href="#!"
                          className="nav-link dropdown-toggle"
                          id={
                            `menu-${activeRole}-${index}`
                          }
                          data-toggle="dropdown"
                          aria-expanded="false"
                          onClick={
                            preventLink
                          }
                        >

                          <span className="erp-main-menu-icon">
                            <MenuIcon
                              item={
                                item
                              }
                            />
                          </span>

                          <span className="erp-main-menu-title">
                            {
                              item.label
                            }
                          </span>

                        </a>


                        <ul className="dropdown-menu">

                          {item.children.map(
                            (
                              child,
                              childIndex
                            ) => (

                              <li
                                key={
                                  `${index}_${childIndex}`
                                }
                              >

                                <NavLink
                                  to={
                                    child.path
                                  }
                                  className={({
                                    isActive,
                                  }) =>
                                    `dropdown-item ${
                                      isActive
                                        ? "active-page"
                                        : ""
                                    }`
                                  }
                                >
                                  {
                                    child.label
                                  }
                                </NavLink>

                              </li>

                            )
                          )}

                        </ul>

                      </li>
                    );
                  }


                  return (

                    <li
                      key={
                        `${activeRole}_${index}`
                      }
                      className="nav-item"
                    >

                      <NavLink
                        to={
                          item.path
                        }
                        className={({
                          isActive,
                        }) =>
                          `nav-link ${
                            isActive
                              ? "active-page"
                              : ""
                          }`
                        }
                      >

                        <span className="erp-main-menu-icon">
                            <MenuIcon
                              item={
                                item
                              }
                            />
                          </span>

                        <span className="erp-main-menu-title">
                          {
                            item.label
                          }
                        </span>

                      </NavLink>

                    </li>
                  );

                }
              )}

            </ul>

          </div>

        </nav>

      </div>


      {/* ========================================================
          NOTIFICATION READ POPUP
      ======================================================== */}

      {selectedNotification &&
        typeof document !==
          "undefined" &&
        createPortal(

          <div
            className="erp-read-popup-backdrop"
            onMouseDown={() =>
              setSelectedNotification(
                null
              )
            }
          >

            <div
              className="erp-read-popup"
              onMouseDown={(event) =>
                event.stopPropagation()
              }
            >

              <div className="erp-read-popup-header">

                <div>

                  <h4>
                    {
                      selectedNotification.title
                    }
                  </h4>

                  <span className="badge badge-info">
                    {
                      selectedNotification.category ||
                      "General"
                    }
                  </span>

                  <span
                    className={
                      `badge ml-2 ${
                        selectedNotification.priority ===
                        "Critical"
                          ? "badge-danger"
                          : selectedNotification.priority ===
                            "High"
                          ? "badge-warning"
                          : "badge-primary"
                      }`
                    }
                  >
                    {
                      selectedNotification.priority ||
                      "Normal"
                    }
                  </span>

                  {selectedNotification.pinned && (

                    <span className="badge badge-secondary ml-2">
                      Pinned
                    </span>

                  )}

                </div>


                <button
                  type="button"
                  className="close"
                  onClick={() =>
                    setSelectedNotification(
                      null
                    )
                  }
                >
                  ×
                </button>

              </div>


              <div className="erp-read-popup-body">

                <div className="erp-read-meta">

                  <div className="row">

                    <div className="col-md-3 col-6 mb-2">

                      <small>
                        College
                      </small>

                      <strong>
                        {
                          selectedNotification.collegeName ||
                          "-"
                        }
                      </strong>

                    </div>


                    <div className="col-md-3 col-6 mb-2">

                      <small>
                        Current Status
                      </small>

                      <strong>
                        Published
                      </strong>

                    </div>


                    <div className="col-md-3 col-6 mb-2">

                      <small>
                        Valid From
                      </small>

                      <strong>
                        {
                          selectedNotification.validFrom ||
                          "Immediately"
                        }
                      </strong>

                    </div>


                    <div className="col-md-3 col-6 mb-2">

                      <small>
                        Valid Till
                      </small>

                      <strong>
                        {
                          selectedNotification.validTill ||
                          "No Expiry"
                        }
                      </strong>

                    </div>

                  </div>

                </div>


                <div className="mb-2">
                  <strong>
                    Notice
                  </strong>
                </div>


                <div className="erp-read-message">
                  {
                    selectedNotification.message
                  }
                </div>


                {/* FILE */}

                {selectedNotification
                  .attachment
                  ?.url && (

                  <div className="erp-read-file">

                    <div>

                      <small className="text-muted">
                        Attachment
                      </small>

                      <div>
                        <strong>
                          {
                            selectedNotification
                              .attachment
                              .name
                          }
                        </strong>
                      </div>

                    </div>


                    <a
                      className="btn btn-info btn-sm"
                      href={
                        selectedNotification
                          .attachment
                          .url
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      {
                        getExtension(
                          selectedNotification
                            .attachment
                        ) ===
                        "pdf"
                          ? "View PDF"
                          : "Open Document"
                      }
                    </a>

                  </div>

                )}


                {/* AUDIT READER LIST */}

                {isAuditRole && (

                  <div className="erp-readers-box">

                    <div className="erp-readers-title">

                      Read By{" "}

                      <span className="badge badge-primary ml-1">
                        {
                          getReaderRows(
                            selectedNotification
                          ).length
                        }
                      </span>

                    </div>


                    <div className="table-responsive">

                      <table className="table table-sm table-bordered">

                        <thead>

                          <tr>
                            <th>User</th>
                            <th>Email</th>
                            <th>Role</th>
                            <th>Read On</th>
                          </tr>

                        </thead>


                        <tbody>

                          {getReaderRows(
                            selectedNotification
                          ).length ===
                          0 ? (

                            <tr>

                              <td
                                colSpan="4"
                                className="text-center text-muted"
                              >
                                Nobody has marked this notice as read yet.
                              </td>

                            </tr>

                          ) : (

                            getReaderRows(
                              selectedNotification
                            ).map(
                              (
                                reader,
                                index
                              ) => (

                                <tr
                                  key={
                                    `${reader.uid}_${index}`
                                  }
                                >

                                  <td>
                                    {
                                      reader.name
                                    }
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

                )}

              </div>


              <div className="erp-read-popup-footer">

                {!(
                  selectedNotification
                    .readBy ||
                  []
                ).includes(
                  firebaseUser?.uid
                ) && (

                  <button
                    type="button"
                    className="btn btn-success btn-sm mr-2"
                    onClick={() =>
                      markNotificationRead(
                        selectedNotification
                      )
                    }
                  >
                    Mark as Read
                  </button>

                )}


                {selectedNotification
                  .actionUrl && (

                  <button
                    type="button"
                    className="btn btn-primary btn-sm mr-2"
                    onClick={() =>
                      openNotificationAction(
                        selectedNotification
                      )
                    }
                  >
                    {
                      selectedNotification
                        .actionText ||
                      "Open Details"
                    }
                  </button>

                )}


                {selectedNotification
                  .attachment
                  ?.url && (

                  <a
                    className="btn btn-info btn-sm mr-2"
                    href={
                      selectedNotification
                        .attachment
                        .url
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    View Attachment
                  </a>

                )}


                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setSelectedNotification(
                      null
                    )
                  }
                >
                  Close
                </button>

              </div>

            </div>

          </div>,

          document.body
        )}

    </>
  );
};


export default AdminNavbar;
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  doc,
  onSnapshot,
} from "firebase/firestore";

import {
  useLocation,
} from "react-router-dom";

import {
  db,
} from "../firebase/firebase";


/* ============================================================
   ACTIONS
============================================================ */

const EMPTY_PERMISSIONS = {
  view: false,
  add: false,
  edit: false,
  delete: false,
  import: false,
  export: false,
  approve: false,
  reject: false,
  print: false,
  download: false,
};


const FULL_PERMISSIONS = {
  view: true,
  add: true,
  edit: true,
  delete: true,
  import: true,
  export: true,
  approve: true,
  reject: true,
  print: true,
  download: true,
};


/* ============================================================
   NORMALIZE URL
============================================================ */

const normalizePath = (
  value
) => {

  if (!value) {
    return "/";
  }


  let path =
    String(value).trim();


  try {

    if (
      path.startsWith("http://") ||
      path.startsWith("https://")
    ) {

      const url =
        new URL(path);

      path =
        url.pathname;

    }

  } catch (error) {

    console.error(
      "Permission URL error:",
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


/* ============================================================
   NORMALIZE ROLE
============================================================ */

const normalizeRole = (
  role
) => {

  return String(
    role || ""
  ).trim();

};


/* ============================================================
   SUPER ADMIN CHECK
============================================================ */

const isSuperAdminRole = (
  role
) => {

  return (
    String(
      role || ""
    )
      .replace(
        /[\s_-]/g,
        ""
      )
      .toLowerCase() ===
    "superadmin"
  );

};


/* ============================================================
   READ CURRENT ACTIVE ROLE

   IMPORTANT:
   activeRole is the role selected in AdminNavbar.
============================================================ */

const getCurrentActiveRole = () => {

  return normalizeRole(

    localStorage.getItem(
      "activeRole"
    ) ||

    localStorage.getItem(
      "role"
    ) ||

    ""

  );

};


/* ============================================================
   HOOK
============================================================ */

export const usePagePermissions = () => {

  const location =
    useLocation();


  /* ============================================================
     ACTIVE ROLE

     This is NOT user's first/default role.

     This is the role currently selected
     from AdminNavbar.
  ============================================================ */

  const [
    activeRole,
    setActiveRole,
  ] = useState(
    getCurrentActiveRole()
  );


  const [
    permissions,
    setPermissions,
  ] = useState({
    ...EMPTY_PERMISSIONS,
  });


  const [
    loading,
    setLoading,
  ] = useState(true);


  const [
    error,
    setError,
  ] = useState("");


  /* ============================================================
     CURRENT PAGE
  ============================================================ */

  const pagePath =
    useMemo(
      () =>
        normalizePath(
          location.pathname
        ),
      [
        location.pathname,
      ]
    );


  /* ============================================================
     LISTEN TO ROLE SWITCH

     Your AdminNavbar already fires:

     erpRoleChanged

     detail: {
       role: newRole
     }
  ============================================================ */

  useEffect(() => {

    /* ==========================================================
       READ CURRENT ROLE
    ========================================================== */

    const syncRole = () => {

      const role =
        getCurrentActiveRole();


      setActiveRole(
        role
      );

    };


    syncRole();


    /* ==========================================================
       SAME TAB ROLE CHANGE
    ========================================================== */

    const handleRoleChanged = (
      event
    ) => {

      const role =
        normalizeRole(
          event?.detail?.role ||
          event?.detail ||
          getCurrentActiveRole()
        );


      setActiveRole(
        role
      );

    };


    window.addEventListener(
      "erpRoleChanged",
      handleRoleChanged
    );


    /* ==========================================================
       OPTIONAL SECOND EVENT

       Supports previous implementation too.
    ========================================================== */

    const handlePermissionRoleChanged = (
      event
    ) => {

      const role =
        normalizeRole(
          event?.detail?.role ||
          event?.detail ||
          getCurrentActiveRole()
        );


      setActiveRole(
        role
      );

    };


    window.addEventListener(
      "erpActiveRoleChanged",
      handlePermissionRoleChanged
    );


    /* ==========================================================
       OTHER TABS
    ========================================================== */

    const handleStorage = (
      event
    ) => {

      if (
        event.key !== "role" &&
        event.key !== "activeRole"
      ) {

        return;

      }


      syncRole();

    };


    window.addEventListener(
      "storage",
      handleStorage
    );


    return () => {

      window.removeEventListener(
        "erpRoleChanged",
        handleRoleChanged
      );


      window.removeEventListener(
        "erpActiveRoleChanged",
        handlePermissionRoleChanged
      );


      window.removeEventListener(
        "storage",
        handleStorage
      );

    };

  }, []);


  /* ============================================================
     FETCH PERMISSION WHEN

     ROLE CHANGES
     OR
     PAGE CHANGES
  ============================================================ */

  useEffect(() => {

    if (
      !activeRole
    ) {

      setPermissions({
        ...EMPTY_PERMISSIONS,
      });


      setLoading(
        false
      );


      setError(
        "No active role selected."
      );


      return;

    }


    setLoading(
      true
    );


    setError(
      ""
    );


    /* ==========================================================
       IF ACTIVE ROLE IS SUPER ADMIN

       Full permission.

       IMPORTANT:
       Only when dropdown itself is Super Admin.
    ========================================================== */

    if (
      isSuperAdminRole(
        activeRole
      )
    ) {

      setPermissions({
        ...FULL_PERMISSIONS,
      });


      setLoading(
        false
      );


      return;

    }


    /* ==========================================================
       LOAD SELECTED ROLE PERMISSION
    ========================================================== */

    const permissionRef =
      doc(
        db,
        "role_page_permissions",
        activeRole
      );


    const unsubscribe =
      onSnapshot(

        permissionRef,

        (
          snapshot
        ) => {

          if (
            !snapshot.exists()
          ) {

            setPermissions({
              ...EMPTY_PERMISSIONS,
            });


            setError(
              `No permissions found for role "${activeRole}".`
            );


            setLoading(
              false
            );


            return;

          }


          const data =
            snapshot.data();


          const pages =
            Array.isArray(
              data.pages
            )
              ? data.pages
              : [];


          /* ====================================================
             MATCH CURRENT PAGE URL
          ==================================================== */

          const page =
            pages.find(
              (
                item
              ) =>

                normalizePath(
                  item.pageUrl
                ) ===
                pagePath

            );


          /* ====================================================
             PAGE NOT ASSIGNED
          ==================================================== */

          if (!page) {

            setPermissions({
              ...EMPTY_PERMISSIONS,
            });


            setError(
              `No permission assigned for ${pagePath}.`
            );


            setLoading(
              false
            );


            return;

          }


          /* ====================================================
             APPLY PERMISSIONS
          ==================================================== */

          setPermissions({

            ...EMPTY_PERMISSIONS,

            ...page.permissions,

          });


          setError(
            ""
          );


          setLoading(
            false
          );

        },

        (
          error
        ) => {

          console.error(
            "Page permission error:",
            error
          );


          setPermissions({
            ...EMPTY_PERMISSIONS,
          });


          setError(
            "Unable to load page permissions."
          );


          setLoading(
            false
          );

        }

      );


    return () => {

      unsubscribe();

    };

  }, [
    activeRole,
    pagePath,
  ]);


  /* ============================================================
     CAN()
  ============================================================ */

  const can = (
    action
  ) => {

    return (
      permissions?.[
        action
      ] === true
    );

  };


  /* ============================================================
     RETURN
  ============================================================ */

  return {

    activeRole,

    pagePath,

    permissions,

    loading,

    error,

    can,

    canView:
      can("view"),

    canAdd:
      can("add"),

    canEdit:
      can("edit"),

    canDelete:
      can("delete"),

    canImport:
      can("import"),

    canExport:
      can("export"),

    canApprove:
      can("approve"),

    canReject:
      can("reject"),

    canPrint:
      can("print"),

    canDownload:
      can("download"),

  };

};


export default usePagePermissions;
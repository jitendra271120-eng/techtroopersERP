import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  doc,
  onSnapshot,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  auth,
  db,
} from "../firebase/firebase";


/* ============================================================
   CONTEXT
============================================================ */

const PermissionContext =
  createContext(null);


/* ============================================================
   EXTRACT ROLE FROM USER DOCUMENT

   Supports:

   role: "faculty"

   OR

   roleValue: "faculty"

   OR

   role: {
      value: "faculty",
      label: "Faculty"
   }
============================================================ */

const getRoleValue = (userData) => {

  if (!userData) {
    return "";
  }


  if (
    typeof userData.roleValue ===
    "string"
  ) {

    return userData.roleValue;

  }


  if (
    typeof userData.role ===
    "string"
  ) {

    return userData.role;

  }


  if (
    userData.role &&
    typeof userData.role ===
      "object"
  ) {

    if (
      typeof userData.role.value ===
      "string"
    ) {

      return userData.role.value;

    }

  }


  if (
    typeof userData.userRole ===
    "string"
  ) {

    return userData.userRole;

  }


  return "";

};


/* ============================================================
   CHECK SUPER ADMIN
============================================================ */

const isSuperAdminRole = (
  role
) => {

  if (!role) {
    return false;
  }


  const normalizedRole =
    String(role)
      .replace(/[_\-\s]/g, "")
      .toLowerCase();


  return (
    normalizedRole ===
      "superadmin" ||
    normalizedRole ===
      "administrator"
  );

};


/* ============================================================
   PROVIDER
============================================================ */

export const PermissionProvider = ({
  children,
}) => {

  /* ============================================================
     STATES
  ============================================================ */

  const [
    currentUser,
    setCurrentUser,
  ] = useState(null);


  const [
    userData,
    setUserData,
  ] = useState(null);


  const [
    role,
    setRole,
  ] = useState("");


  const [
    permissions,
    setPermissions,
  ] = useState({});


  const [
    authLoading,
    setAuthLoading,
  ] = useState(true);


  const [
    userLoading,
    setUserLoading,
  ] = useState(false);


  const [
    permissionLoading,
    setPermissionLoading,
  ] = useState(false);


  /* ============================================================
     WATCH FIREBASE AUTH
  ============================================================ */

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        (firebaseUser) => {

          setCurrentUser(
            firebaseUser
          );

          setAuthLoading(false);


          if (!firebaseUser) {

            setUserData(null);

            setRole("");

            setPermissions({});

          }

        }
      );


    return () => {
      unsubscribe();
    };

  }, []);


  /* ============================================================
     WATCH LOGGED-IN USER DOCUMENT

     Collection:
     users/{uid}
  ============================================================ */

  useEffect(() => {

    if (!currentUser?.uid) {

      setUserData(null);

      setRole("");

      return;

    }


    setUserLoading(true);


    const userRef =
      doc(
        db,
        "users",
        currentUser.uid
      );


    const unsubscribe =
      onSnapshot(

        userRef,

        (snapshot) => {

          if (
            snapshot.exists()
          ) {

            const data = {
              id: snapshot.id,
              ...snapshot.data(),
            };


            setUserData(data);


            const roleValue =
              getRoleValue(data);


            setRole(roleValue);

          } else {

            console.warn(
              "User document not found:",
              currentUser.uid
            );


            setUserData(null);

            setRole("");

          }


          setUserLoading(false);

        },

        (error) => {

          console.error(
            "User permission listener error:",
            error
          );


          setUserData(null);

          setRole("");

          setUserLoading(false);

        }

      );


    return () => {
      unsubscribe();
    };

  }, [
    currentUser?.uid,
  ]);


  /* ============================================================
     WATCH ROLE PERMISSIONS

     Collection:
     role_permissions/{role}
  ============================================================ */

  useEffect(() => {

    if (!role) {

      setPermissions({});

      setPermissionLoading(false);

      return;

    }


    /*
     * Super Admin does not require
     * a permission document.
     */

    if (
      isSuperAdminRole(role)
    ) {

      setPermissions({});

      setPermissionLoading(false);

      return;

    }


    setPermissionLoading(true);


    const permissionRef =
      doc(
        db,
        "role_permissions",
        role
      );


    const unsubscribe =
      onSnapshot(

        permissionRef,

        (snapshot) => {

          if (
            snapshot.exists()
          ) {

            const data =
              snapshot.data();


            setPermissions(
              data.permissions ||
              {}
            );

          } else {

            console.warn(
              `No permissions found for role: ${role}`
            );


            setPermissions({});

          }


          setPermissionLoading(
            false
          );

        },

        (error) => {

          console.error(
            "Role permission listener error:",
            error
          );


          setPermissions({});

          setPermissionLoading(
            false
          );

        }

      );


    return () => {
      unsubscribe();
    };

  }, [
    role,
  ]);


  /* ============================================================
     CAN

     Example:

     can("students", "edit")

     can("students", "delete")
  ============================================================ */

  const can =
    useCallback(
      (
        moduleKey,
        actionKey
      ) => {

        /*
         * Super Admin automatically
         * gets everything.
         */

        if (
          isSuperAdminRole(role)
        ) {

          return true;

        }


        if (
          !moduleKey ||
          !actionKey
        ) {

          return false;

        }


        return (
          permissions?.[
            moduleKey
          ]?.[
            actionKey
          ] === true
        );

      },
      [
        role,
        permissions,
      ]
    );


  /* ============================================================
     CAN VIEW MODULE
  ============================================================ */

  const canView =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "view"
        );

      },
      [can]
    );


  /* ============================================================
     CAN ADD
  ============================================================ */

  const canAdd =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "add"
        );

      },
      [can]
    );


  /* ============================================================
     CAN EDIT
  ============================================================ */

  const canEdit =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "edit"
        );

      },
      [can]
    );


  /* ============================================================
     CAN DELETE
  ============================================================ */

  const canDelete =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "delete"
        );

      },
      [can]
    );


  /* ============================================================
     CAN IMPORT
  ============================================================ */

  const canImport =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "import"
        );

      },
      [can]
    );


  /* ============================================================
     CAN EXPORT
  ============================================================ */

  const canExport =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "export"
        );

      },
      [can]
    );


  /* ============================================================
     CAN APPROVE
  ============================================================ */

  const canApprove =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "approve"
        );

      },
      [can]
    );


  /* ============================================================
     CAN PRINT
  ============================================================ */

  const canPrint =
    useCallback(
      (moduleKey) => {

        return can(
          moduleKey,
          "print"
        );

      },
      [can]
    );


  /* ============================================================
     LOADING
  ============================================================ */

  const loading =
    authLoading ||
    userLoading ||
    permissionLoading;


  /* ============================================================
     CONTEXT VALUE
  ============================================================ */

  const value =
    useMemo(
      () => ({

        currentUser,

        userData,

        role,

        permissions,

        loading,

        isSuperAdmin:
          isSuperAdminRole(role),

        can,

        canView,

        canAdd,

        canEdit,

        canDelete,

        canImport,

        canExport,

        canApprove,

        canPrint,

      }),
      [
        currentUser,
        userData,
        role,
        permissions,
        loading,
        can,
        canView,
        canAdd,
        canEdit,
        canDelete,
        canImport,
        canExport,
        canApprove,
        canPrint,
      ]
    );


  /* ============================================================
     PROVIDER
  ============================================================ */

  return (

    <PermissionContext.Provider
      value={value}
    >

      {children}

    </PermissionContext.Provider>

  );

};


/* ============================================================
   CUSTOM HOOK
============================================================ */

export const usePermissions = () => {

  const context =
    useContext(
      PermissionContext
    );


  if (!context) {

    throw new Error(
      "usePermissions must be used inside PermissionProvider"
    );

  }


  return context;

};


export default PermissionProvider;
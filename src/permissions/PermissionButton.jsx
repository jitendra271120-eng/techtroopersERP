import React from "react";

import {
  usePermissions,
} from "./PermissionProvider";


/* ============================================================
   GENERIC PERMISSION BUTTON
============================================================ */

export const PermissionButton = ({
  module,
  action,

  children,

  className =
    "btn btn-primary",

  type =
    "button",

  disabled =
    false,

  ...props
}) => {

  const {
    can,
    loading,
  } = usePermissions();


  /*
   * Don't show button while permission
   * information is loading.
   */

  if (loading) {

    return null;

  }


  /*
   * No permission:
   * button completely disappears.
   */

  if (
    !can(
      module,
      action
    )
  ) {

    return null;

  }


  return (

    <button
      type={type}
      className={className}
      disabled={disabled}
      {...props}
    >

      {children}

    </button>

  );

};


/* ============================================================
   ADD BUTTON
============================================================ */

export const AddButton = ({
  module,
  children =
    "Add",
  className =
    "btn btn-primary",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="add"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   EDIT BUTTON
============================================================ */

export const EditButton = ({
  module,
  children =
    "Edit",
  className =
    "btn btn-secondary",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="edit"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   DELETE BUTTON
============================================================ */

export const DeleteButton = ({
  module,
  children =
    "Delete",
  className =
    "btn btn-danger",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="delete"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   IMPORT BUTTON
============================================================ */

export const ImportButton = ({
  module,
  children =
    "Import",
  className =
    "btn btn-secondary",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="import"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   EXPORT BUTTON
============================================================ */

export const ExportButton = ({
  module,
  children =
    "Export",
  className =
    "btn btn-success",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="export"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   APPROVE BUTTON
============================================================ */

export const ApproveButton = ({
  module,
  children =
    "Approve",
  className =
    "btn btn-success",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="approve"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


/* ============================================================
   PRINT BUTTON
============================================================ */

export const PrintButton = ({
  module,
  children =
    "Print",
  className =
    "btn btn-secondary",
  ...props
}) => {

  return (

    <PermissionButton
      module={module}
      action="print"
      className={className}
      {...props}
    >

      {children}

    </PermissionButton>

  );

};


export default PermissionButton;
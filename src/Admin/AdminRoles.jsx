import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import AdminNavbar from "../Navigation.jsx/AdminNavbar";

const AdminRoleMasterPage = () => {
  // Form state
  const emptyForm = {
    value: "",
    label: "",
    status: "active"
  };

  const [form, setForm] = useState(emptyForm);
  const [roles, setRoles] = useState([]);
  const [editRole, setEditRole] = useState(null);
  const [deleteRole, setDeleteRole] = useState(null);
  const [success, setSuccess] = useState("");

  /* ================= FETCH ROLES ================= */
  const fetchRoles = async () => {
    const snap = await getDocs(collection(db, "role_master"));
    setRoles(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  useEffect(() => {
    fetchRoles();
  }, []);

  /* ================= HANDLERS ================= */
  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  /* ================= CREATE ROLE ================= */
  const createRole = async (e) => {
    e.preventDefault();

    if (!form.value || !form.label) {
      alert("Both Role Value and Label are required");
      return;
    }

    // Check duplicate
    const duplicate = roles.find(r => r.value === form.value);
    if (duplicate) {
      alert("Role with this value already exists");
      return;
    }

    try {
      await addDoc(collection(db, "role_master"), {
        value: form.value,
        label: form.label,
        status: form.status,
        createdAt: serverTimestamp()
      });

      setForm(emptyForm);
      setSuccess("Role added successfully");
      fetchRoles();
    } catch (err) {
      alert(err.message);
    }
  };

  /* ================= UPDATE ROLE ================= */
  const updateRole = async () => {
    if (!editRole.value || !editRole.label) {
      alert("Both Role Value and Label are required");
      return;
    }

    try {
      await updateDoc(doc(db, "role_master", editRole.id), {
        value: editRole.value,
        label: editRole.label,
        status: editRole.status
      });
      setEditRole(null);
      fetchRoles();
    } catch (err) {
      alert(err.message);
    }
  };

  /* ================= DELETE ROLE ================= */
  const confirmDelete = async () => {
    try {
      await deleteDoc(doc(db, "role_master", deleteRole.id));
      setDeleteRole(null);
      fetchRoles();
    } catch (err) {
      alert(err.message);
    }
  };

  /* ================= UI ================= */
  return (
    <>
     <div className="container-fluid">
        <div class="page-header">
					<ol class="breadcrumb">
						<li class="breadcrumb-item">Admin Tools</li>
						<li class="breadcrumb-item active">Role Master Manager</li>
					</ol>
				</div>

        <div class="content-wrapper">

					<div class="row gutters">

            <div class="col-xl-12 col-lg-12 col-md-12 col-sm-12">
							<div class="card">
								<div class="card-header">
									<div class="card-title">Role Master Manager</div>
								</div>

        {/* ADD ROLE */}
        <div className="card p-3 mb-4">
          <h6>Add New Role</h6>
          {success && <div className="alert alert-success">{success}</div>}
          <form onSubmit={createRole}>
            <input
              type="text"
              name="value"
              placeholder="Role Value (system key)"
              className="form-control mb-2"
              value={form.value}
              onChange={handleChange}
            />
            <input
              type="text"
              name="label"
              placeholder="Role Label (display name)"
              className="form-control mb-2"
              value={form.label}
              onChange={handleChange}
            />
            <select
              name="status"
              className="form-control mb-3"
              value={form.status}
              onChange={handleChange}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <button className="btn btn-primary">Add Role</button>
          </form>
        </div>

        {/* ROLE LIST */}
        <div className="card p-3">
          <h6>Roles</h6>
          <table className="table table-bordered table-sm">
            <thead>
              <tr>
                <th>Value (Key)</th>
                <th>Label (Display)</th>
                <th>Status</th>
                <th width="180">Actions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map(r => (
                <tr key={r.id}>
                  <td>{r.value}</td>
                  <td>{r.label}</td>
                  <td>
                    <span
                      className={`badge bg-${r.status === "active" ? "success" : "secondary"}`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-sm btn-info me-1"
                      onClick={() => setEditRole({ ...r })}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => setDeleteRole(r)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {roles.length === 0 && (
                <tr>
                  <td colSpan="4" className="text-center">
                    No roles added
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* EDIT MODAL */}
        {editRole && (
          <div className="modal show d-block">
            <div className="modal-dialog">
              <div className="modal-content p-3">
                <h5>Edit Role</h5>
                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Role Value"
                  value={editRole.value}
                  onChange={e => setEditRole({ ...editRole, value: e.target.value })}
                />
                <input
                  type="text"
                  className="form-control mb-2"
                  placeholder="Role Label"
                  value={editRole.label}
                  onChange={e => setEditRole({ ...editRole, label: e.target.value })}
                />
                <select
                  className="form-control mb-3"
                  value={editRole.status}
                  onChange={e => setEditRole({ ...editRole, status: e.target.value })}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
                <div className="text-end">
                  <button className="btn btn-secondary me-2" onClick={() => setEditRole(null)}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={updateRole}>
                    Save
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DELETE MODAL */}
        {deleteRole && (
          <div className="modal show d-block">
            <div className="modal-dialog">
              <div className="modal-content p-3">
                <h5>Confirm Delete</h5>
                <p>
                  Delete role <strong>{deleteRole.label}</strong>?
                </p>
                <div className="text-end">
                  <button className="btn btn-secondary me-2" onClick={() => setDeleteRole(null)}>
                    Cancel
                  </button>
                  <button className="btn btn-danger" onClick={confirmDelete}>
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
      </div>
      </div>
      </div>
      </div>
    </>
  );
};

export default AdminRoleMasterPage;

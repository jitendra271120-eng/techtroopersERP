import React, { useEffect, useState } from "react";
import {
  addDoc,
  collection,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import AdminNavbar from "../Navigation.jsx/AdminNavbar";

const AdminRoleEnginePage = () => {

  const emptyForm = {
    roleName: "",
    hierarchyLevel: "",
    scope: "",
    collegeId: "",
    departmentId: "",
    status: "active"
  };

  const [form, setForm] = useState(emptyForm);

  const [roleMaster, setRoleMaster] = useState([]);     // 🔥 role_master
  const [roles, setRoles] = useState([]);               // roles engine
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);

  const [editRole, setEditRole] = useState(null);
  const [deleteRole, setDeleteRole] = useState(null);
  const [success, setSuccess] = useState("");

  /* ================= FETCH DATA ================= */

  const fetchRoleMaster = async () => {
    const snap = await getDocs(collection(db, "role_master"));
    setRoleMaster(
      snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(r => r.status === "active")
    );
  };

  const fetchColleges = async () => {
    const snap = await getDocs(collection(db, "colleges"));
    setColleges(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchDepartments = async (collegeId) => {
    if (!collegeId) return;
    const snap = await getDocs(collection(db, "departments"));
    setDepartments(
      snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(dep => dep.collegeId === collegeId)
    );
  };

  const fetchRoles = async () => {
    const snap = await getDocs(collection(db, "roles"));
    setRoles(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  useEffect(() => {
    fetchRoleMaster();
    fetchColleges();
    fetchRoles();
  }, []);

  /* ================= HANDLERS ================= */

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });

    if (name === "collegeId") {
      setForm(prev => ({ ...prev, departmentId: "" }));
      fetchDepartments(value);
    }

    if (name === "scope" && value !== "DEPARTMENT") {
      setForm(prev => ({ ...prev, departmentId: "" }));
    }
  };

  /* ================= CREATE ROLE ================= */

  const createRole = async (e) => {
    e.preventDefault();

    if (!form.roleName || !form.hierarchyLevel || !form.scope) {
      alert("Required fields missing");
      return;
    }

    const duplicate = roles.find(
      r =>
        r.roleName === form.roleName &&
        r.scope === form.scope &&
        r.collegeId === form.collegeId &&
        r.departmentId === form.departmentId
    );

    if (duplicate) {
      alert("This role configuration already exists");
      return;
    }

    await addDoc(collection(db, "roles"), {
      ...form,
      hierarchyLevel: Number(form.hierarchyLevel),
      createdAt: serverTimestamp()
    });

    setForm(emptyForm);
    setSuccess("Role created successfully");
    fetchRoles();
  };

  /* ================= UPDATE ROLE ================= */

  const updateRole = async () => {
    await updateDoc(doc(db, "roles", editRole.id), {
      roleName: editRole.roleName,
      hierarchyLevel: Number(editRole.hierarchyLevel),
      scope: editRole.scope,
      collegeId: editRole.collegeId || "",
      departmentId: editRole.departmentId || "",
      status: editRole.status
    });

    setEditRole(null);
    fetchRoles();
  };

  /* ================= DELETE ROLE ================= */

  const confirmDelete = async () => {
    await deleteDoc(doc(db, "roles", deleteRole.id));
    setDeleteRole(null);
    fetchRoles();
  };

  /* ================= HELPERS ================= */

  const getCollegeName = (id) =>
    colleges.find(c => c.id === id)?.name || "-";

  const getDepartmentName = (id) =>
    departments.find(d => d.id === id)?.name || "-";

  /* ================= UI ================= */

  return (
    <>
     <div className="container-fluid">
        <div class="page-header">
					<ol class="breadcrumb">
						<li class="breadcrumb-item">Register</li>
						<li class="breadcrumb-item active">Create Role Engine</li>
					</ol>
				</div>

        <div class="content-wrapper">

					<div class="row gutters">

            <div class="col-xl-12 col-lg-12 col-md-12 col-sm-12">
							<div class="card">
								<div class="card-header">
									<div class="card-title">Role Engine(Enterprise)</div>
								</div>

        {/* CREATE ROLE */}
        <div className="card p-3 mb-4">
          <h6>Create Role</h6>

          {success && <div className="alert alert-success">{success}</div>}

          <form onSubmit={createRole}>
            <select
              className="form-control mb-2"
              name="roleName"
              value={form.roleName}
              onChange={handleChange}
            >
              <option value="">Select Role</option>
              {roleMaster.map(r => (
                <option key={r.id} value={r.value}>{r.label}</option>
              ))}
            </select>

            <input
              className="form-control mb-2"
              type="number"
              name="hierarchyLevel"
              placeholder="Hierarchy Level"
              value={form.hierarchyLevel}
              onChange={handleChange}
            />

            <select
              className="form-control mb-2"
              name="scope"
              value={form.scope}
              onChange={handleChange}
            >
              <option value="">Select Scope</option>
              <option value="GLOBAL">GLOBAL</option>
              <option value="COLLEGE">COLLEGE</option>
              <option value="DEPARTMENT">DEPARTMENT</option>
              <option value="SELF">SELF</option>
            </select>

            {(form.scope === "COLLEGE" || form.scope === "DEPARTMENT") && (
              <select
                className="form-control mb-2"
                name="collegeId"
                value={form.collegeId}
                onChange={handleChange}
              >
                <option value="">Select College</option>
                {colleges.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}

            {form.scope === "DEPARTMENT" && (
              <select
                className="form-control mb-2"
                name="departmentId"
                value={form.departmentId}
                onChange={handleChange}
              >
                <option value="">Select Department</option>
                {departments.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}

            <select
              className="form-control mb-3"
              name="status"
              value={form.status}
              onChange={handleChange}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <button className="btn btn-primary">Create Role</button>
          </form>
        </div>

        {/* ROLE LIST */}
        <div className="card p-3">
          <h6>Roles</h6>

          <table className="table table-bordered table-sm">
            <thead>
              <tr>
                <th>Role</th>
                <th>Level</th>
                <th>Scope</th>
                <th>College</th>
                <th>Department</th>
                <th>Status</th>
                <th width="160">Actions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map(r => (
                <tr key={r.id}>
                  <td>{roleMaster.find(x => x.value === r.roleName)?.label || r.roleName}</td>
                  <td>{r.hierarchyLevel}</td>
                  <td>{r.scope}</td>
                  <td>{getCollegeName(r.collegeId)}</td>
                  <td>{getDepartmentName(r.departmentId)}</td>
                  <td>
                    <span className={`badge bg-${r.status === "active" ? "success" : "secondary"}`}>
                      {r.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-sm btn-info me-1"
                      onClick={() => {
                        setEditRole({ ...r });
                        fetchDepartments(r.collegeId);
                      }}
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
            </tbody>
          </table>
        </div>

        {/* EDIT MODAL */}
        {editRole && (
          <div className="modal d-block" style={{ background: "rgba(0,0,0,.4)" }}>
            <div className="modal-dialog">
              <div className="modal-content p-3">
                <h6>Edit Role</h6>

                <select
                  className="form-control mb-2"
                  value={editRole.roleName}
                  onChange={e =>
                    setEditRole({ ...editRole, roleName: e.target.value })
                  }
                >
                  <option value="">Select Role</option>
                  {roleMaster.map(r => (
                    <option key={r.id} value={r.value}>{r.label}</option>
                  ))}
                </select>

                <input
                  className="form-control mb-2"
                  type="number"
                  value={editRole.hierarchyLevel}
                  onChange={e =>
                    setEditRole({ ...editRole, hierarchyLevel: e.target.value })
                  }
                />

                <select
                  className="form-control mb-2"
                  value={editRole.scope}
                  onChange={e => {
                    const scope = e.target.value;
                    setEditRole({
                      ...editRole,
                      scope,
                      collegeId: scope === "GLOBAL" || scope === "SELF" ? "" : editRole.collegeId,
                      departmentId: scope !== "DEPARTMENT" ? "" : editRole.departmentId
                    });
                  }}
                >
                  <option value="GLOBAL">GLOBAL</option>
                  <option value="COLLEGE">COLLEGE</option>
                  <option value="DEPARTMENT">DEPARTMENT</option>
                  <option value="SELF">SELF</option>
                </select>

                {(editRole.scope === "COLLEGE" || editRole.scope === "DEPARTMENT") && (
                  <select
                    className="form-control mb-2"
                    value={editRole.collegeId}
                    onChange={e => {
                      setEditRole({
                        ...editRole,
                        collegeId: e.target.value,
                        departmentId: ""
                      });
                      fetchDepartments(e.target.value);
                    }}
                  >
                    <option value="">Select College</option>
                    {colleges.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}

                {editRole.scope === "DEPARTMENT" && (
                  <select
                    className="form-control mb-2"
                    value={editRole.departmentId}
                    onChange={e =>
                      setEditRole({ ...editRole, departmentId: e.target.value })
                    }
                  >
                    <option value="">Select Department</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )}

                <select
                  className="form-control mb-3"
                  value={editRole.status}
                  onChange={e =>
                    setEditRole({ ...editRole, status: e.target.value })
                  }
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>

                <div className="text-end">
                  <button className="btn btn-secondary me-2" onClick={() => setEditRole(null)}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={updateRole}>
                    Update
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DELETE MODAL */}
        {deleteRole && (
          <div className="modal d-block" style={{ background: "rgba(0,0,0,.4)" }}>
            <div className="modal-dialog">
              <div className="modal-content p-3">
                <h6>Confirm Delete</h6>
                <p>Delete role <b>{deleteRole.roleName}</b>?</p>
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

export default AdminRoleEnginePage;

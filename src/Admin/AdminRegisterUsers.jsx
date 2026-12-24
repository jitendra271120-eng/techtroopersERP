import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  serverTimestamp,
  doc,
  setDoc
} from "firebase/firestore";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "../firebase/firebase";

const AdminRegisterUsers = () => {
  const emptyForm = {
    name: "",
    email: "",
    password: "",
    collegeId: "",
    collegeName: "",
    departmentId: "",
    role: "",
    status: "active"
  };

  const [form, setForm] = useState(emptyForm);
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const noDepartmentRoles = ["dean", "director", "chairman"];

  const fetchColleges = async () => {
    const snap = await getDocs(collection(db, "colleges"));
    setColleges(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchDepartments = async collegeId => {
    const snap = await getDocs(collection(db, "departments"));
    const list = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(dep => dep.collegeId === collegeId);

    setDepartments(list);
  };

  const fetchRoles = async () => {
    const snap = await getDocs(collection(db, "role_master"));
    const roleList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setRoles(roleList);
  };

  useEffect(() => {
    fetchColleges();
    fetchRoles();
  }, []);

  const handleChange = e => {
    const { name, value } = e.target;

    if (name === "collegeId") {
      const selectedCollege = colleges.find(c => c.id === value);

      setForm(prev => ({
        ...prev,
        collegeId: value,
        collegeName: selectedCollege?.name || "",
        departmentId: ""
      }));

      fetchDepartments(value);
      return;
    }

    if (name === "role") {
      setForm(prev => ({
        ...prev,
        role: value,
        departmentId: noDepartmentRoles.includes(value)
          ? ""
          : prev.departmentId
      }));
      return;
    }

    setForm(prev => ({ ...prev, [name]: value }));
  };

  const createUser = async e => {
    e.preventDefault();

    if (!form.name || !form.email || !form.password || !form.role) {
      alert("All required fields must be filled");
      return;
    }

    try {
      setLoading(true);

      const userCred = await createUserWithEmailAndPassword(
        auth,
        form.email,
        form.password
      );

      const uid = userCred.user.uid;

      await setDoc(doc(db, "users", uid), {
        uid,
        name: form.name,
        email: form.email,
        role: form.role,
        collegeId: form.collegeId || "",
        collegeName: form.collegeName || "",
        departmentId: noDepartmentRoles.includes(form.role)
          ? ""
          : form.departmentId || "",
        status: form.status,
        createdBy: auth.currentUser?.uid,
        createdAt: serverTimestamp()
      });

      setSuccess("User created successfully");
      setForm(emptyForm);
      setDepartments([]);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container-fluid">
      <div className="page-header">
        <ol className="breadcrumb">
          <li className="breadcrumb-item">User Management</li>
          <li className="breadcrumb-item active">Add User</li>
        </ol>
      </div>

      <div className="content-wrapper">
        <div className="row gutters">
          <div className="col-xl-3 col-lg-3 col-md-12"></div>

          <div className="col-xl-6 col-lg-6 col-md-12">
            <div className="card mb-3">
              <div className="card-header">
                <div className="card-title">
                  <u>REGISTER ADMINS / USERS</u>
                </div>
              </div>

              {success && (
                <div className="alert alert-success mb-0">
                  {success}
                </div>
              )}

              <div className="card-body">
                <form onSubmit={createUser}>
                  <label>Full Name</label>
                  <input
                    className="form-control mb-3"
                    placeholder="Full Name"
                    value={form.name}
                    onChange={e =>
                      setForm({ ...form, name: e.target.value })
                    }
                  />

                  <label>Email</label>
                  <input
                    className="form-control mb-3"
                    placeholder="Email"
                    value={form.email}
                    onChange={e =>
                      setForm({ ...form, email: e.target.value })
                    }
                  />

                  <label>Temporary Password</label>
                  <div className="input-group mb-3">
                    <input
                      type={showPassword ? "text" : "password"}
                      className="form-control"
                      placeholder="Temporary Password"
                      value={form.password}
                      onChange={e =>
                        setForm({ ...form, password: e.target.value })
                      }
                    />

                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>

                  <label>College</label>
                  <select
                    className="form-control mb-3"
                    name="collegeId"
                    value={form.collegeId}
                    onChange={handleChange}
                  >
                    <option value="">Select College</option>
                    {colleges.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                 {/* DEPARTMENT */}
{form.collegeId &&
  form.role &&
  !["director", "dean", "chairman"].includes(form.role) && (
    <>
      <label>Department</label>

      <select
        className="form-control mb-3"
        name="departmentId"
        value={form.departmentId}
        onChange={handleChange}
      >
        <option value="">Select Department</option>

        {departments.map(d => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </>
)}

                  <label>Role</label>
                  <select
                    className="form-control mb-3"
                    name="role"
                    value={form.role}
                    onChange={handleChange}
                  >
                    <option value="">Select Role</option>
                    {roles
                      .filter(r => r.value !== "student")
                      .map(r => (
                        <option key={r.id} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                  </select>

                  <label>Status</label>
                  <select
                    className="form-control mb-4"
                    value={form.status}
                    onChange={e =>
                      setForm({ ...form, status: e.target.value })
                    }
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={loading}
                  >
                    {loading ? "Creating..." : "Create User"}
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary ms-2"
                    onClick={() => {
                      setForm(emptyForm);
                      setDepartments([]);
                      setSuccess("");
                    }}
                  >
                    Reset
                  </button>
                </form>
              </div>
            </div>
          </div>

          <div className="col-xl-3 col-lg-3 col-md-12"></div>
        </div>
      </div>
    </div>
  );
};

export default AdminRegisterUsers;
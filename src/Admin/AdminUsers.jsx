import React, { useState } from 'react'
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";

const AdminUsers = () => {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState("");
    const [department, setDepartment] = useState("");

    const handleCreateUser = async (e) => {
            e.preventDefault();
            if (!name || !email || !password || !role) {
            alert("All fields are required");
            return;
            }

            try {
            // 🔐 Create Firebase Auth user
            const userCred = await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

            const uid = userCred.user.uid;

            // 🗂️ Create Firestore user record
            await setDoc(doc(db, "users", uid), {
                uid,
                name,
                email,
                role,
                department,
                status: "active",
                createdAt: serverTimestamp()
            });

            alert("User created successfully");

            // Reset form
            setName("");
            setEmail("");
            setPassword("");
            setRole("");
            setDepartment("");

            } catch (error) {
            alert(error.message);
            }
    }

  return (
    <div className="container mt-4">
      <h4>Create ERP User</h4>

      <form onSubmit={handleCreateUser}>
        <input
          className="form-control mb-2"
          placeholder="Full Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <input
          className="form-control mb-2"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          className="form-control mb-2"
          placeholder="Temporary Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <select
          className="form-control mb-2"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          <option value="">Select Role</option>
          <option value="superAdmin">Super Admin</option>
          <option value="academic_admin">Academic Admin</option>
          <option value="faculty">Faculty</option>
          <option value="student">Student</option>
          <option value="hr_admin">HR Admin</option>
          <option value="sports_admin">Sports Admin</option>
          <option value="library_admin">Library Admin</option>
          <option value="accounts_admin">Accounts Admin</option>
        </select>

        <input
          className="form-control mb-2"
          placeholder="Department (Optional)"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        />

        <button className="btn btn-primary">
          Create User
        </button>
      </form>
    </div>
  )
}

export default AdminUsers

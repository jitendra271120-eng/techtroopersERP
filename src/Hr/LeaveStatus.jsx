import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  updateDoc,
  serverTimestamp,
  getDoc
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import { uid } from "../Login/AuthUser";


export const LeaveStatus = () => {

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);

  // ================= FETCH HR FORWARDED LEAVES =================

  const fetchHRLeaves = async () => {
    setLoading(true);

    const q = query(
      collection(db, "leave_requests"),
      where("forwardedTo.facultyId", "==", uid) // ✅ HR FILTER
    );

    const snap = await getDocs(q);

    setRecords(
      snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }))
    );

    setLoading(false);
  };

  useEffect(() => {
    fetchHRLeaves();
  }, []);

  // ================= APPROVE LEAVE =================

  const handleApprove = async (id) => {

    const recordRef = doc(db, "leave_requests", id);

    const snap = await getDoc(recordRef);
    const data = snap.data();

    const chain = data.forwardingChain || [];

    await updateDoc(recordRef, {
      status: "approved",

      forwardingChain: [
        ...chain,
        {
          from: uid,
          to: "APPROVED",
          at: Date.now()
        }
      ],

      approvedBy: {
        facultyId: uid,
        approvedAt: serverTimestamp()
      },

      updatedAt: serverTimestamp()
    });

    alert("Leave Approved");
    fetchHRLeaves();
  };

  // ================= REJECT LEAVE =================

  const handleReject = async (id) => {

    const recordRef = doc(db, "leave_requests", id);

    const snap = await getDoc(recordRef);
    const data = snap.data();

    const chain = data.forwardingChain || [];

    await updateDoc(recordRef, {
      status: "rejected",

      forwardingChain: [
        ...chain,
        {
          from: uid,
          to: "REJECTED",
          at: Date.now()
        }
      ],

      rejectedBy: {
        facultyId: uid,
        rejectedAt: serverTimestamp()
      },

      updatedAt: serverTimestamp()
    });

    alert("Leave Rejected");
    fetchHRLeaves();
  };

  // ================= DATE FORMAT =================

  const formatDateTime = (timestamp) => {
    if (!timestamp) return "-";

    // Firestore Timestamp
    if (typeof timestamp?.toDate === "function") {
      const date = timestamp.toDate();
      return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    // ISO string fallback
    if (typeof timestamp === "string") {
      const date = new Date(timestamp);
      return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    return "-";
  };

  // ================= UI =================

  return (
    <div className="container mt-3">

      <h4>HR Leave Approval Panel</h4>

      {loading && <p>Loading...</p>}

      <table className="table table-bordered mt-3">
        <thead>
          <tr>
            <th>Faculty</th>
            <th>Date</th>
            <th>Leave Type</th>
            <th>Day</th>
            <th>Reason</th>
            <th>Forwarded By</th>
            <th>Forwarding Chain</th>
            <th>Status</th>
            <th>Actions</th>
            <th>Posted On</th>
          </tr>
        </thead>

        <tbody>
          {records.map((r) => (
            <tr key={r.id}>

              <td>
                {r.facultyName} <br />
                <small>{r.facultyCode}</small>
              </td>

              <td>{r.date}</td>
              <td>{r.leaveType}</td>
              <td>{r.dayType}</td>
              <td>{r.reason}</td>

              <td>
                {r.forwardedBy
                  ? `${r.forwardedBy.facultyName} (${r.forwardedBy.facultyCode})`
                  : "-"}
              </td>

              <td>
                <b>{r.status || "pending"}</b>
              </td>
              <td>
                {r.forwardingChain?.length ? (
                  r.forwardingChain.map((step, i) => (
                    <div key={i} style={{ fontSize: "12px" }}>
                      {step.from} → {step.to}
                    </div>
                  ))
                ) : "-"}
              </td>
              {/* ACTIONS */}
              <td>
                {r.status === "forwarded" && (
                  <>
                    <button
                      className="btn btn-success btn-sm me-2"
                      onClick={() => handleApprove(r.id)}
                    >
                      Accept
                    </button>

                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => handleReject(r.id)}
                    >
                      Reject
                    </button>
                  </>
                )}

                {r.status !== "forwarded" && (
                  <span>-</span>
                )}
              </td>

              <td>{formatDateTime(r.createdAt)}</td>

            </tr>
          ))}
        </tbody>
      </table>

    </div>
  );
};
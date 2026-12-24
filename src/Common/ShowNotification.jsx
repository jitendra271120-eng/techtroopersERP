import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  orderBy,
  serverTimestamp
} from "firebase/firestore";
import { auth, db } from "../firebase/firebase";

export const ShowNotification = () => {
  const user = auth.currentUser;

  const [loginUser, setLoginUser] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedNotification, setSelectedNotification] = useState(null);

  const [filters, setFilters] = useState({
    search: "",
    category: "",
    priority: "",
    readStatus: ""
  });

  useEffect(() => {
    fetchLoginUserAndNotifications();
  }, []);

  const getUserRoleValue = (u) => {
    return (
      u?.roleValue ||
      u?.role ||
      u?.userRole ||
      u?.roleId ||
      u?.roleName ||
      u?.designation ||
      ""
    );
  };

  const getUserCollegeId = (u) => {
    return u?.collegeId || u?.collegeID || u?.college || "";
  };

  const fetchLoginUserAndNotifications = async () => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      let userData = null;

      const userDocRef = doc(db, "users", user.uid);
      const userDocSnap = await getDoc(userDocRef);

      if (userDocSnap.exists()) {
        userData = {
          id: userDocSnap.id,
          ...userDocSnap.data()
        };
      } else {
        const usersSnap = await getDocs(collection(db, "users"));
        const matchedUser = usersSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .find(
            (u) =>
              u.uid === user.uid ||
              u.userId === user.uid ||
              u.email === user.email ||
              u.userEmail === user.email
          );

        userData = matchedUser || null;
      }

      setLoginUser(userData);

      const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
      const notificationSnap = await getDocs(q);

      const list = notificationSnap.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));

      setNotifications(list);
    } catch (err) {
      console.error("Notification fetch error:", err);
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  const isNotificationValidByDate = (item) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (item.validFrom) {
      const fromDate = new Date(item.validFrom);
      fromDate.setHours(0, 0, 0, 0);

      if (today < fromDate) return false;
    }

    if (item.validTill) {
      const tillDate = new Date(item.validTill);
      tillDate.setHours(23, 59, 59, 999);

      if (today > tillDate) return false;
    }

    return true;
  };

  const isForLoggedInUser = (item) => {
    if (!loginUser) return false;

    const collegeId = getUserCollegeId(loginUser);
    const roleValue = getUserRoleValue(loginUser);

    const collegeMatched =
      item.collegeId === collegeId ||
      item.showToAllColleges === true ||
      item.collegeTargetType === "all" ||
      (item.targetCollegeIds || []).includes(collegeId);

    const roleMatched =
      item.showToAll === true ||
      item.targetType === "all" ||
      (item.targetRoleValues || []).includes(roleValue) ||
      (item.targetRoleDocIds || []).includes(roleValue) ||
      (item.targetRoleLabels || []).includes(roleValue);

    return (
      item.status === "published" &&
      collegeMatched &&
      roleMatched &&
      isNotificationValidByDate(item)
    );
  };

  const isRead = (item) => {
    return (item.readBy || []).includes(user?.uid);
  };

  const markAsRead = async (item) => {
    if (!user?.uid) return;

    const alreadyRead = isRead(item);

    setSelectedNotification(item);

    if (alreadyRead) return;

    try {
      const updatedReadBy = [...(item.readBy || []), user.uid];

      await updateDoc(doc(db, "notifications", item.id), {
        readBy: updatedReadBy,
        readCount: updatedReadBy.length,
        totalViews: (item.totalViews || 0) + 1,
        updatedAt: serverTimestamp()
      });

      setNotifications((prev) =>
        prev.map((n) =>
          n.id === item.id
            ? {
                ...n,
                readBy: updatedReadBy,
                readCount: updatedReadBy.length,
                totalViews: (n.totalViews || 0) + 1
              }
            : n
        )
      );
    } catch (err) {
      console.error("Read update error:", err);
    }
  };

  const visibleNotifications = useMemo(() => {
    return notifications.filter(isForLoggedInUser);
  }, [notifications, loginUser]);

  const filteredNotifications = useMemo(() => {
    return visibleNotifications.filter((n) => {
      const searchData = `
        ${n.title || ""}
        ${n.message || ""}
        ${n.category || ""}
        ${n.priority || ""}
      `.toLowerCase();

      const readMatch =
        !filters.readStatus ||
        (filters.readStatus === "read" && isRead(n)) ||
        (filters.readStatus === "unread" && !isRead(n));

      return (
        searchData.includes(filters.search.toLowerCase()) &&
        (!filters.category || n.category === filters.category) &&
        (!filters.priority || n.priority === filters.priority) &&
        readMatch
      );
    });
  }, [visibleNotifications, filters]);

  const sortedNotifications = useMemo(() => {
    return [...filteredNotifications].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;

      const priorityRank = {
        Critical: 4,
        High: 3,
        Normal: 2,
        Low: 1
      };

      return (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0);
    });
  }, [filteredNotifications]);

  const stats = useMemo(() => {
    return {
      total: visibleNotifications.length,
      unread: visibleNotifications.filter((n) => !isRead(n)).length,
      read: visibleNotifications.filter((n) => isRead(n)).length,
      pinned: visibleNotifications.filter((n) => n.pinned).length
    };
  }, [visibleNotifications]);

  return (
    <>
      <div className="container-fluid">
        <div className="page-header">
          <ol className="breadcrumb">
            <li className="breadcrumb-item">Dashboard</li>
            <li className="breadcrumb-item active">Notifications</li>
          </ol>
        </div>

        <div className="content-wrapper">
          {loading ? (
            <div className="card p-4 text-center">
              <h5>Loading notifications...</h5>
            </div>
          ) : !loginUser ? (
            <div className="card p-4 text-center">
              <h5>User profile not found</h5>
              <p className="text-muted mb-0">
                Please make sure logged-in user record exists in users collection.
              </p>
            </div>
          ) : (
            <>
              <div className="card p-3 mb-3">
                <h6>
                  <u>My Notification Center</u>
                </h6>
                <small className="text-muted">
                  College: {loginUser.collegeName || loginUser.college || "N/A"} |
                  Role: {getUserRoleValue(loginUser) || "N/A"}
                </small>
              </div>

              <div className="row gutters mb-3">
                <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">
                  <div className="card p-3">
                    <h6>Total Notifications</h6>
                    <h3>{stats.total}</h3>
                  </div>
                </div>

                <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">
                  <div className="card p-3">
                    <h6>Unread</h6>
                    <h3 className="text-danger">{stats.unread}</h3>
                  </div>
                </div>

                <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">
                  <div className="card p-3">
                    <h6>Read</h6>
                    <h3 className="text-success">{stats.read}</h3>
                  </div>
                </div>

                <div className="col-xl-3 col-lg-3 col-md-6 col-sm-12">
                  <div className="card p-3">
                    <h6>Pinned</h6>
                    <h3 className="text-primary">{stats.pinned}</h3>
                  </div>
                </div>
              </div>

              <div className="card p-3 mb-3">
                <h6>
                  <u>Filter Notifications</u>
                </h6>

                <div className="row gutters mt-2">
                  <div className="col-md-4">
                    <input
                      className="form-control mb-2"
                      placeholder="Search notification..."
                      value={filters.search}
                      onChange={(e) =>
                        setFilters({ ...filters, search: e.target.value })
                      }
                    />
                  </div>

                  <div className="col-md-3">
                    <select
                      className="form-control mb-2"
                      value={filters.category}
                      onChange={(e) =>
                        setFilters({ ...filters, category: e.target.value })
                      }
                    >
                      <option value="">All Categories</option>
                      <option>General</option>
                      <option>Academic</option>
                      <option>Examination</option>
                      <option>Fees</option>
                      <option>Attendance</option>
                      <option>Placement</option>
                      <option>HR</option>
                      <option>Emergency</option>
                      <option>Event</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <select
                      className="form-control mb-2"
                      value={filters.priority}
                      onChange={(e) =>
                        setFilters({ ...filters, priority: e.target.value })
                      }
                    >
                      <option value="">All Priority</option>
                      <option>Low</option>
                      <option>Normal</option>
                      <option>High</option>
                      <option>Critical</option>
                    </select>
                  </div>

                  <div className="col-md-2">
                    <select
                      className="form-control mb-2"
                      value={filters.readStatus}
                      onChange={(e) =>
                        setFilters({ ...filters, readStatus: e.target.value })
                      }
                    >
                      <option value="">All</option>
                      <option value="unread">Unread</option>
                      <option value="read">Read</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="row gutters">
                {sortedNotifications.map((n) => (
                  <div className="col-xl-4 col-lg-4 col-md-6 col-sm-12" key={n.id}>
                    <div className="card mb-3">
                      <div className="card-header">
                        <div className="card-title d-flex justify-content-between align-items-center">
                          <span>
                            <u>{n.category}</u>
                          </span>

                          {!isRead(n) ? (
                            <span className="badge bg-danger">Unread</span>
                          ) : (
                            <span className="badge bg-success">Read</span>
                          )}
                        </div>
                      </div>

                      <div className="card-body">
                        <h6>
                          {n.pinned && <span className="badge bg-primary me-1">Pinned</span>}
                          {n.showAsPopup && <span className="badge bg-dark me-1">Popup</span>}
                          {n.title}
                        </h6>

                        <p className="text-muted">
                          {n.message?.length > 140
                            ? n.message.substring(0, 140) + "..."
                            : n.message}
                        </p>

                        <div className="mb-2">
                          <span
                            className={`badge bg-${
                              n.priority === "Critical"
                                ? "danger"
                                : n.priority === "High"
                                ? "warning"
                                : n.priority === "Low"
                                ? "secondary"
                                : "primary"
                            }`}
                          >
                            {n.priority}
                          </span>
                        </div>

                        <small className="text-muted">
                          Valid: {n.validFrom || "Now"} to {n.validTill || "No Expiry"}
                        </small>

                        <div className="mt-3">
                          <button
                            className="btn btn-sm btn-primary me-2"
                            onClick={() => markAsRead(n)}
                          >
                            View Details
                          </button>

                          {n.actionUrl && (
                            <a
                              href={n.actionUrl}
                              className="btn btn-sm btn-success"
                              onClick={() => markAsRead(n)}
                            >
                              {n.actionText || "Open"}
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {sortedNotifications.length === 0 && (
                  <div className="col-12">
                    <div className="card p-4 text-center">
                      <h5>No notifications found</h5>
                      <p className="text-muted mb-0">
                        There are no active notifications for your college and role.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {selectedNotification && (
            <div className="modal show d-block" style={{ background: "rgba(0,0,0,.5)" }}>
              <div className="modal-dialog modal-lg">
                <div className="modal-content p-3">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h5 className="mb-0">{selectedNotification.title}</h5>
                    <button
                      className="btn btn-sm btn-secondary"
                      onClick={() => setSelectedNotification(null)}
                    >
                      Close
                    </button>
                  </div>

                  <hr />

                  <p>{selectedNotification.message}</p>

                  <div className="row mt-3">
                    <div className="col-md-4">
                      <strong>Category</strong>
                      <br />
                      <span>{selectedNotification.category}</span>
                    </div>

                    <div className="col-md-4">
                      <strong>Priority</strong>
                      <br />
                      <span>{selectedNotification.priority}</span>
                    </div>

                    <div className="col-md-4">
                      <strong>Validity</strong>
                      <br />
                      <span>
                        {selectedNotification.validFrom || "Now"} to{" "}
                        {selectedNotification.validTill || "No Expiry"}
                      </span>
                    </div>
                  </div>

                  {selectedNotification.actionUrl && (
                    <div className="mt-4">
                      <a href={selectedNotification.actionUrl} className="btn btn-primary">
                        {selectedNotification.actionText || "Open"}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
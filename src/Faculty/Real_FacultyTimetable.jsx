import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  addDoc,
  doc, getDoc, setDoc, updateDoc,
  serverTimestamp
} from "firebase/firestore";
import { db } from "../firebase/firebase";

export const FacultyTimetable = () => {
  
  const [attendanceSummary, setAttendanceSummary] = useState({});
  const [showAttendance, setShowAttendance] = useState(false);
  const [attendanceStudents, setAttendanceStudents] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [workingDays, setWorkingDays] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [collegeId, setCollegeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [facultyList, setFacultyList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedFaculty, setSelectedFaculty] = useState(null);
  const [timetableData, setTimetableData] = useState({});
  const [markedAttendanceSlots, setMarkedAttendanceSlots] = useState(new Set());

  useEffect(() => {
    fetchColleges();
  }, []);

  const fetchColleges = async () => {
    const snap = await getDocs(collection(db, "colleges"));
    setColleges(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  };

  const fetchDepartments = async (collegeId) => {
    const q = query(collection(db, "departments"), where("collegeId", "==", collegeId));
    const snap = await getDocs(q);
    setDepartments(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    setDepartmentId("");
    setBranchId("");
    setBranches([]);
  };

  const fetchBranches = async (departmentId) => {
    const q = query(collection(db, "branches"), where("departmentId", "==", departmentId));
    const snap = await getDocs(q);
    setBranches(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    setBranchId("");
  };

  const fetchFaculty = async () => {
    if (!collegeId || !departmentId || !branchId) return alert("Select all filters");
    setLoading(true);
    const q = query(
      collection(db, "users"),
      where("collegeId", "==", collegeId),
      where("departmentId", "==", departmentId),
      where("branchId", "==", branchId),
      where("roles", "array-contains", "faculty"),
      where("status", "==", "active")
    );
    const snap = await getDocs(q);
    setFacultyList(
      snap.docs.map(d => ({
        id: d.id,
        name: d.data().name,
        email: d.data().email,
        facultyCode: d.data().facultyCode
      }))
    );
    setLoading(false);
  };

  const handleShowTimetable = async (faculty) => {
    setSelectedFaculty(faculty);
    try {
      const qConfig = query(
        collection(db, "timetable_configs"),
        where("collegeId", "==", collegeId),
        where("departmentId", "==", departmentId),
        where("branchId", "==", branchId)
      );
      const configSnap = await getDocs(qConfig);
      if (configSnap.empty) {
        alert("Configuration not found");
        setWorkingDays([]);
        setPeriods([]);
        return;
      }
      const config = configSnap.docs[0].data();
      setWorkingDays(config.workingDays || []);
      setPeriods(config.periods || []);

      const qMap = query(
        collection(db, "faculty_subject_mapping"),
        where("facultyCode", "==", faculty.facultyCode),
        where("departmentId", "==", departmentId),
        where("branchId", "==", branchId),
        where("isActive", "==", true)
      );
      const mapSnap = await getDocs(qMap);
      if (mapSnap.empty) return setTimetableData({});
      let subjectCodes = [], schemeValue = "";
      mapSnap.forEach(doc => {
        const d = doc.data();
        schemeValue = d.schemeValue;
        if (Array.isArray(d.subjects)) d.subjects.forEach(s => s.subjectCode && subjectCodes.push(s.subjectCode.trim()));
        if (d.subjectCode) subjectCodes.push(d.subjectCode.trim());
      });
      const subjectSet = new Set(subjectCodes);

      const qTT = query(
        collection(db, "timetables"),
        where("collegeId", "==", collegeId),
        where("departmentId", "==", departmentId),
        where("branchId", "==", branchId),
        where("schemeValue", "==", schemeValue)
      );
      const ttSnap = await getDocs(qTT);
      if (ttSnap.empty) return setTimetableData({});

      let finalMap = {};
      ttSnap.forEach(doc => {
        const data = doc.data();
        const tt = data.timetable || {};
        const schemeType = data.schemeType || "";
        const schemeValueTT = data.schemeValue || "";
        const section = data.section || "";

        Object.entries(tt).forEach(([key, value]) => {
          if (!value) return;
          const match = value.match(/\((.*?)\)/);
          const code = match ? match[1].trim() : "";
          if (subjectSet.has(code)) finalMap[key] = { subject: value, schemeType, schemeValue: schemeValueTT, section };
        });
      });

      // Marked attendance slots
     const qAttendance = query(
  collection(db, "attendance"),
  where("collegeId", "==", collegeId),
  where("departmentId", "==", departmentId),
  where("branchId", "==", branchId)
);

const attSnap = await getDocs(qAttendance);

let summaryMap = {};

attSnap.forEach(doc => {
  const data = doc.data();
  const sessions = data.sessions || {};

  Object.values(sessions).forEach(session => {
    const subjects = session.subjects || {};

    Object.entries(subjects).forEach(([subCode, sub]) => {

      // filter only this faculty (important)
      if (sub.facultyId !== faculty.id) return;

      (sub.attendance || []).forEach(entry => {
        const slot = entry.slot;
        if (!slot) return;

        if (!summaryMap[slot]) {
          summaryMap[slot] = { present: 0, absent: 0 };
        }

        if (entry.status === "present") {
          summaryMap[slot].present += 1;
        } else {
          summaryMap[slot].absent += 1;
        }
      });

    });
  });
});

setAttendanceSummary(summaryMap);

      setTimetableData(finalMap);
    } catch (err) { console.error(err); alert("Error loading timetable"); }
  };

  const handleOpenAttendance = async (day, period) => {
    const todayDate = new Date().toLocaleDateString("en-CA");
    const key = `${day}_${period}`;
    if (!timetableData[key]) return alert("No class assigned");

    // Only allow today
    const slotDayIndex = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].indexOf(day);
    const todayIndex = new Date().getDay();
    if (slotDayIndex !== todayIndex) return alert("Attendance can only be marked for today");

    try {
      setSelectedSlot(key);
setShowAttendance(true); // open immediately
setAttendanceStudents([]); // optional loader state
      const { schemeType, schemeValue, section } = timetableData[key];

      const qStudents = query(
  collection(db, "student_subject_mapping"),
  where("collegeId", "==", collegeId),
  where("departmentId", "==", departmentId),
  where("branchId", "==", branchId),
  where("schemeType", "==", schemeType),
  where("schemeValue", "==", schemeValue),
  where("section", "==", section),
  where("session", "==", "2025-26")
);

const qAttSlot = query(
  collection(db, "attendance"),
  where("collegeId", "==", collegeId),
  where("departmentId", "==", departmentId),
  where("branchId", "==", branchId),
  where("slot", "==", key),
  where("date", "==", todayDate)
);

// 🚀 parallel fetch
const [studentSnap, attSnap] = await Promise.all([
  getDocs(qStudents),
  getDocs(qAttSlot)
]);

if (studentSnap.empty) {
  setAttendanceStudents([]);
  return alert("No students found");
}

// build student list
let studentMap = new Map();
studentSnap.forEach(doc => {
  (doc.data().students || []).forEach(s => {
    studentMap.set(s.studentId, {
      studentId: s.studentId,
      studentName: s.studentName,
      present: true
    });
  });
});

let students = Array.from(studentMap.values());
const studentIds = students.map(s => s.studentId);

// 🚀 SINGLE batch (faster than loop)
let userMap = new Map();
const chunks = [];
for (let i = 0; i < studentIds.length; i += 10) {
  chunks.push(studentIds.slice(i, i + 10));
}

await Promise.all(
  chunks.map(async (chunk) => {
    const qUsers = query(
      collection(db, "users"),
      where("uid", "in", chunk),
      where("role", "==", "student")
    );
    const userSnap = await getDocs(qUsers);
    userSnap.forEach(doc => {
      const u = doc.data();
      userMap.set(u.uid, {
        rollNumber: u.rollNumber || "",
        registrationNumber: u.registrationCode || "",
        semesterOrYear: u.semesterOrYear || "",
        session: u.session || ""
      });
    });
  })
);

// merge
let finalStudents = students.map(s => ({
  ...s,
  ...(userMap.get(s.studentId) || {})
}));

// apply saved attendance
// 🔥 fetch each student's attendance doc
await Promise.all(
  finalStudents.map(async (s, i) => {
    const docId = s.rollNumber || s.registrationNumber;
    if (!docId) return;

    const ref = doc(db, "attendance", docId);
    const snap = await getDoc(ref);

    if (!snap.exists()) return;

    const data = snap.data();
    const sessions = data.sessions || {};

    // current session
    const sessionKey = s.session || "2025-26";
    const sessionObj = sessions[sessionKey];
    if (!sessionObj) return;

    const subjectText = timetableData[key]?.subject || "";
    const match = subjectText.match(/\((.*?)\)/);
    const subjectCode = match ? match[1].trim() : "";

    const subject = sessionObj.subjects?.[subjectCode];
    if (!subject) return;

    // find same date + slot
    const entry = subject.attendance.find(
      a => a.date === todayDate && a.slot === key
    );

    if (entry) {
      finalStudents[i].present = entry.status === "present";
    }
  })
);

setAttendanceStudents(finalStudents);
      setShowAttendance(true);
    } catch (err) { console.error(err); alert("Error fetching students"); }
  };

  const toggleAttendance = (index) => {
    const updated = [...attendanceStudents];
    updated[index].present = !updated[index].present;
    setAttendanceStudents(updated);
  };

const handleSaveAttendance = async () => {
  try {
    const cellData = timetableData[selectedSlot];
    const subjectText = cellData?.subject || "";

    const match = subjectText.match(/\((.*?)\)/);
    const subjectCode = match ? match[1].trim() : "";
    const subjectName = subjectText.replace(/\(.*?\)/, "").trim();

    const now = new Date();
    const todayDate = now.toISOString().split("T")[0];
    const sessionKey = attendanceStudents[0]?.session || "2025-26";

    await Promise.all(
      attendanceStudents.map(async (s) => {

        const docId = s.rollNumber || s.registrationNumber;
        const ref = doc(db, "attendance", docId);

        const snap = await getDoc(ref);

        const newEntry = {
          date: todayDate,
          slot: selectedSlot,
          status: s.present ? "present" : "absent",
          markedBy: selectedFaculty.id,
          markedByName: selectedFaculty.name,
          markedAt: now.toISOString(),
          time: now.toLocaleTimeString()
        };

        if (!snap.exists()) {
          // 🆕 CREATE
          await setDoc(ref, {
            studentId: s.studentId,
            rollNumber: s.rollNumber || "",
            registrationNumber: s.registrationNumber || "",
            studentName: s.studentName,

            collegeId,
            departmentId,
            branchId,

            sessions: {
              [sessionKey]: {
                subjects: {
                  [subjectCode]: {
                    subjectName,
                    facultyId: selectedFaculty.id,
                    facultyName: selectedFaculty.name,

                    attendance: [newEntry],
                    totalClasses: 1,
                    present: s.present ? 1 : 0,
                    absent: s.present ? 0 : 1
                  }
                }
              }
            },

            updatedAt: serverTimestamp()
          });

        } else {
          // 🔁 UPDATE
          const data = snap.data();

          let sessions = data.sessions || {};
          let sessionObj = sessions[sessionKey] || { subjects: {} };
          let subject = sessionObj.subjects?.[subjectCode];

          if (!subject) {
            // 🆕 NEW SUBJECT
            sessionObj.subjects[subjectCode] = {
              subjectName,
              facultyId: selectedFaculty.id,
              facultyName: selectedFaculty.name,

              attendance: [newEntry],
              totalClasses: 1,
              present: s.present ? 1 : 0,
              absent: s.present ? 0 : 1
            };

          } else {
            // 🔍 CHECK DUPLICATE (same date + slot)
            const index = subject.attendance.findIndex(
              a => a.date === todayDate && a.slot === selectedSlot
            );

            if (index !== -1) {
              // 🔁 UPDATE ONLY (NO NEW ENTRY)
              const old = subject.attendance[index];

              if (old.status !== newEntry.status) {
                if (newEntry.status === "present") {
                  subject.present += 1;
                  subject.absent -= 1;
                } else {
                  subject.present -= 1;
                  subject.absent += 1;
                }
              }

              subject.attendance[index] = newEntry;

            } else {
              // 🆕 ADD NEW
              subject.attendance.push(newEntry);
              subject.totalClasses += 1;

              if (s.present) subject.present += 1;
              else subject.absent += 1;
            }
          }

          sessions[sessionKey] = sessionObj;

          await updateDoc(ref, {
            sessions,
            updatedAt: serverTimestamp()
          });
        }
      })
    );

    alert("Attendance Saved");
    setShowAttendance(false);

    const present = attendanceStudents.filter(s => s.present).length;
    const absent = attendanceStudents.length - present;

    setAttendanceSummary(prev => ({
      ...prev,
      [selectedSlot]: { present, absent }
    }));

  } catch (err) {
    console.error(err);
    alert("Error saving attendance");
  }
};
  const today = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const totalPresent = attendanceStudents.filter(s => s.present).length;
const totalAbsent = attendanceStudents.length - totalPresent;

const isTimeWithinSlot = (from, to) => {
  const now = new Date();

  const [fromH, fromM] = from.split(":").map(Number);
  const [toH, toM] = to.split(":").map(Number);

  const fromTime = new Date();
  fromTime.setHours(fromH, fromM, 0, 0);

  const toTime = new Date();
  toTime.setHours(toH, toM, 0, 0);

  return now >= fromTime && now <= toTime;
};
useEffect(() => {
  document.body.style.overflow = showAttendance ? "hidden" : "auto";
}, [showAttendance]);

  return (
    <div className="container-fluid mt-3">
      <div className="card p-3">
        <h4>Faculty List</h4>
        <div className="row mb-3">
          <div className="col-md-4">
            <select className="form-control" value={collegeId} onChange={e => { setCollegeId(e.target.value); fetchDepartments(e.target.value); }}>
              <option value="">Select College</option>
              {colleges.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="col-md-4">
            <select className="form-control" value={departmentId} onChange={e => { setDepartmentId(e.target.value); fetchBranches(e.target.value); }}>
              <option value="">Select Department</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="col-md-4">
            <select className="form-control" value={branchId} onChange={e => setBranchId(e.target.value)}>
              <option value="">Select Branch</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        </div>

        <button className="btn btn-primary btn-sm" onClick={fetchFaculty}>Show Faculty List</button>
        <hr />

        <div className="row">
          {facultyList.map(f => (
            <div key={f.id} className="col-md-4 mb-3">
              <div className="card p-2">
                <strong>{f.name}</strong>
                <small>{f.email}</small>
                <small className="text-primary">Code: {f.facultyCode}</small>
                <button className="btn btn-success btn-sm mt-2" onClick={() => handleShowTimetable(f)}>Show Timetable</button>
              </div>
            </div>
          ))}
        </div>

        {selectedFaculty && !showAttendance && (
          <div className="mt-4">
            <h5>{selectedFaculty.name} - Timetable</h5>
            <table className="table table-bordered text-center">
              <thead>
                <tr>
                  <th>Day / Time</th>
                  {periods.map(p => <th key={p.period}>{p.period}<br /><small>{p.from} - {p.to}</small></th>)}
                </tr>
              </thead>
              <tbody>
                {workingDays.map(day => (
                  <tr key={day} style={{ backgroundColor: today === day ? "#e3f2fd" : "white", fontWeight: today === day ? "bold" : "normal" }}>
                    <td><strong>{day}</strong></td>
                    {periods.map(p => {
                      const key = `${day}_${p.period}`;
                      const summary = attendanceSummary[key];
const isMarked = !!summary;
                      const todayIndex = new Date().getDay();
                      const slotDayIndex = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].indexOf(day);
                      const isWithinTime = isTimeWithinSlot(p.from, p.to);
const canClick = slotDayIndex === todayIndex && isWithinTime;

                      return (
                        <td
  key={p.period}
  style={{
    cursor: canClick ? "pointer" : "not-allowed",
    backgroundColor: isMarked ? "yellow" : today === day ? "#f1f8ff" : "",
    opacity: slotDayIndex === todayIndex && !isWithinTime ? 0.6 : 1
  }}
  title={
    slotDayIndex !== todayIndex
      ? "Only today's attendance allowed"
      : !isWithinTime
      ? `Allowed between ${p.from} - ${p.to}`
      : "Click to mark attendance"
  }
  onClick={() => canClick && handleOpenAttendance(day, p.period)}
>
  {timetableData[key] ? (
    <>
      <div>{timetableData[key].subject}</div>
      <small>
        {timetableData[key].schemeType} - {timetableData[key].schemeValue} - {timetableData[key].section}
      </small>

      {summary && (
        <div className="mt-1">
          <span className="badge bg-success me-1">P: {summary.present}</span>
          <span className="badge bg-danger">A: {summary.absent}</span>
        </div>
      )}
    </>
  ) : "-"}
</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

       {showAttendance && (
<div
  className="modal fade show"
  style={{
    display: "block",
    backgroundColor: "rgba(0,0,0,0.6)",
    backdropFilter: "blur(3px)",
    WebkitBackdropFilter: "blur(3px)"
  }}
>
    <div className="modal-dialog modal-xl">
      <div className="modal-content">

        {/* HEADER */}
        <div className="modal-header">
          <h5 className="modal-title">Attendance - {selectedSlot}</h5>
          <button className="btn-close" onClick={() => setShowAttendance(false)}></button>
        </div>

        {/* SUMMARY */}
        <div className="px-3 pt-2 d-flex justify-content-end">
          <span className="badge bg-success me-2">Present: {totalPresent}</span>
          <span className="badge bg-danger">Absent: {totalAbsent}</span>
        </div>

        {/* BODY */}
        <div className="modal-body" style={{ maxHeight: "70vh", overflowY: "auto" }}>
          {attendanceStudents.length === 0 ? (
  <div className="text-center p-4">Loading students...</div>
) : (
  <table className="table table-bordered">
            <thead>
              <tr>
                <th>#</th>
                <th>Registration Number</th>
                <th>Roll Number</th>
                <th>Semester - Session</th>
                <th>Name</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {attendanceStudents.map((s, index) => (
                <tr key={s.studentId}>
                  <td>{index + 1}</td>
                  <td>{s.registrationNumber}</td>
                  <td>{s.rollNumber}</td>
                  <td>{s.semesterOrYear} - {s.session}</td>
                  <td>{s.studentName}</td>
                  <td>
                    <button
                      className={`btn btn-sm ${s.present ? "btn-success" : "btn-danger"}`}
                      onClick={() => toggleAttendance(index)}
                    >
                      {s.present ? "Present" : "Absent"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>)}
        </div>

        {/* FOOTER */}
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => setShowAttendance(false)}>
            Close
          </button>
          <button className="btn btn-primary" onClick={handleSaveAttendance}>
            Save Attendance
          </button>
        </div>

      </div>
    </div>
  </div>
)}
      </div>
    </div>
  );
};
import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import { facultyCode, roles, initAuthUser } from "../Login/AuthUser";

export const MarkAttendance = () => {

  const [authReady, setAuthReady] = useState(false);
  const [selectedFaculty, setSelectedFaculty] = useState(null);

  const [collegeId, setCollegeId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [branchId, setBranchId] = useState("");

  const [workingDays, setWorkingDays] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [timetableData, setTimetableData] = useState({});
  const [attendanceSummary, setAttendanceSummary] = useState({});

  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split("T")[0]
  );

  const [showAttendance, setShowAttendance] = useState(false);
  const [attendanceStudents, setAttendanceStudents] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState("");

  const hasRole = (role) =>
    Array.isArray(roles) ? roles.includes(role) : roles === role;

  const canMarkAttendance = () =>
    hasRole("admin") || hasRole("superAdmin") || true;

  const selectedDateObj = new Date(selectedDate);
  const todayDay = selectedDateObj.toLocaleDateString("en-US", {
    weekday: "long"
  });

  // ✅ LOAD LOGGED-IN FACULTY
  useEffect(() => {
    const load = async () => {
      await initAuthUser();

      const q = query(
        collection(db, "users"),
        where("facultyCode", "==", facultyCode)
      );

      const snap = await getDocs(q);
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const f = { id: docSnap.id, ...docSnap.data() };

        setSelectedFaculty(f);
        setCollegeId(f.collegeId);
        setDepartmentId(f.departmentId);
        setBranchId(f.branchId);

        handleShowTimetable(f, f.collegeId, f.departmentId, f.branchId);
      }

      setAuthReady(true);
    };

    load();
  }, []);

  // ✅ LOAD TIMETABLE
  const handleShowTimetable = async (faculty, cId, dId, bId) => {

    const qConfig = query(
      collection(db, "timetable_configs"),
      where("collegeId", "==", cId),
      where("departmentId", "==", dId),
      where("branchId", "==", bId)
    );

    const configSnap = await getDocs(qConfig);
    if (configSnap.empty) return;

    const config = configSnap.docs[0].data();
    setWorkingDays(config.workingDays || []);
    setPeriods(config.periods || []);

    const qMap = query(
      collection(db, "faculty_subject_mapping"),
      where("facultyCode", "==", faculty.facultyCode),
      where("isActive", "==", true)
    );

    const mapSnap = await getDocs(qMap);

    let subjectCodes = [], schemeValue = "";

    mapSnap.forEach(doc => {
      const d = doc.data();
      schemeValue = d.schemeValue;
      (d.subjects || []).forEach(s => subjectCodes.push(s.subjectCode));
    });

    const subjectSet = new Set(subjectCodes);

    const qTT = query(
      collection(db, "timetables"),
      where("collegeId", "==", cId),
      where("departmentId", "==", dId),
      where("branchId", "==", bId),
      where("schemeValue", "==", schemeValue)
    );

    const ttSnap = await getDocs(qTT);

    let finalMap = {};
    ttSnap.forEach(doc => {
      const data = doc.data();
      const tt = data.timetable || {};

      Object.entries(tt).forEach(([key, value]) => {
        if (!value) return;
        const code = value.match(/\((.*?)\)/)?.[1];
        if (subjectSet.has(code)) {
          finalMap[key] = {
            subject: value,
            schemeType: data.schemeType,
            schemeValue: data.schemeValue,
            section: data.section
          };
        }
      });
    });

    setTimetableData(finalMap);
  };

  // ✅ OPEN ATTENDANCE (FIXED)
  const handleOpenAttendance = async (day, period) => {

    const actualToday = new Date().toISOString().split("T")[0];
    if (selectedDate !== actualToday) {
      return alert("Only today allowed");
    }

    const key = `${day}_${period}`;
    if (!timetableData[key]) return;

    setSelectedSlot(key);
    setShowAttendance(true);
    setAttendanceStudents([]);

    const { schemeType, schemeValue, section } = timetableData[key];

    const qStudents = query(
      collection(db, "student_subject_mapping"),
      where("collegeId", "==", collegeId),
      where("departmentId", "==", departmentId),
      where("branchId", "==", branchId),
      where("schemeType", "==", schemeType),
      where("schemeValue", "==", schemeValue),
      where("section", "==", section)
    );

    const snap = await getDocs(qStudents);

    let students = [];
    snap.forEach(doc => {
      (doc.data().students || []).forEach(s => {
        students.push({
          ...s,
          present: true
        });
      });
    });

    setAttendanceStudents(students);
  };

  const toggleAttendance = (i) => {
    const arr = [...attendanceStudents];
    arr[i].present = !arr[i].present;
    setAttendanceStudents(arr);
  };

  const handleSaveAttendance = async () => {
    const today = new Date().toISOString().split("T")[0];

    await Promise.all(
      attendanceStudents.map(async (s) => {

        const ref = doc(db, "attendance", s.studentId);

        const entry = {
          date: today,
          slot: selectedSlot,
          status: s.present ? "present" : "absent"
        };

        await setDoc(ref, { entry }, { merge: true });
      })
    );

    alert("Saved");
    setShowAttendance(false);
  };

  const isTimeWithinSlot = (from, to) => {
    const now = new Date();
    const [fh, fm] = from.split(":").map(Number);
    const [th, tm] = to.split(":").map(Number);

    const f = new Date(); f.setHours(fh, fm);
    const t = new Date(); t.setHours(th, tm);

    return now >= f && now <= t;
  };

  if (!authReady) return <div>Loading...</div>;

  return (
    <div className="container mt-3">

      {/* HEADER */}
      <div className="d-flex justify-content-between mb-3">
        <div>
          <h5>{todayDay}</h5>
          <small>{selectedDate}</small>
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={e => setSelectedDate(e.target.value)}
        />
      </div>

      {/* TIMETABLE */}
      <table className="table table-bordered text-center">
        <thead>
          <tr>
            <th>Day</th>
            {periods.map(p => (
              <th key={p.period}>
                {p.period}<br />
                <small>{p.from}-{p.to}</small>
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {workingDays.filter(d => d === todayDay).map(day => (
            <tr key={day}>
              <td><b>{day}</b></td>

              {periods.map(p => {
                const key = `${day}_${p.period}`;
                const canClick =
                  selectedDate === new Date().toISOString().split("T")[0] &&
                  isTimeWithinSlot(p.from, p.to);

                return (
                  <td
                    key={p.period}
                    onClick={() => canClick && handleOpenAttendance(day, p.period)}
                    style={{ cursor: canClick ? "pointer" : "not-allowed" }}
                  >
                    {timetableData[key]?.subject || "-"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* MODAL */}
      {showAttendance && (
        <div className="modal show" style={{ display: "block", background: "#0008" }}>
          <div className="modal-dialog">
            <div className="modal-content p-3">

              <h5>Attendance</h5>

              {attendanceStudents.map((s, i) => (
                <div key={i} className="d-flex justify-content-between mb-2">
                  <span>{s.studentName}</span>
                  <button
                    className={`btn btn-sm ${s.present ? "btn-success" : "btn-danger"}`}
                    onClick={() => toggleAttendance(i)}
                  >
                    {s.present ? "Present" : "Absent"}
                  </button>
                </div>
              ))}

              <div className="mt-3">
                <button className="btn btn-primary" onClick={handleSaveAttendance}>
                  Save
                </button>
                <button className="btn btn-secondary ms-2" onClick={() => setShowAttendance(false)}>
                  Close
                </button>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
};
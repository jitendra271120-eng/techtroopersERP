import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc
} from "firebase/firestore";
import { db } from "../firebase/firebase";
import * as XLSX from "xlsx";

const AdminCOPOAttainment = () => {

  const [colleges, setColleges] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [allBranches, setAllBranches] = useState([]);

  const [departments, setDepartments] = useState([]);
  const [branches, setBranches] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sections, setSections] = useState([]);

  const [schemeType, setSchemeType] = useState("");
  const [schemeValues, setSchemeValues] = useState([]);

  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);

  const [loadingStudents, setLoadingStudents] = useState(false);

  const [coAttainment, setCoAttainment] = useState([]);
  const [poAttainment, setPoAttainment] = useState([]);

  const [form, setForm] = useState({
    collegeId: "",
    departmentId: "",
    branchId: "",
    session: "",
    schemeValue: "",
    section: "",
    subjectCode: ""
  });

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {

    const collegeSnap = await getDocs(collection(db, "colleges"));
    const deptSnap = await getDocs(collection(db, "departments"));
    const branchSnap = await getDocs(collection(db, "branches"));

    setColleges(collegeSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    setAllDepartments(deptSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    setAllBranches(branchSnap.docs.map(d => ({ id: d.id, ...d.data() })));

  };

  const handleChange = async (e) => {

    const { name, value } = e.target;

    const updatedForm = { ...form, [name]: value };
    setForm(updatedForm);

    if (name === "collegeId") {

      setDepartments(allDepartments.filter(d => d.collegeId === value));
      setBranches([]);
      setSessions([]);
      setSections([]);
      setSchemeValues([]);
      setSubjects([]);

    }

    if (name === "departmentId") {

      const dept = allDepartments.find(d => d.id === value);

      setBranches(allBranches.filter(b => b.departmentId === value));
      setSchemeType(dept?.schemeType || "");
      setSchemeValues(dept?.schemeValues || []);

    }

    if (name === "branchId") {

      const q = query(
        collection(db, "sessions"),
        where("branchId", "==", value)
      );

      const snap = await getDocs(q);

      const sessionDocs = snap.docs.map(d => d.data());

      setSessions(sessionDocs.map(d => d.session));
      setSections(sessionDocs[0]?.sections || []);

    }

    if (name === "schemeValue" || name === "session") {

      loadSubjects(updatedForm);

    }

  };

  const loadSubjects = async (updatedForm) => {

    if (
      !updatedForm.branchId ||
      !updatedForm.session ||
      !updatedForm.schemeValue
    ) {
      setSubjects([]);
      return;
    }

    const q = query(
      collection(db, "exam_schedules"),
      where("branchId", "==", updatedForm.branchId),
      where("session", "==", updatedForm.session),
      where("schemeValue", "==", updatedForm.schemeValue)
    );

    const snap = await getDocs(q);

    let scheduledSubjects = [];

    snap.docs.forEach(docSnap => {

      const data = docSnap.data();

      data.subjects?.forEach(sub => {

        scheduledSubjects.push({
          subjectCode: sub.subjectCode,
          subjectName: sub.subjectName
        });

      });

    });

    setSubjects(scheduledSubjects);

  };

  const loadStudents = async () => {

    if (
      !form.collegeId ||
      !form.departmentId ||
      !form.branchId ||
      !form.session ||
      !form.schemeValue ||
      !form.section ||
      !form.subjectCode
    ) {
      alert("Select all filters");
      return;
    }

    setLoadingStudents(true);

    const q = query(
      collection(db, "users"),
      where("role", "==", "student"),
      where("collegeId", "==", form.collegeId),
      where("departmentId", "==", form.departmentId),
      where("branchId", "==", form.branchId),
      where("session", "==", form.session),
      where("semesterOrYear", "==", form.schemeValue),
      where("section", "==", form.section),
      where("status", "==", "active")
    );

    const snap = await getDocs(q);

    const list = snap.docs.map(d => ({
      studentId: d.id,
      studentName: d.data().name,
      registrationNumber: d.data().registrationCode,
      semester: d.data().semesterOrYear
    }));

    setStudents(list);

    setLoadingStudents(false);

  };

  const generateCOPO = async () => {

    if (!students.length) {
      alert("Load students first");
      return;
    }

    const coMarks = [0,0,0,0];
    const coTotal = [0,0,0,0];

    for (const student of students) {

      const docRef = doc(db, "exam_attendance", student.registrationNumber);

      const snap = await getDoc(docRef);

      if (!snap.exists()) continue;

      const data = snap.data();

      const semesterData = data?.semesters?.[student.semester];

      const subjectData =
        semesterData?.subjects?.[form.subjectCode];

      if (!subjectData) continue;

      Object.values(subjectData).forEach(exam => {

        if (exam?.obtainedMarks != null) {

          const mark = Number(exam.obtainedMarks);
          const total = Number(exam.totalMarks);

          coMarks[0] += mark;
          coTotal[0] += total;

        }

      });

    }

    const coResult = coMarks.map((m,i)=>{

      const percent = coTotal[i] ? (m/coTotal[i])*100 : 0;

      return {
        co:`CO${i+1}`,
        attainment:percent.toFixed(2)
      };

    });

    setCoAttainment(coResult);

    const poResult = [];

    for(let i=1;i<=12;i++){

      const avg =
        coResult.reduce((a,b)=>a+Number(b.attainment),0)
        / coResult.length;

      poResult.push({
        po:`PO${i}`,
        attainment:avg.toFixed(2)
      });

    }

    setPoAttainment(poResult);

  };

  const exportExcel = () => {

    const wsData = [
      ["CO Attainment"],
      ["CO","Attainment %"]
    ];

    coAttainment.forEach(c=>{
      wsData.push([c.co,c.attainment]);
    });

    wsData.push([]);
    wsData.push(["PO Attainment"]);
    wsData.push(["PO","Attainment %"]);

    poAttainment.forEach(p=>{
      wsData.push([p.po,p.attainment]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "COPO");

    XLSX.writeFile(wb,"CO_PO_Attainment.xlsx");

  };

  return (
    <div className="container-fluid p-4 bg-light min-vh-100">

      <div className="card shadow-sm mb-4">

        <div className="card-header bg-dark text-white">
          <h5>Admin CO / PO Attainment</h5>
        </div>

        <div className="card-body">

          <div className="row">

            <div className="col-md-2 mb-3">
              <select name="collegeId" onChange={handleChange} className="form-control">
                <option value="">College</option>
                {colleges.map(c=>(
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <select name="departmentId" onChange={handleChange} className="form-control">
                <option value="">Department</option>
                {departments.map(d=>(
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <select name="branchId" onChange={handleChange} className="form-control">
                <option value="">Branch</option>
                {branches.map(b=>(
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <select name="session" onChange={handleChange} className="form-control">
                <option value="">Session</option>
                {sessions.map(s=>(
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <select name="schemeValue" onChange={handleChange} className="form-control">
                <option value="">
                  {schemeType==="year"?"Year":"Semester"}
                </option>

                {schemeValues.map(v=>(
                  <option key={v} value={v}>
                    {schemeType==="year"?`Year ${v}`:`Sem ${v}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <select name="section" onChange={handleChange} className="form-control">
                <option value="">Section</option>
                {sections.map(s=>(
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="col-md-3 mb-3">
              <select name="subjectCode" onChange={handleChange} className="form-control">
                <option value="">Subject</option>
                {subjects.map((s,i)=>(
                  <option key={i} value={s.subjectCode}>
                    {s.subjectCode} - {s.subjectName}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-2 mb-3">
              <button className="btn btn-primary w-100" onClick={loadStudents}>
                Load Students
              </button>
            </div>

            <div className="col-md-2 mb-3">
              <button className="btn btn-success w-100" onClick={generateCOPO}>
                Generate CO/PO
              </button>
            </div>

          </div>

        </div>
      </div>

      {coAttainment.length>0 && (

        <div className="card shadow-sm">

          <div className="card-header bg-info text-white d-flex justify-content-between">
            <h6>CO / PO Attainment</h6>
            <button className="btn btn-light btn-sm" onClick={exportExcel}>
              Export Excel
            </button>
          </div>

          <div className="card-body row">

            <div className="col-md-6">

              <h6>CO Attainment</h6>

              <table className="table table-bordered">

                <thead>
                  <tr>
                    <th>CO</th>
                    <th>Attainment %</th>
                  </tr>
                </thead>

                <tbody>
                  {coAttainment.map((c,i)=>(
                    <tr key={i}>
                      <td>{c.co}</td>
                      <td>{c.attainment}</td>
                    </tr>
                  ))}
                </tbody>

              </table>

            </div>

            <div className="col-md-6">

              <h6>PO Attainment</h6>

              <table className="table table-bordered">

                <thead>
                  <tr>
                    <th>PO</th>
                    <th>Attainment %</th>
                  </tr>
                </thead>

                <tbody>
                  {poAttainment.map((p,i)=>(
                    <tr key={i}>
                      <td>{p.po}</td>
                      <td>{p.attainment}</td>
                    </tr>
                  ))}
                </tbody>

              </table>

            </div>

          </div>

        </div>

      )}

    </div>
  );
};

export default AdminCOPOAttainment;
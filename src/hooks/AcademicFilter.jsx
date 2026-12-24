import React from "react";

const AcademicFilter = ({
  filters,
  colleges,
  departments,
  branches,
  sessions,
  schemeValues,

  onCollegeChange,
  onDepartmentChange,
  onBranchChange,
  onChange
}) => {
  return (
    <>
      <div className="col-md-12 mb-2">
        <select className="form-control"
          value={filters.collegeId}
          onChange={(e) => onCollegeChange(e.target.value)}
          required>
          <option value="">Select College</option>
          {colleges.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="col-md-12 mb-2">
        <select className="form-control"
          value={filters.departmentId}
          onChange={(e) => onDepartmentChange(e.target.value)}
          required>
          <option value="">Select Department</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      <div className="col-md-12 mb-2">
        <select className="form-control"
          value={filters.branchId}
          onChange={(e) => onBranchChange(e.target.value)}
          required>
          <option value="">Select Branch</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>

      <div className="col-md-12 mb-2">
        <select className="form-control"
          name="session"
          value={filters.session}
          onChange={onChange}
          required>
          <option value="">Select Session</option>
          {sessions.map((s, i) => <option key={i}>{s}</option>)}
        </select>
      </div>

      <div className="col-md-12 mb-2">
        <select className="form-control"
          name="schemeValue"
          value={filters.schemeValue}
          onChange={onChange}
          required>
          <option value="">Select Semester</option>
          {schemeValues.map((v, i) => <option key={i}>{v}</option>)}
        </select>
      </div>
    </>
  );
};

export default AcademicFilter;
import React from 'react'
import LogoutButton from '../Login/LogoutButton'
import { NavLink, Outlet } from 'react-router-dom'
import AdminNavbar from '../Navigation.jsx/AdminNavbar'

const StudentDashboard = () => {
  return (
    <div>
      <AdminNavbar />
      Welcome Student
    </div>
  )
}

export default StudentDashboard

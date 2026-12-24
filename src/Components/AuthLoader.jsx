// AuthLoader.jsx
import React from "react";
import "./authLoader.css";

const AuthLoader = () => {
  return (
    <div className="auth-loader-wrapper">
      <div className="auth-spinner"></div>
      <p>Loading session...</p>
    </div>
  );
};

export default AuthLoader;
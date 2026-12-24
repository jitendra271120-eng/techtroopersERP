import { signOut } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import { auth } from "../firebase/firebase";

const LogoutButton = () => {
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      // 🔐 Firebase logout
      await signOut(auth);

      // 🧹 Clear ERP session
      localStorage.removeItem("role");

      // 🚀 Redirect to home page
      navigate("/", { replace: true });
    } catch (error) {
      alert("Logout failed");
      console.error(error);
    }
  };

  return (
    <button
      className="btn btn-danger"
      onClick={handleLogout}
    >
      Logout
    </button>
  );
};

export default LogoutButton;

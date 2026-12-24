// roleRoutes.js
import { getFirestore, collection, getDocs } from "firebase/firestore";
import { db } from "../firebase/firebase"; // your Firebase config

export const roleRoutes = async () => {
  const routes = {};
  try {
    const snapshot = await getDocs(collection(db, "role_master"));
    snapshot.forEach((doc) => {
      const data = doc.data();
      if (data.status === "active" && data.value) {
        routes[data.value] = data.path ? data.path : `/${data.value}`;
      }
    });
    return routes;
  } catch (error) {
    console.error("Error fetching roles:", error);
    return {};
  }
};





// export const roleRoutes = {
//   faculty: "/faculty",
//   student: "/student",
//   superAdmin: "/superAdmin",
//   academic_admin: "/academic",
//   admin: "/admin",
//   hr_admin: "/hr",
//   sports_admin: "/sports",
//   library_admin: "/library",
//   accounts_admin: "/accounts"
// };

import { getAuth, onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebase";

// ✅ GLOBAL CACHE
export let uid = null;
export let email = null;
export let facultyCode = null;
export let roles = [];
export let role = ""; // ✅ for single-role systems

// ✅ NEW (IMPORTANT)
export let collegeId = "";
export let departmentId = "";
export let branchId = "";
export let name = "";

// ================= INIT =================

let isInitialized = false;
let initPromise = null;

export const initAuthUser = () => {
  if (initPromise) return initPromise;

  initPromise = new Promise((resolve) => {
    const auth = getAuth();

    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        // RESET ALL
        uid = null;
        email = null;
        facultyCode = null;
        roles = [];
        role = "";
        collegeId = "";
        departmentId = "";
        branchId = "";
        name = "";

        isInitialized = true;
        resolve();
        return;
      }

      uid = user.uid;
      email = user.email;

      try {
        const ref = doc(db, "users", user.uid);
        const snap = await getDoc(ref);

        if (snap.exists()) {
          const data = snap.data();

          facultyCode = data.facultyCode || null;

          // ✅ HANDLE BOTH role & roles
          role = data.role || "";
          roles = data.roles || (data.role ? [data.role] : []);

          // ✅ NEW FIELDS
          collegeId = data.collegeId || "";
          departmentId = data.departmentId || "";
          branchId = data.branchId || "";
          name = data.name || "";

        } else {
          facultyCode = null;
          roles = [];
          role = "";
          collegeId = "";
          departmentId = "";
          branchId = "";
          name = "";
        }

      } catch (err) {
        console.error("Auth fetch error:", err);
      }

      isInitialized = true;
      resolve();
    });
  });

  return initPromise;
};

// ================= HELPERS =================

export const isAuthReady = () => isInitialized;

export const hasRole = (r) => {
  if (!roles) return false;

  const list = Array.isArray(roles) ? roles : [roles];
  return list.map(x => String(x).toLowerCase()).includes(r.toLowerCase());
};
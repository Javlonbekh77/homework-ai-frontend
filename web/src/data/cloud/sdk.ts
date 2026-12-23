import { firebaseConfig, EMULATOR } from "./config";

/**
 * Firebase SDK faqat bulut rejimida va birinchi kerak bo'lganda yuklanadi
 * (mock rejimda sayt hajmi oshmaydi).
 */
async function load() {
  const [{ initializeApp }, authMod, fs] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/firestore"),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
  if (EMULATOR) {
    authMod.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    fs.connectFirestoreEmulator(db, "127.0.0.1", 8085);
  }
  return { app, auth, db, authMod, fs };
}

let ready: ReturnType<typeof load> | null = null;
export function sdk() {
  return (ready ??= load());
}
export type Sdk = Awaited<ReturnType<typeof load>>;

import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Fonts (Inter Variable + Plus Jakarta Sans Variable, latin subset) are declared
// via @font-face at the top of index.css — no other font packages are loaded.
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);

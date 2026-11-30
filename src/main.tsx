import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Fonts (Fraunces, Hanken Grotesk, JetBrains Mono; variable, latin subset) are declared
// via @font-face at the top of index.css. No other font packages are loaded.
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);

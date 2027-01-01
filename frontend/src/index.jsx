import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@/index.css";
import axios from "axios";
import { Broken } from "@/components/Broken";
import { watch } from "@/cad/journal";
import { setLang, startLang, useLang } from "@/i18n";

// The language comes first: names given while the program loads are in it already. Another one draws everything anew.
const Root = ({ App }) => { const l = useLang(); return <Broken key={l}><App /></Broken>; };
watch(axios);
const root = ReactDOM.createRoot(document.getElementById("root"));
setLang(startLang()).catch(() => {}).then(() => process.env.REACT_APP_DEVICE && import("@/device/engine").then(() => import("@/device/shell"))).then(() => import("@/App")).then(({ default: App }) => root.render(
  <React.StrictMode>
    <Root App={App} />
  </React.StrictMode>,
));

import { Outlet } from "react-router-dom";
import Navbar from "./Navbar.jsx";

export default function Layout() {
  return <div className="roadmap-app"><Navbar /><Outlet /></div>;
}

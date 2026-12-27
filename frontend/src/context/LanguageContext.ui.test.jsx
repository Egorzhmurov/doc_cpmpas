import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import Navbar from "../components/Navbar.jsx";
import Header from "../components/Header.jsx";
import Login from "../pages/Login.jsx";
import { LanguageProvider, useLanguage } from "./LanguageContext.jsx";

vi.mock("./AuthContext.jsx", () => ({
  useAuth: () => ({ user: null, logout: vi.fn(), login: vi.fn() }),
}));

afterEach(() => { cleanup(); localStorage.clear(); });

function AnalyzerHeader() {
  const { language, setLanguage, t } = useLanguage();
  return <Header language={language} t={t} onLanguageChange={(event) => setLanguage(event.target.value)} />;
}

function AppForTest() {
  return <LanguageProvider><MemoryRouter initialEntries={["/login"]}><Navbar /><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/analyzer" element={<AnalyzerHeader />} />
  </Routes></MemoryRouter></LanguageProvider>;
}

it("switches the whole interface, synchronizes analyzer controls and remembers the selection", () => {
  localStorage.setItem("doccompass.language", "en");
  const { unmount } = render(<AppForTest />);
  fireEvent.change(screen.getByLabelText("Language"), { target: { value: "uk" } });
  expect(screen.getByRole("heading", { name: "Увійти до облікового запису" })).toBeTruthy();
  expect(document.documentElement.lang).toBe("uk");
  fireEvent.click(screen.getByRole("link", { name: "Аналізатор документації" }));
  const selectors = screen.getAllByLabelText("Мова");
  expect(selectors.map((select) => select.value)).toEqual(["uk", "uk"]);
  expect(selectors.map((select) => Array.from(select.options, (option) => option.value))).toEqual([["uk", "en"], ["uk", "en"]]);
  fireEvent.change(selectors[1], { target: { value: "en" } });
  expect(screen.getAllByLabelText("Language").map((select) => select.value)).toEqual(["en", "en"]);
  expect(localStorage.getItem("doccompass.language")).toBe("en");
  unmount();
  render(<AppForTest />);
  expect(screen.getByRole("heading", { name: "Log in to your account" })).toBeTruthy();
});

it("migrates a previously saved Russian interface to Ukrainian", () => {
  localStorage.setItem("doccompass.language", "ru");
  render(<AppForTest />);
  expect(screen.getByRole("heading", { name: "Увійти до облікового запису" })).toBeTruthy();
  expect(localStorage.getItem("doccompass.language")).toBe("uk");
});

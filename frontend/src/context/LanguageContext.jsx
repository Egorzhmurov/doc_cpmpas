import { createContext, useContext, useEffect, useState } from "react";
import { languageKey, messages, resolveLanguage } from "../lenguages/index.js";
import { siteMessages } from "../lenguages/site.js";

const LanguageContext = createContext(null);

function initialLanguage() {
  let saved;
  try { saved = localStorage.getItem(languageKey); }
  catch (error) { console.warn("Language preference could not be read.", error); }
  return resolveLanguage(saved, navigator.language);
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(languageKey, language); }
    catch (error) { console.warn("Language preference could not be saved.", error); }
  }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  const [fallbackLanguage, setFallbackLanguage] = useState(initialLanguage);
  const { language, setLanguage } = context || { language: fallbackLanguage, setLanguage: setFallbackLanguage };
  return { language, setLanguage, t: messages[language], site: siteMessages[language] };
}

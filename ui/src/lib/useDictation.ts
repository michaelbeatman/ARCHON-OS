import { useCallback, useEffect, useRef, useState } from "react";

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
};

/** Diktat über die Spracherkennung des Browsers. */
export function useDictation(body: string, onText: (text: string) => void, onHint: (hint: string) => void) {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const toggle = useCallback(() => {
    if (active) {
      recognitionRef.current?.stop();
      return;
    }
    const win = window as SpeechWindow;
    const Recognition = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Recognition) {
      onHint("Diktat geht nur in Chrome oder Edge.");
      return;
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "de-DE";
    const before = body.trim() ? `${body.trim()} ` : "";
    recognition.onresult = (event) => {
      // Immer alle Teile zusammensetzen, sonst geht nach einer Sprechpause der Anfang verloren.
      onText(before + Array.from(event.results, (part) => part[0].transcript).join(""));
    };
    recognition.onerror = () => {
      setActive(false);
      onHint("Das Mikrofon ist nicht verfügbar.");
    };
    recognition.onend = () => setActive(false);
    recognitionRef.current = recognition;
    onHint("");
    setActive(true);
    recognition.start();
  }, [active, body, onHint, onText]);

  return { active, toggle };
}


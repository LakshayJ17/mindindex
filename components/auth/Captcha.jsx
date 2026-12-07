"use client";

import { useEffect, useRef } from "react";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loader;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      loader = undefined;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  });
  return loader;
}

/**
 * Cloudflare Turnstile. Adds a hidden `captchaToken` field to the surrounding
 * form. Tokens work once, so change `resetKey` after every submission.
 */
export default function Captcha({ siteKey, resetKey }) {
  const container = useRef(null);
  const widget = useRef(null);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !container.current) return;
        // render returns the widget id, or undefined if it failed.
        widget.current =
          turnstile.render(container.current, {
            sitekey: siteKey,
            theme: "dark",
            size: "flexible",
            "response-field-name": "captchaToken",
          }) ?? null;
      })
      .catch((err) => console.error(err));
    return () => {
      cancelled = true;
      if (widget.current !== null) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey && widget.current !== null) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  return <div ref={container} className="min-h-[65px]" />;
}

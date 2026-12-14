"use client";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useState } from "react";
export default function Password() {
  const [show, toggle] = useState(false);
  return (
    <div>
      <label htmlFor="password">Password</label>
      <div className="field">
        <LockKeyhole />
        <input
          id="password"
          placeholder="Enter your password"
          name="password"
          type={show ? "text" : "password"}
          required
          autoComplete="current-password"
        />
        <button
          type="button"
          aria-label={show ? "Hide characters" : "Show characters"}
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}

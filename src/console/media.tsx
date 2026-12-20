"use client";
import { useEffect, useState } from "react";
import { mediaLink, checkAsset } from "./videoActions";
export const demoClip = "/alpine-demo.webm";
function local(key: string, file?: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("jmd-demo-media", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("media");
    request.onerror = () => reject(Error("Browser storage unavailable"));
    request.onsuccess = () => {
      const db = request.result,
        transaction = db.transaction("media", file ? "readwrite" : "readonly"),
        store = transaction.objectStore("media");
      const operation = file ? store.put(file, key) : store.get(key);
      transaction.oncomplete = () => {
        db.close();
        if (file || operation.result) resolve(file || operation.result);
        else reject(Error("Missing local media"));
      };
      transaction.onabort = () => reject(Error("Storage full"));
    };
  });
}
export async function put(unit: string, file: Blob, extension: string) {
  const key = crypto.randomUUID() + "." + extension;
  if (unit === "owner") await local(key, file);
  else {
    const url = await mediaLink(key, true);
    const response = await fetch(url, {
      method: "PUT",
      body: file,
      headers: {
        "Content-Type":
          extension === "wav" ? "audio/wav" : file.type.split(";")[0],
      },
      credentials: "omit",
      redirect: "error",
    });
    if (!response.ok || !(await checkAsset(key))) throw Error("Media rejected");
  }
  return key;
}
export async function read(unit: string, key: string) {
  return unit === "owner"
    ? URL.createObjectURL(await local(key))
    : await mediaLink(key);
}
export function useAsset(unit: string, key: string) {
  const [value, set] = useState({ key: "", url: "" });
  useEffect(() => {
    let active = true,
      asset = "";
    if (key)
      read(unit, key)
        .then((u) => {
          asset = u;
          if (active) set({ key, url: u });
          else URL.revokeObjectURL(u);
        })
        .catch(() => {
          if (active) set({ key, url: "error" });
        });
    return () => {
      active = false;
      URL.revokeObjectURL(asset);
    };
  }, [key, unit]);
  return key && key === value.key ? value.url : "";
}
export function AssetPreview({ unit, asset }: { unit: string; asset: string }) {
  const url = useAsset(unit, asset);
  const [error, fail] = useState(false);
  return url === "error" ? (
    <p>Media unavailable. Reopen on the original device or refresh the link.</p>
  ) : url ? (
    <>
      <video src={url} controls playsInline />
      {unit === "owner" ? (
        <a href={url} download="JMD-Vacations.mp4">
          Download MP4
        </a>
      ) : (
        <button
          className="secondary"
          type="button"
          onClick={async () => {
            try {
              fail(false);
              const link = document.createElement("a");
              link.href = await mediaLink(asset, false, true);
              link.download = "JMD-Vacations.mp4";
              link.click();
            } catch {
              fail(true);
            }
          }}
        >
          Download MP4
        </button>
      )}
      {error && (
        <p role="alert">
          Download unavailable. Check your connection and retry.
        </p>
      )}
    </>
  ) : (
    <p>Loading media…</p>
  );
}

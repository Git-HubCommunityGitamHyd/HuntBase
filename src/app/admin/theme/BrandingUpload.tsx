import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { assetUrl, imageTypes, maxImageBytes, type AssetType } from "@/lib/branding";

export function BrandingUpload({ owner, kind, saved, onPreview, onSaved }: {
  owner?: string;
  kind: AssetType;
  saved: string | null;
  onPreview: (url: string | null) => void;
  onSaved: (url: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const label = kind === "logo" ? "Logo" : "Banner";

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function clear() {
    if (input.current) input.current.value = "";
    setFile(undefined);
    setPreview(undefined);
    onPreview(null);
    setError("");
    setSuccess(false);
  }

  function select(next?: File) {
    clear();
    if (!next) return;
    if (!next.size || next.size > maxImageBytes || !imageTypes.includes(next.type)) {
      setError("Select a non-empty PNG, JPEG or WebP up to 5 MiB.");
      return;
    }
    const url = URL.createObjectURL(next);
    setFile(next);
    setPreview(url);
    onPreview(url);
  }

  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    if (owner) form.set("organization_id",owner);
    form.set("asset_type", kind);
    form.set("file", file);
    try {
      const response = await fetch("/api/admin/upload-asset", { method: "POST", body: form });
      const data = await response.json().catch(() => null);
      const url = assetUrl(data?.publicUrl);
      if (!response.ok || !data?.success || !url) {
        setError(data?.message || "Upload failed. Please try again.");
        return;
      }
      clear();
      onSaved(url);
      setSuccess(true);
    } catch {
      setError("Could not confirm the upload. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" aria-label={label} className="hidden" ref={input}
          accept={imageTypes.join(",")} disabled={busy} onChange={e => select(e.target.files?.[0])} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {saved ? "Replace" : "Choose"} {kind}
        </Button>
        {saved && <Button type="button" variant="outline" disabled={busy} onClick={async () => {
          if (!confirm("Remove the published " + kind + "?")) return;
          setBusy(true);
          try {
            const res = await fetch("/api/admin/upload-asset",{method:"DELETE",headers:{"Content-Type":"application/json"},
              body:JSON.stringify({asset_type:kind,organization_id:owner})});
            if (!res.ok) throw new Error();
            clear();
            onSaved(null);
          } catch { setError("Could not remove image. Retry."); }
          finally { setBusy(false); }
        }}>Remove {kind}</Button>}
        {file && <>
          <Button type="button" disabled={busy} onClick={upload}>{busy ? "Uploading…" : "Upload " + kind}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={clear}>Cancel</Button>
        </>}
      </div>
      <p role="status" className="break-all text-xs text-zinc-400">
        {file ? "Preview only · " + file.name : success ? label + " uploaded" : saved ? label + " saved" : "No " + kind}
      </p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}

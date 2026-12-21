import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ImagePlus } from "lucide-react";

interface TreePhotoCaptureProps {
  label: string;
  cue: string;
  required: boolean;
  index: number;
  previewUrl?: string | undefined;
  onFile: (file: File) => void;
  onClear?: (() => void) | undefined;
}

function guideCopy(label: string): { title: string; hint: string } {
  const lower = label.toLowerCase();
  if (lower.includes("leaf")) {
    return {
      title: "Fill the frame with one leaf",
      hint: "Hold the leaf flat, use daylight, and keep the edges inside the outline.",
    };
  }
  if (lower.includes("bark") || lower.includes("trunk")) {
    return {
      title: "Frame the bark at chest height",
      hint: "Stand close enough to see cracks, holes, or sap on the trunk.",
    };
  }
  if (lower.includes("whole") || lower.includes("crown")) {
    return {
      title: "Fit the whole crown in view",
      hint: "Step back until the canopy and upper trunk are both visible.",
    };
  }
  return {
    title: "Centre the subject in the frame",
    hint: "Keep the camera steady and use even daylight.",
  };
}

export function TreePhotoCapture({
  label,
  cue,
  required,
  index,
  previewUrl,
  onFile,
  onClear,
}: TreePhotoCaptureProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pendingFileRef = useRef<File | null>(null);
  const pendingUrlRef = useRef<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const guide = guideCopy(label);
  const reviewing = pendingUrl !== null;

  useEffect(() => {
    return () => {
      stopCamera();
      clearPending();
    };
  }, []);

  useEffect(() => {
    if (!cameraOpen || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play();
  }, [cameraOpen]);

  useEffect(() => {
    if (!cameraOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [cameraOpen]);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  async function openCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      cameraInputRef.current?.click();
    }
  }

  function clearPending() {
    if (pendingUrlRef.current) {
      URL.revokeObjectURL(pendingUrlRef.current);
      pendingUrlRef.current = null;
    }
    pendingFileRef.current = null;
    setPendingUrl(null);
  }

  function closeCamera() {
    clearPending();
    stopCamera();
    setCameraOpen(false);
    setCameraError(null);
  }

  function discardPending() {
    clearPending();
    setCameraError(null);
  }

  function keepPending() {
    const file = pendingFileRef.current;
    if (!file) return;
    onFile(file);
    closeCamera();
  }

  async function captureFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setCameraError("Camera is not ready yet. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCameraError("Could not capture a photo from the camera.");
      return;
    }
    ctx.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    if (!blob) {
      setCameraError("Could not capture a photo from the camera.");
      return;
    }
    clearPending();
    const file = new File([blob], `${label.replace(/\s+/g, "-").toLowerCase()}.jpg`, {
      type: "image/jpeg",
    });
    const url = URL.createObjectURL(blob);
    pendingFileRef.current = file;
    pendingUrlRef.current = url;
    setPendingUrl(url);
    setCameraError(null);
  }

  return (
    <div className="group relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-md border bg-card p-4 shadow-xs">
      {previewUrl ? (
        <img src={previewUrl} alt={label} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span
          className="absolute inset-6 flex items-center justify-center rounded-xs border border-dashed border-foreground/20 text-xs text-muted-foreground/50"
          aria-hidden="true"
        >
          Take or upload a photo
        </span>
      )}

      <div className="relative space-y-2 rounded-xs bg-card/92 px-3 py-2 backdrop-blur-md">
        <span className="eyebrow block text-muted-foreground">
          0{index + 1} ·{" "}
          {required ? <span className="font-semibold text-primary">Required</span> : "Optional"}
        </span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{cue}</span>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => void openCamera()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
          >
            <Camera className="h-3.5 w-3.5" />
            {previewUrl ? "Retake" : "Take photo"}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Upload
          </button>
          {previewUrl && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium"
            >
              Discard
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/*"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
      />

      {cameraOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex flex-col bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${reviewing ? "invisible" : ""}`}
            />
            {reviewing && (
              <img
                src={pendingUrl}
                alt={`Preview of ${label}`}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            {!reviewing && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
                <div className="h-[58%] w-[78%] max-w-xl rounded-[40%] border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
            )}
            <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent p-5 text-white">
              <p className="text-sm font-semibold">
                {reviewing ? "Review this photo" : guide.title}
              </p>
              <p className="mt-1 text-xs text-white/80">
                {reviewing ? "Cancel discards this shot so you can take a new one." : guide.hint}
              </p>
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-black/70 p-4">
              <button
                type="button"
                onClick={reviewing ? discardPending : closeCamera}
                className="rounded-sm border border-white/30 px-4 py-2 text-sm text-white"
              >
                Cancel
              </button>
              {reviewing ? (
                <button
                  type="button"
                  onClick={keepPending}
                  className="rounded-sm bg-primary px-5 py-2 text-sm font-medium text-primary-foreground"
                >
                  Use photo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void captureFrame()}
                  className="rounded-sm bg-primary px-5 py-2 text-sm font-medium text-primary-foreground"
                >
                  Capture
                </button>
              )}
            </div>
            {cameraError && (
              <p className="absolute inset-x-3 top-20 rounded-xs bg-black/70 px-2 py-1 text-xs text-white">
                {cameraError}
              </p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

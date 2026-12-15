import { STORAGE_BUCKET, getSupabaseClient } from "./config.js";

export async function compressImageToWebP(file, maxWidth = 800, quality = 0.72) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error("Failed to compress image."));
        resolve(blob);
      },
      "image/webp",
      quality
    );
  });
}

export async function uploadCardAsset(cardId, folder, file, maxWidth = 600, quality = 0.72) {
  const supabase = getSupabaseClient(cardId);
  const webpBlob = await compressImageToWebP(file, maxWidth, quality);
  const fileName = `${cardId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.webp`;

  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(fileName, webpBlob, {
      contentType: "image/webp",
      upsert: true
    });

  if (error) throw error;

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(fileName);
  return data.publicUrl;
}

export function openBackgroundCropper(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const overlay = document.createElement("div");
      overlay.className = "fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4";
      overlay.innerHTML = `
        <div class="zyvex-card rounded-2xl p-4 w-full max-w-sm space-y-3">
          <h3 class="font-bold text-sm">Crop Background</h3>
          <canvas id="cropCanvas" width="320" height="180" class="w-full rounded-xl bg-black cursor-grab"></canvas>
          <label class="block text-xs opacity-75">Zoom
            <input id="cropZoom" type="range" min="1" max="2.5" step="0.05" value="1" class="w-full mt-1">
          </label>
          <div class="flex justify-end gap-2 pt-1">
            <button id="cropCancel" type="button" class="px-3 py-1.5 rounded-lg text-xs bg-white/10">Cancel</button>
            <button id="cropApply" type="button" class="px-3 py-1.5 rounded-lg text-xs zyvex-btn-accent font-semibold">Use Crop</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const canvas = overlay.querySelector("#cropCanvas");
      const ctx = canvas.getContext("2d");
      const zoomInput = overlay.querySelector("#cropZoom");
      const img = new Image();
      let offsetX = 0;
      let offsetY = 0;
      let dragging = false;
      let startX = 0;
      let startY = 0;

      function draw() {
        const zoom = parseFloat(zoomInput.value);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const baseScale = Math.max(canvas.width / img.width, canvas.height / img.height);
        const drawW = img.width * baseScale * zoom;
        const drawH = img.height * baseScale * zoom;
        const x = (canvas.width - drawW) / 2 + offsetX;
        const y = (canvas.height - drawH) / 2 + offsetY;
        ctx.drawImage(img, x, y, drawW, drawH);
      }

      img.onload = draw;
      img.src = reader.result;

      canvas.addEventListener("pointerdown", (e) => {
        dragging = true;
        startX = e.clientX - offsetX;
        startY = e.clientY - offsetY;
      });
      window.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        offsetX = e.clientX - startX;
        offsetY = e.clientY - startY;
        draw();
      });
      window.addEventListener("pointerup", () => {
        dragging = false;
      });
      zoomInput.addEventListener("input", draw);

      overlay.querySelector("#cropCancel").onclick = () => {
        overlay.remove();
        resolve(null);
      };
      overlay.querySelector("#cropApply").onclick = () => {
        canvas.toBlob((blob) => {
          overlay.remove();
          resolve(blob);
        }, "image/webp", 0.75);
      };
    };
    reader.readAsDataURL(file);
  });
}

export function getSpotifyEmbedUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl.trim());
    if (!url.hostname.includes("spotify.com")) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const typeIdx = parts.findIndex((p) => ["track", "playlist", "album", "episode"].includes(p));
    if (typeIdx !== -1 && parts[typeIdx + 1]) {
      return `https://open.spotify.com/embed/${parts[typeIdx]}/${parts[typeIdx + 1]}`;
    }
  } catch {
    return null;
  }
  return null;
}
"use client";
import { useStockList } from './ListTypeContext';
import { useRef, useState } from "react";
import css from "./PartsImportForm.module.css";

async function productImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw Error("Choose one JPG, PNG or WebP photo up to 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Photo preview unavailable.");
    for (const edge of [960, 720, 480, 320]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.8);
      if (data.length <= 200000) return data;
    }
    throw Error("Choose a smaller photo.");
  } finally {
    bitmap.close();
  }
}
export function PartStockPhoto({
  index,
  code,
  image,
  stored,
  update,
  run,
}: {
  index: number;
  code: string;
  image?: string | null;
  stored: boolean;
  update: (image: string | null) => void;
  run: (job: () => Promise<void>) => Promise<void>;
}) {
  const isStock = useStockList();
  const picker = useRef<HTMLInputElement>(null);
  const [over, hover] = useState(false);
  const hasPhoto = image || (image === undefined && stored);
  function attach(files: FileList | null) {
    const file = files?.[0],
      count = files?.length;
    if (!file) return;
    void run(async () => {
      if (!code) throw Error((isStock ? "Enter the stock code before attaching a photo." : "Enter the part number before attaching a photo."));
      if (count !== 1) throw Error((isStock ? "Drop one photo per item." : "Drop one photo per part."));
      update(await productImage(file));
    });
  }
  return (
    <div className={css.photo}>
      <input
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        ref={picker}
        aria-label={(isStock ? "Upload item photo " : "Upload part photo ") + index}
        onChange={(e) => {
          attach(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        data-over={over || undefined}
        onClick={() => picker.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          hover(true);
        }}
        onDragLeave={() => hover(false)}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          attach(e.dataTransfer.files);
        }}
      >
        {image && <img src={image} alt="" width={36} height={36} />}
        {hasPhoto ? "Replace photo" : "Drop photo or browse"}
      </button>
      {hasPhoto && (
        <button type="button" aria-label={"Remove photo " + index} onClick={() => update(null)}>
          ×
        </button>
      )}
    </div>
  );
}

'use client';
import { useRef, useState } from 'react';
import view from './SheetAttachment.module.css';
export const fileTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export default function SheetAttachment({
  slips,
  invoice,
  index,
  file,
  onChange,
}: {
  slips?: boolean;
  invoice?: boolean;
  index: number;
  file?: File;
  onChange: (files: FileList | null) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const row = ' row ' + (index + 1);
  return (
    <div className={view.attachment}>
      <input
        ref={picker}
        type="file"
        hidden
        accept={fileTypes.join(',')}
        aria-label={(invoice ? 'Attach invoice' : slips ? 'Attach slip' : 'Attach evidence') + row}
        onChange={(event) => {
          if (event.target.files?.length) onChange(event.target.files);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        className={view.drop}
        data-over={over || undefined}
        aria-label={(file ? 'Replace ' + file.name : 'Add photo or PDF') + row}
        title={
          file?.name ||
          (invoice
            ? 'One JPG, PNG, WebP or PDF up to 12 MB per cost.'
            : slips
              ? 'One JPG, PNG, WebP or PDF per slip. 25 MB per batch.'
              : 'JPG, PNG, WebP or PDF. 12 MB per file, 25 MB per batch.')
        }
        onClick={() => picker.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          onChange(event.dataTransfer.files);
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7" />
        </svg>
        <span>
          <strong>{file ? file.name : 'Drop a photo or PDF'}</strong>
          <em>{file ? 'Replace' : 'Browse'}</em>
        </span>
      </button>
      {file && (
        <button
          className={view.remove}
          type="button"
          aria-label={'Remove ' + file.name + row}
          title="Remove attachment"
          onClick={() => onChange(null)}
        >
          ×
        </button>
      )}
    </div>
  );
}

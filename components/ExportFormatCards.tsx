'use client';

import ScopeChoice from './ScopeChoice';
import WholeRowGrid from './WholeRowGrid';
import styles from './ExportFormatCards.module.css';

type Format = 'pdf' | 'xlsx';

type Props = {
  onChoose: (format: Format) => void;
  selected?: Format;
  disabled?: boolean;
  pdfOnly?: boolean;
  excelDisabled?: boolean;
  className?: string;
  label?: string;
  variant?: 'map' | 'summary';
};

function FileIcon({ format }: { format: Format }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 2h12l8 8v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM19 2v8h8" />
      {format === 'pdf' ? (
        <path strokeWidth="1.6" d="M9 23v-7h2a2 2 0 0 1 0 4H9m6-4v7h1a3 3 0 0 0 3-3v-1a3 3 0 0 0-3-3zm6 7v-7h3m-3 3.5h2.5" />
      ) : (
        <path strokeWidth="1.7" d="M9 14h14v12H9zM9 18h14M9 22h14M15 18v8" />
      )}
    </svg>
  );
}

// Direct actions omit selected. Multi-step reports keep their selection until confirmation.
export default function ExportFormatCards({
  onChoose, selected, disabled, pdfOnly, excelDisabled, className, label = 'Report format', variant,
}: Props) {
  return (
    <WholeRowGrid role="group" aria-label={label} data-export-formats
      className={`${styles.grid} ${className || ''}`}>
      <ScopeChoice colour="red" icon={<FileIcon format="pdf" />}
        label={variant === 'map' ? 'PDF map report' : variant === 'summary' ? 'PDF summary report' : 'PDF report'}
        description={variant === 'map' ? 'Print or share the asset map.' : 'Print or share a formatted report.'}
        pressed={selected === undefined ? undefined : selected === 'pdf'}
        disabled={disabled} onClick={() => onChoose('pdf')} />
      {!pdfOnly && <ScopeChoice colour="green" icon={<FileIcon format="xlsx" />}
        label="Excel workbook"
        description={variant === 'map' ? 'View saved GPS locations in Excel.' : 'Sort, filter and analyse the records.'}
        pressed={selected === undefined ? undefined : selected === 'xlsx'}
        disabled={disabled || excelDisabled} onClick={() => onChoose('xlsx')} />}
    </WholeRowGrid>
  );
}

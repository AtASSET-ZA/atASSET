'use client';

import styles from './home-finance-comparison.module.css';
import { createPortal } from '../components/WebsitePortal';
import { CoverReviewDialog } from '../components/leads/CoverReviewPrompt';

// Reuse the read-only comparison. No register, document endpoint or edit
// callback is available on the public tour, even for signed-in visitors.
export default function HomeCoverReview({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div className={styles.comparison}>
      <CoverReviewDialog title="2023 Toyota Hilux Single Cab" photo="/home/insurance/hilux.webp"
        insurer="Demo Insurance" policy="MOT-10458" valuationBasis="Replacement value"
        comparison={{ insuredExVat: 400000, insuredInclVat: null, replacementExVat: 450000, noVat: false }}
        onClose={onClose} />
    </div>,
    document.body,
  );
}

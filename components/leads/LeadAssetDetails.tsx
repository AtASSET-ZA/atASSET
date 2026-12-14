import { type ReactNode } from "react";
import type {FinanceView} from '../../lib/finance-summary';
import SharedPhotoLayout from "./SharedPhotoLayout";
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import cardLayout from '../asset-register/AssetCardDetails.module.css';
import financeLayout from "./FinanceDetails.module.css";
import assetStyles from "../../app/asset-register/page.module.css";
import styles from "../../app/leads/page.module.css";

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function LeadAssetDetails({
  id,
  title,
  photos,
  photoIndex,
  familyLabel = "Asset",
  ownerEmptyPhoto = false,
  showPhotoCategory = false,
  onUploadPhotos,
  onPhotoIndexChange,
  onOpenPhoto,
  details,
  financeDetails,
  singlePanel=false, assetView, view="finance",
  showGallery = true,
  detailsLabel,
  accountingLayout=false, photoDetailsLabel="Finance details",
  children,
}: {
  id: string;
  title: string;
  photos: string[];
  photoIndex: number;
  familyLabel?: string;
  ownerEmptyPhoto?: boolean;
  showPhotoCategory?: boolean;
  onUploadPhotos?: (button: HTMLButtonElement) => void;
  onPhotoIndexChange: (index: number) => void;
  onOpenPhoto: (index: number) => void;
  details: ReactNode;
  financeDetails?: ReactNode;
  singlePanel?:boolean; assetView?: ReactNode; view?:FinanceView;
  showGallery?: boolean;
  detailsLabel?: string;
  accountingLayout?: boolean; photoDetailsLabel?: string;
  children?: ReactNode;
}) {
  const photo = photos[photoIndex] ?? "";
  const hasMultiplePhotos = photos.length > 1;
  const showOwnerPlaceholder = ownerEmptyPhoto && !photo;
  const gallery = (
      <div className={`${assetStyles.previewWrap} ${showOwnerPlaceholder ? financeLayout.emptyGallery : styles.leadPreviewWrap}`}>
        <div
          className={`${assetStyles.previewStage} ${showOwnerPlaceholder ? financeLayout.emptyStage : styles.leadPreviewStage} ${photo && financeDetails ? financeLayout.photoStage : ""}`}
        >
          {photo ? (
            <>
              <button
                type="button"
                className={styles.leadPreviewOpenButton}
                onClick={() => onOpenPhoto(photoIndex)}
                data-tooltip="View photo"
                aria-label={`Open ${title} photo ${photoIndex + 1}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo}
                  alt={`${title} photo ${photoIndex + 1}`}
                  className={`${assetStyles.previewImage} ${styles.leadPreviewImage}`}
                />
                <span className={styles.leadPreviewOpenLabel}>Open photo</span>
              </button>

              {hasMultiplePhotos ? (
                <>
                  <button
                    type="button"
                    className={`${assetStyles.previewNavButton} ${assetStyles.previewNavPrev}`}
                    onClick={() =>
                      onPhotoIndexChange(
                        (photoIndex - 1 + photos.length) % photos.length,
                      )
                    }
                    data-tooltip="Previous photo"
                    aria-label="Show previous photo"
                  >
                    <ChevronLeftIcon className={assetStyles.buttonIcon} />
                  </button>

                  <button
                    type="button"
                    className={`${assetStyles.previewNavButton} ${assetStyles.previewNavNext}`}
                    onClick={() =>
                      onPhotoIndexChange((photoIndex + 1) % photos.length)
                    }
                    data-tooltip="Next photo"
                    aria-label="Show next photo"
                  >
                    <ChevronRightIcon className={assetStyles.buttonIcon} />
                  </button>

                  <div className={assetStyles.previewCounter}>
                    {photoIndex + 1} / {photos.length}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div
              role={showOwnerPlaceholder ? "img" : undefined}
              aria-label={showOwnerPlaceholder ? `No shared photos for ${title}. ${familyLabel}` : undefined}
              className={`${assetStyles.previewPlaceholder} ${showOwnerPlaceholder ? financeLayout.ownerPlaceholder : styles.leadPreviewPlaceholder}`}
            >
              {showPhotoCategory && <AssetDetailIcon kind="cube" className={cardLayout.emptyPhotoCube}/>}
              <div className={assetStyles.previewPlaceholderBadges}>
                <span
                  className={`${assetStyles.badge} ${assetStyles.badgeNeutral} ${assetStyles.previewPlaceholderBadge}`}
                >
                  {showOwnerPlaceholder && !showPhotoCategory ? "No shared photos" : familyLabel}
                </span>
              </div>
            </div>
          )}
          {(showOwnerPlaceholder || showPhotoCategory) && onUploadPhotos && (
            <button type="button" className={assetStyles.previewUploadPill}
              onClick={event => onUploadPhotos(event.currentTarget)}>
              <span aria-hidden="true">＋</span> Upload photos
            </button>
          )}
        </div>

        {hasMultiplePhotos && !financeDetails && !singlePanel && !assetView ? (
          <div
            className={`${assetStyles.previewThumbRow} ${styles.leadPreviewThumbRow}`}
          >
            {photos.map((thumbnail, index) => {
              const isActivePhoto = index === photoIndex;

              return (
                <button
                  type="button"
                  key={`${id}-lead-photo-${index}`}
                  className={`${assetStyles.previewThumbButton} ${styles.leadPreviewThumbButton} ${isActivePhoto ? assetStyles.previewThumbButtonActive : ""}`}
                  onClick={() => {
                    onPhotoIndexChange(index);
                    onOpenPhoto(index);
                  }}
                  data-tooltip={`View photo ${index + 1}`}
                  aria-label={`Open photo ${index + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbnail}
                    alt={`${title} thumbnail ${index + 1}`}
                    className={`${assetStyles.previewThumbImage} ${styles.leadPreviewThumbImage}`}
                  />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

  );
  if (singlePanel || assetView) return <div id={id} className={financeLayout.container}>
    <SharedPhotoLayout className={`${assetStyles.assetBody} ${cardLayout.body} ${financeLayout.ownerBody}`} view={view}
      gallery={showGallery && <div className={financeLayout.ownerGallery} data-finance-photo>{gallery}</div>}>
      <section aria-label={view==='asset' ? 'Asset details' : detailsLabel ?? 'Finance details'} className={`${assetStyles.assetDetailsPanel} ${cardLayout.details} ${financeLayout.viewPanel}`}>
        {view==='asset' ? assetView : <>{details}{children}</>}
      </section>
    </SharedPhotoLayout>
  </div>;
  if (financeDetails) return <div id={id} className={financeLayout.container}>
    <div className={financeLayout.grid} data-accounting-layout={accountingLayout || undefined}>
      <div className={financeLayout.column}>
        <div className={financeLayout.photo} data-finance-photo>
          {photo || ownerEmptyPhoto ? gallery : <div className={financeLayout.emptyPhoto}>{familyLabel}</div>}
        </div>
        <section aria-label={photoDetailsLabel}>{financeDetails}</section>
      </div>
      <section aria-label={detailsLabel ?? (accountingLayout ? "Accounting details" : "Asset details")} className={financeLayout.column}>
        {details}
        {children}
      </section>
    </div>
  </div>;
  return (
    <SharedPhotoLayout id={id} className={`${assetStyles.assetBody} ${styles.leadAssetBody}`}
      gallery={showGallery && gallery}>
      <div className={assetStyles.assetDetailsPanel}>
        {details}
        {children}
      </div>
    </SharedPhotoLayout>
  );
}

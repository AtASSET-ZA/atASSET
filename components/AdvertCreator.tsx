'use client';
import { advertWorkspace, type AdvertPreferences, type AdvertWorkspace } from './advertDraft';
import AdvertRegisterPicker from './AdvertRegisterPicker';
import { publicSiteUrl } from '../lib/public-site-url';

import Link from 'next/link';
import { customDesignPhotoCount } from '../lib/ad-custom-design';
import { useEffect, useMemo, useRef, useState } from 'react';
import LayoutThumbnail from './AdLayoutThumbnail';
import { isLegacyDemoDealer, AD_TEMPLATE_OPTIONS, type AdBrandKit, type AdBrandSnapshot, type AdTemplateId } from '../lib/ad-studio';
import { advertGuidance, advertDetailsError, advertStepErrors, type AdvertFieldErrors, estimateMatchesAdvert, type AdvertDetails, type AdvertEstimate } from '../lib/advert-creator';
import { downloadMarketplaceAd, getMarketplaceAdRating, renderMarketplaceAdCanvas, type MarketplaceAdContent } from '../lib/marketplace-ad-renderer';
import type { AdvertSourceAsset } from '../lib/advert-source';
import styles from './AdvertCreator.module.css';
import studioStyles from './AdStudioClient.module.css';
import StudioIcon from './StudioIcon';
import marketplaceStyles from '../app/asset-register/page.module.css';
import MarketplacePriceInput from './MarketplacePriceInput';
import AdvertShareSheet from './AdvertShareSheet';
import type { MarketplaceListing } from '../lib/marketplace';
import AssetModalSelect from './AssetModalSelect';
import MarketplacePhotoEditor from './MarketplacePhotoEditor';
import { advertPrice } from '../lib/ad-price';
import { calculateMarketplaceDealRating } from '../lib/marketplace';

function sellerBusiness(name: string | undefined, fallback: string) {
  return name === undefined || isLegacyDemoDealer(name) ? fallback : name;
}

const ADVERT_STEPS = [
  { id: 1, label: 'Advert details', icon: 'details' },
  { id: 2, label: 'Photos & contact', icon: 'image' },
  { id: 3, label: 'Preview & share', icon: 'review' },
] as const;

export default function AdvertCreator({ draftScope, showroomHref = "/my-showroom", kits, fallbackBrand, estimateHref, assetRegisterHref = '/asset-register', assetsEndpoint, middlemanMode = false, initialBrandId, initialManual = false, ownerAdvert = false, publishEndpoint = '/api/ad-studio/publish', includeShowroom = true, marketplaceHref = '/marketplace/browse', onEditBranding }: {
  ownerAdvert?: boolean;
  draftScope?: string; showroomHref?: string; kits: AdBrandKit[]; fallbackBrand: AdBrandSnapshot; estimateHref: string; assetRegisterHref?: string; assetsEndpoint?: string; middlemanMode?: boolean; initialBrandId?: string; initialManual?: boolean; publishEndpoint?: string; includeShowroom?: boolean; marketplaceHref?: string; onEditBranding?: () => void;
}) {
  const defaultKit = kits.find(kit => kit.id === initialBrandId) ?? kits.find(kit => kit.isDefault) ?? kits[0];
  const [brandId, setBrandId] = useState(defaultKit?.id ?? '');
  const selectedKit = kits.find(kit => kit.id === brandId) ?? defaultKit;
  const brand = selectedKit ?? fallbackBrand;
  const [useCustomDesign, setUseCustomDesign] = useState(Boolean((defaultKit ?? fallbackBrand).customDesign));
  const [template, setTemplate] = useState<AdTemplateId>(defaultKit?.templateId ?? fallbackBrand.templateId);
  const [automatic, setAutomatic] = useState(ownerAdvert);
  const [details, setDetails] = useState<AdvertDetails>(() => ({
    title: '', year: '', usage: '', usageUnit: 'hours', condition: 'good', askingPrice: '',
    vatLabel: (defaultKit ?? fallbackBrand).vatLabel, location: '', description: '',
    contactName: (defaultKit ?? fallbackBrand).contactName, phone: (defaultKit ?? fallbackBrand).phone,
    email: (defaultKit ?? fallbackBrand).email, businessName: (defaultKit ?? fallbackBrand).businessName,
  }));
  const [pickingAsset, setPickingAsset] = useState(false);
  const [step, setStep] = useState(initialManual ? 1 : 0);
  const [advertSource, setAdvertSource] = useState<'manual' | 'asset' | 'estimate'>('manual');
  const [furthestStep, setFurthestStep] = useState(1);
  const [fieldErrors, setFieldErrors] = useState<AdvertFieldErrors>({});
  const fieldError = (key: keyof AdvertFieldErrors) => fieldErrors[key] ? <small id={`advert-error-${key}`} className={styles.fieldError} role="alert">{fieldErrors[key]}</small> : null;
  const fieldA11y = (key: keyof AdvertFieldErrors) => ({ 'aria-invalid': Boolean(fieldErrors[key]), 'aria-describedby': fieldErrors[key] ? `advert-error-${key}` : undefined });
  const [photos, setPhotos] = useState<string[]>([]);
  const photosRef = useRef(photos);
  const [estimate, setEstimate] = useState<AdvertEstimate | null>(null);
  const [showRating, setShowRating] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    if (step > 0) container.current?.querySelector('nav')?.scrollIntoView({ block: 'start' });
    else headingRef.current?.scrollIntoView({ block: 'nearest' });
  }, [step]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const largeCanvasRef = useRef<HTMLCanvasElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const brandingDialogRef = useRef<HTMLDialogElement>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [published, setPublished] = useState<{listing: MarketplaceListing; showroomUrl: string; showroomPublic: boolean} | null>(null);
  const [publishing, setPublishing] = useState(false);
  const publishLock = useRef(false);
  const publicationId = useRef('');
  const sourceAssetId = useRef('');
  const [recorded, setRecorded] = useState<MarketplaceAdContent | null>(null);
  const uploadedPhotos = useRef(new Map<string,string>());
  const [province, setProvince] = useState('');
  const [area, setArea] = useState('');
  const hasEstimate = estimateMatchesAdvert(estimate, details, advertSource === 'asset' ? sourceAssetId.current : '');
  const layoutPhotos = automatic ? 1 : AD_TEMPLATE_OPTIONS.find(item => item.id === template)?.photoCount ?? 1;
  const hasEnoughPhotos = photos.length >= (useCustomDesign && brand.customDesign ? customDesignPhotoCount(brand.customDesign) : layoutPhotos);
  const content = useMemo<MarketplaceAdContent>(() => ({
    design: automatic ? 'aim4price-marketplace' : 'saved-brand',
    title: details.title, year: details.year,
    usage: details.usage && details.usageUnit !== 'none' ? `${Number(details.usage).toLocaleString('en-ZA')}${details.usageUnit === 'percent' ? '% worked' : ` ${details.usageUnit}`}` : '',
    condition: details.condition === 'serious' ? (ownerAdvert ? 'Requires attention' : 'Needs repairs')
      : details.condition.charAt(0).toUpperCase() + details.condition.slice(1), familyLabel: 'Equipment',
    askingPriceExVat: Number(details.askingPrice),
    realisticSellingPriceExVat: hasEstimate ? estimate?.realisticSellingPriceExVat : null,
    sellingPriceNeedsReview: hasEstimate ? estimate?.sellingPriceNeedsReview : false,
    dealRating: calculateMarketplaceDealRating({ askingPriceExVat: Number(details.askingPrice), aim4priceValueExVat: hasEstimate ? estimate?.valueExVat : null }).rating,
    aim4priceValueExVat: hasEstimate ? estimate?.valueExVat : null,
    showDealRating: hasEstimate && showRating,
    sellerName: details.contactName, sellerPhone: details.phone, sellerCompany: details.businessName,
    location: [area, province].filter(Boolean).join(', '), imageUrls: photos,
    brand: { ...brand, ownerLayout: ownerAdvert ? (automatic ? 'automatic' : 'selected') : undefined,
      customDesign: useCustomDesign ? brand.customDesign : null, templateId: template, vatLabel: details.vatLabel,
      contactName: details.contactName, phone: details.phone, email: details.email, businessName: details.businessName },
  }), [details, brand, template, useCustomDesign, photos, hasEstimate, estimate, showRating, area, province, automatic, ownerAdvert]);
  const automaticContent = useMemo<MarketplaceAdContent>(() => !ownerAdvert || automatic
    ? content : { ...content, design: 'aim4price-marketplace' }, [content, automatic, ownerAdvert]);
  const [finishedAdvert, setFinishedAdvert] = useState<MarketplaceAdContent | null>(null);
  const stepComplete = {
    1: furthestStep > 1 && !Object.keys(advertStepErrors(details, 1)).length,
    2: furthestStep > 2 && !Object.keys(advertStepErrors(details, 2, photos.length)).length
      && (!useCustomDesign || hasEnoughPhotos),
    3: finishedAdvert === content,
  };
  const rating = getMarketplaceAdRating(content);
  const availableLayouts = AD_TEMPLATE_OPTIONS.filter(item => item.photoCount <= photos.length);
  const visibleLayouts = availableLayouts.slice(0, ownerAdvert ? 3 : 4);
  const currentLayout = availableLayouts.find(item => item.id === template);
  if (!automatic && currentLayout && !visibleLayouts.includes(currentLayout)) visibleLayouts[visibleLayouts.length - 1] = currentLayout;
  const additionalLayouts = AD_TEMPLATE_OPTIONS.filter(item => !visibleLayouts.includes(item));
  const [preferences, setPreferences] = useState<AdvertPreferences>();
  const [loaded, setLoaded] = useState(!draftScope);
  const [storageError, setStorageError] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const unfinishedRef = useRef<HTMLDialogElement>(null);
  const [pendingStart, setPendingStart] = useState<{asset?: AdvertSourceAsset} | null>(null);
  useEffect(() => {
    const dialog = unfinishedRef.current;
    if (!pendingStart || !dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-resume-advert]')?.focus();
  }, [pendingStart]);
  const [resumeStep, setResumeStep] = useState(1);
  const photoFiles = useRef(new Map<string,Blob>());
  const preferredLayout = useRef<AdTemplateId | undefined>(defaultKit?.templateId);
  const successRef = useRef<HTMLDialogElement>(null);
  const [previewReady, setPreviewReady] = useState<MarketplaceAdContent | null>(null);
  const container = useRef<HTMLElement>(null);
  const [invalidAttempt, setInvalidAttempt] = useState(0);
  const requiredPhotos = useCustomDesign && brand.customDesign ? customDesignPhotoCount(brand.customDesign) : 1;
  function errorsFor(page: 1 | 2) {
    const errors = advertStepErrors(details,page,photos.length);
    if (page === 2 && requiredPhotos > 1 && photos.length < requiredPhotos)
      errors.photos = `Your custom design needs ${requiredPhotos} photos. Add ${requiredPhotos - photos.length} more or use a standard layout.`;
    return errors;
  }
  const guidance = advertGuidance(step === 1 || step === 2 ? errorsFor(step) : {}, fieldErrors);
  const cue = (key: keyof AdvertFieldErrors) => guidance.field === key ? guidance.colour : undefined;
  const sellers = [fallbackBrand,...kits,...(preferences?.sellers ?? [])]
    .filter((item,i,all) => item.contactName && item.phone && all.findIndex(other =>
      other.contactName === item.contactName && other.phone === item.phone) === i);
  useEffect(() => {
    if (!invalidAttempt) return;
    const target = container.current?.querySelector<HTMLElement>('[data-cue="red"]')
      ?? container.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const control = target?.querySelector<HTMLElement>('input:not([type=file]),button:not(:disabled)') ?? target;
    control?.focus({preventScroll:true});
    target?.scrollIntoView({block:'center'});
  },[invalidAttempt]);

  useEffect(() => {
    if (!draftScope) return;
    let active = true;
    advertWorkspace(draftScope).then(({draft, preferences: saved}) => {
      if (!active) return;
      setPreferences(saved);
      const id = initialBrandId || draft?.brandId || saved?.brandId;
      const kit = kits.find(item => item.id === id);
      if (kit) setBrandId(kit.id);
      const selection = initialBrandId ? undefined : draft ?? saved;
      const design = kit ?? defaultKit ?? fallbackBrand;
      const layout = selection?.template ?? kit?.templateId;
      preferredLayout.current = layout;
      if (layout) setTemplate(layout);
      setUseCustomDesign(Boolean(design.customDesign && (selection?.custom ?? true)));
      if (!draft) return;
      setDetails({ ...draft.details, businessName: sellerBusiness(draft.details.businessName, design.businessName) });
      setProvince(draft.province);
      setArea(draft.area);
      setEstimate(draft.estimate);
      setShowRating(draft.showRating);
      sourceAssetId.current = draft.sourceId;
      publicationId.current = draft.publicationId;
      setAdvertSource(draft.source);
      const restored = draft.photos.map(photo => {
        if (typeof photo === 'string') return photo;
        const url = URL.createObjectURL(photo);
        photoFiles.current.set(url,photo);
        return url;
      });
      photosRef.current = restored;
      setPhotos(restored);
      setFurthestStep(draft.furthest);
      setResumeStep(draft.step);
      setHasDraft(true);
    }).catch(() => { if (active) setStorageError(true); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
    // Only read on entry. Editing a brand must never reload old form values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[draftScope]);

  const writes = useRef(Promise.resolve());
  const revision = useRef(0);
  const [draftSaved, setDraftSaved] = useState(false);
  const draftStatus = draftScope && hasDraft && !published && !storageError ? (
    <span className={styles.draftStatus} role="status">
      {draftSaved && !uploading ? 'Draft saved on this device' : 'Saving draft…'}
    </span>
  ) : null;
  function saveWorkspace(value: AdvertWorkspace, version?: number) {
    if (!draftScope) return;
    writes.current = writes.current.then(async () => {
      try {
        await advertWorkspace(draftScope,value);
        setStorageError(false);
        if (version === revision.current) setDraftSaved(true);
      }
      catch { setStorageError(true); }
    });
  }
  useEffect(() => {
    if (!draftScope || !loaded || !hasDraft || published) return;
    const version = ++revision.current;
    setDraftSaved(false);
    const save = () => saveWorkspace({preferences,draft:{
      details, province, area, estimate, showRating, source:advertSource,
      sourceId:sourceAssetId.current, publicationId:publicationId.current,
      step:step || resumeStep, furthest:furthestStep, brandId, template, custom:useCustomDesign,
      photos:photos.map(url => photoFiles.current.get(url) ?? url), updated:Date.now(),
    }}, version);
    const timer = window.setTimeout(save,300);
    function flush() { window.clearTimeout(timer); save(); }
    function beforeLeave(event: BeforeUnloadEvent) {
      flush();
      if (storageError) { event.preventDefault(); event.returnValue = true; }
    }
    window.addEventListener('beforeunload',beforeLeave);
    return () => { window.clearTimeout(timer); window.removeEventListener('beforeunload',beforeLeave); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[draftScope,loaded,hasDraft,published,details,province,area,estimate,showRating,advertSource,step,resumeStep,furthestStep,brandId,template,useCustomDesign,photos,preferences,storageError]);

  function rememberSeller() {
    const {businessName,contactName,phone,email,vatLabel} = details;
    const recent = [{businessName,contactName,phone,email},...(preferences?.sellers ?? [])
      .filter(item => item.phone !== phone)].slice(0,8);
    const saved = {sellers:recent,brandId,template,custom:useCustomDesign,vatLabel,province,area};
    setPreferences(saved);
    preferredLayout.current = template;
    return saved;
  }

  function layoutChoice(item: (typeof AD_TEMPLATE_OPTIONS)[number]) {
    const missingPhotos = Math.max(0, item.photoCount - photos.length);
    return <button type="button" key={item.id}
      className={`${studioStyles.templateChoice} ${styles.layoutChoice}`}
      aria-pressed={!automatic && !useCustomDesign && template === item.id} disabled={missingPhotos > 0 || publishing}
      onClick={() => { setAutomatic(false); setUseCustomDesign(false); preferredLayout.current = item.id; setTemplate(item.id); }}>
      <LayoutThumbnail content={content} templateId={item.id} />
      <strong>{item.name}</strong>
      <small>{missingPhotos ? `Add ${missingPhotos} photo${missingPhotos === 1 ? '' : 's'}` : `${item.photoCount} photo${item.photoCount === 1 ? '' : 's'}`}</small>
      {!automatic && !useCustomDesign && template === item.id ? <span className={styles.layoutSelected} aria-hidden="true"><StudioIcon name="check" /></span> : null}
    </button>;
  }

  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => () => photosRef.current.forEach(url => URL.revokeObjectURL(url)), []);

  useEffect(() => {
    if (step !== 3 || !canvasRef.current) return;
    let active = true;
    setRendering(true); setPreviewReady(null); setError('');
    const scratch = document.createElement('canvas');
    renderMarketplaceAdCanvas(scratch, content, { useBestPhotoFit: false, requireImages: true }).then(() => {
      if (!active || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = scratch.width; canvas.height = scratch.height;
      canvas.getContext('2d')?.drawImage(scratch, 0, 0); setPreviewReady(content);
      if (dialogRef.current?.open && largeCanvasRef.current) { largeCanvasRef.current.width = scratch.width; largeCanvasRef.current.height = scratch.height; largeCanvasRef.current.getContext('2d')?.drawImage(scratch, 0, 0); }
    }).catch(() => { if (active) setError('Could not render a photo. Remove it and upload it again.'); })
      .finally(() => { if (active) setRendering(false); });
    return () => { active = false; };
  }, [content, step]);

  function update<K extends keyof AdvertDetails>(key: K, value: AdvertDetails[K]) {
    setDetails(current => ({ ...current, [key]: value }));
    setFieldErrors(current => ({ ...current, [key]: undefined, ...(key === 'usageUnit' ? {usage:undefined} : {}) })); setError(''); setStatus('');

  }
  function chooseStyle(id: string) {
    const chosen = kits.find(kit => kit.id === id);
    if (!chosen) return;
    setBrandId(chosen.id); preferredLayout.current = chosen.templateId;
    setUseCustomDesign(Boolean(chosen.customDesign));
    setDetails(current => ({ ...current, contactName: chosen.contactName, phone: chosen.phone, email: chosen.email, businessName: chosen.businessName, vatLabel: chosen.vatLabel }));
    setTemplate(AD_TEMPLATE_OPTIONS.find(item => item.id === chosen.templateId)!.photoCount <= photos.length ? chosen.templateId : 'photo-first');
  }
  function goTo(next: number) {
    if (uploading || publishLock.current) return;
    setError(''); setStatus(''); setFieldErrors({});
    if (next > step) {
      for (const prerequisite of [1, 2] as const) {
        if (prerequisite >= next) break;
        const errors = errorsFor(prerequisite);
        if (Object.keys(errors).length) {
          setStep(prerequisite); setFieldErrors(errors);
          setInvalidAttempt(value => value + 1);
          return;
        }
      }
    }
    if (next === 3 && !useCustomDesign && !automatic) {
      const preferred = availableLayouts.find(item => item.id === preferredLayout.current);
      if (ownerAdvert && !preferred) setAutomatic(true);
      setTemplate(preferred?.id ?? availableLayouts.find(item => item.photoCount === photos.length)?.id ?? 'photo-first');
    }
    setFurthestStep(current => Math.max(current, next));
    setStep(next);
  }
  function startAdvert(asset?: AdvertSourceAsset) {
    if (publishLock.current) return;
    if (hasDraft && !published) {
      setPendingStart({asset});
      return;
    }
    beginAdvert(asset);
  }
  function beginAdvert(asset?: AdvertSourceAsset) {
    setAutomatic(ownerAdvert);
    setHasDraft(true);
    setResumeStep(1);
    uploadedPhotos.current.clear();
    sourceAssetId.current = asset?.id ?? '';
    setRecorded(null);
    publicationId.current = crypto.randomUUID(); setPublished(null); setFinishedAdvert(null);
    setAdvertSource(asset ? 'asset' : 'manual');
    const chosen = brand;
    const saved = preferences?.brandId === brandId ? preferences : undefined;
    setDetails({ title: '', year: '', usage: '', usageUnit: 'hours', condition: 'good', askingPrice: '',
      vatLabel: saved?.vatLabel ?? chosen.vatLabel, location: '', description: '', contactName: chosen.contactName,
      phone: chosen.phone, email: chosen.email,
      ...saved?.sellers[0], ...(asset?.details ?? {}),
      businessName: sellerBusiness(asset?.details.businessName || saved?.sellers[0]?.businessName, chosen.businessName),
    });
    changePhotos(asset?.photos ?? []); setProvince(asset?.province || saved?.province || ''); setArea(asset?.province || asset?.area ? asset.area : saved?.area || '');
    setEstimate(asset?.estimate ?? null); setShowRating(false);
    setFieldErrors({}); setError(''); setStatus(''); setFurthestStep(1); setStep(1);
  }
  async function uploadPhotos(files: File[]): Promise<string[]> {
    if (files.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000)) throw new Error('Choose JPG, PNG or WebP photos, up to 10 MB each.');
    const added: string[] = [];
    try {
      for (const file of files) {
        const bitmap = await createImageBitmap(file); bitmap.close();
        const url = URL.createObjectURL(file); photoFiles.current.set(url,file); added.push(url);
      }
      return added;
    } catch (cause) { added.forEach(url => { photoFiles.current.delete(url); URL.revokeObjectURL(url); }); throw new Error('One of these photos could not be opened. Choose another image.'); }
  }
  function changePhotos(next: string[]) {
    photos.filter(url => !next.includes(url)).forEach(url => { photoFiles.current.delete(url); URL.revokeObjectURL(url); });
    photosRef.current = next;
    setPhotos(next); setFieldErrors(current => ({ ...current, photos: undefined })); setError('');
  }
  function openPreview() {
    if (!canvasRef.current || !largeCanvasRef.current || rendering) return;
    largeCanvasRef.current.width = canvasRef.current.width; largeCanvasRef.current.height = canvasRef.current.height;
    largeCanvasRef.current.getContext('2d')?.drawImage(canvasRef.current, 0, 0);
    dialogRef.current?.showModal(); dialogRef.current?.querySelector<HTMLButtonElement>('[data-modal-close]')?.focus();
  }
  const shareText = [
    details.title, [details.year, content.usage, content.condition].filter(Boolean).join(' · '),
    advertPrice(content.askingPriceExVat, content.brand).text, details.description, content.location,
    `${details.contactName} · ${details.phone}`, details.email,
  ].filter(Boolean).join('\n');

  const shareListing: MarketplaceListing = {
    id: published?.listing.id ?? 'draft', title:details.title,brandName:'',brandSlug:'',modelName:details.title,
    tractorType:'field',drive:'4wd',cab:'cab',powerKw:0,powerHp:0,horsepowerHp:0,
    yearModel:Number(details.year)||0,year:Number(details.year)||0,hours:details.usageUnit === 'none' ? 0 : Number(details.usage)||0,
    usageUnit:details.usageUnit === 'none' ? 'hours' : details.usageUnit,lifeWorkedPercent:details.usageUnit === 'percent' ? Number(details.usage)||0 : null,
    province,area,location:content.location||'',description:details.description,sellerName:details.contactName,
    sellerCompany:details.businessName,sellerPhone:details.phone,sellerEmail:details.email,dateAdvertised:'',publishedAtIso:'',
    askingPriceExVat:Number(details.askingPrice),advertisedPriceExVat:Number(details.askingPrice),
    priceExVat:Number(details.askingPrice),price:Number(details.askingPrice),imageSrc:photos[0]||'',imageUrls:photos,
    publishedBy:'asset-register',assetKind:'manual',conditionKey:details.condition,conditionLabel:content.condition,
    adBrand:content.brand,showDealRating:false,
  };
  async function prepareAdvertFile() {
    const canvas = document.createElement('canvas');
    await renderMarketplaceAdCanvas(canvas, content, {useBestPhotoFit:false,requireImages:true});
    const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value ? resolve(value) : reject(new Error('Could not prepare advert.')),'image/png'));
    return new File([blob], 'atASSET-advert.png', {type:'image/png'});
  }
  async function publishAdvert(historyOnly = false) {
    if (publishLock.current) return;
    if (!hasEnoughPhotos) { setError('Add the asset photos required by your design.'); return; }
    const errors = {...advertStepErrors(details,1),...advertStepErrors(details,2,photos.length)};
    if (Object.keys(errors).length) {setError(Object.values(errors)[0] || 'Check your advert.');return;}
    publishLock.current = true; setPublishing(true);setError('');setStatus('');
    try {
      publicationId.current ||= crypto.randomUUID();
      const stored = [];
      for (const url of photos) {
        if (url.startsWith('/api/asset-register/uploads/')) {stored.push(url);continue;}
        let saved = uploadedPhotos.current.get(url);
        if (!saved) {
          const blob = await (await fetch(url)).blob();
          const body = new FormData();body.append('uploadType','photo');body.append('files',new File([blob],'advert-photo.'+(blob.type.split('/')[1]||'png'),{type:blob.type}));
          const response = await fetch('/api/asset-register/uploads',{method:'POST',body});
          const data = await response.json();
          if (!response.ok || !data.ok || !data.uploads?.[0]?.url) throw new Error(data.error || 'Could not upload advert photos.');
          saved = data.uploads[0].url as string;uploadedPhotos.current.set(url,saved);
        }
        stored.push(saved);
      }
      const response = await fetch(publishEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:publicationId.current,historyOnly,sourceAssetId:sourceAssetId.current,details,photos:stored,province,area,brand:content.brand})});
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not publish your advert.');
      setFinishedAdvert(content);
      if (historyOnly) {
        rememberSeller();
        setRecorded(content);
        setStatus('Added to Advertised assets as a historical advert.');
        return;
      }
      setPublished(data);
      setHasDraft(false);
      saveWorkspace({preferences:rememberSeller()});
      successRef.current?.showModal();
    } catch (error) {setError(error instanceof Error ? error.message : 'Could not publish your advert. Please try again.');}
    finally {publishLock.current=false;setPublishing(false);}
  }
  async function exportPng(share = false) {
    const message = advertDetailsError(details);
    if (message || !hasEnoughPhotos) { setError(message || 'Add the photos required by this layout.'); return; }
    setBusy(true); setError(''); setStatus('');
    try {
      const canvas = document.createElement('canvas');
      await renderMarketplaceAdCanvas(canvas, content, { useBestPhotoFit: false, requireImages: true });
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG export failed')), 'image/png'));
      const name = `${details.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'advert'}-atASSET.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: details.title, text: shareText });
        setStatus('Share sheet closed.');
      } else {
        downloadMarketplaceAd(blob, name);
        setStatus(share ? 'PNG downloaded. Attach it in WhatsApp, Facebook or email. You can also copy the advert text below.' : 'Your PNG has been downloaded.');
      }
      setFinishedAdvert(content);
      if (!published) rememberSeller();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('Could not export or share the advert. Please try Download PNG.');
    } finally { setBusy(false); }
  }

  if (!loaded) return <p role="status">Loading advert…</p>;
  const registerCard = <>
    <span className={styles.optionIcon}><StudioIcon name="box" /></span><strong>Asset Register</strong><span>Use a saved asset</span>
  </>;
  return <>
    {pickingAsset && assetsEndpoint && !middlemanMode && <AdvertRegisterPicker endpoint={assetsEndpoint}
      onClose={() => setPickingAsset(false)} onSelect={asset => { setPickingAsset(false); startAdvert(asset); }} />}
    <section className={`${styles.creator} ${marketplaceStyles.managementAccountModal}`} aria-label="Advert Creator" ref={container}>
    {pendingStart && (
      <dialog ref={unfinishedRef} className={`${styles.dialog} ${styles.unfinishedDialog}`}
        aria-labelledby="unfinished-title" aria-describedby="unfinished-description unfinished-draft"
        onClose={() => setPendingStart(null)}
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className={styles.unfinishedBody}>
          <div className={styles.dialogHeader}>
            <h2 id="unfinished-title">Unfinished advert</h2>
            <button type="button" data-modal-close aria-label="Close unfinished advert" onClick={() => unfinishedRef.current?.close()}>×</button>
          </div>
          <p id="unfinished-description">Would you like to continue where you left off?</p>
          <div className={styles.draftSummary} id="unfinished-draft">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 2h10l5 5v15H5zM14 2v6h6"/></svg>
            <div><strong>{details.title.trim() || 'Untitled advert'}</strong>
              <span>{storageError || !draftScope ? 'Current draft' : 'Saved draft'}</span>
            </div>
          </div>
          <div className={`${styles.sourceGrid} ${styles.sourceGridTwo}`}>
            <button type="button" className={styles.sourceCard} data-resume-advert onClick={() => {
              unfinishedRef.current?.close();
              goTo(resumeStep);
            }}>
              <span className={styles.optionIcon}><StudioIcon name="edit" /></span>
              <strong>Continue current advert</strong>
              <span>Keep your details and photos</span>
            </button>
            <button type="button" className={`${styles.sourceCard} ${styles.replaceDraft}`} onClick={() => {
              unfinishedRef.current?.close();
              beginAdvert(pendingStart.asset);
            }}>
              <span className={styles.optionIcon}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 2h10l5 5v15H5zM14 2v6h6M9 15h7m-3.5-3.5v7"/></svg></span>
              <strong>Start new advert</strong>
              <span>Discard this draft and its photos</span>
            </button>
          </div>
        </div>
      </dialog>
    )}
    {storageError && <p role="alert">Could not save on this device. Keep this page open until you finish.</p>}
    {step > 0 ? (
      <nav className={`${studioStyles.stepper} ${styles.studioStepper}`} aria-label="Create advert steps">
        {ADVERT_STEPS.map(({ id, label, icon }) => (
          <button
            type="button"
            key={id}
            data-step={id}
            data-complete={stepComplete[id]}
            className={`${studioStyles.stepButton} ${step === id ? studioStyles.stepButtonActive : ''}`}
            aria-current={step === id ? 'step' : undefined}
            disabled={id > furthestStep || uploading || publishing || busy}
            onClick={() => goTo(id)}
          >
            <span aria-hidden="true"><StudioIcon name={stepComplete[id] ? 'check' : icon} /></span>
            <strong>{label}</strong>
            <span className={studioStyles.srOnly}>Step {id} of 3{stepComplete[id] ? ', complete' : ''}</span>
          </button>
        ))}
      </nav>
    ) : null}
    {error ? <p className={styles.status} role="alert">{error}</p> : null}
    {status ? <p className={styles.status} role="status">{status}</p> : null}
    {step === 0 ? <div className={`${styles.card} ${styles.sourceIntro}`}>
      <h2 ref={headingRef} tabIndex={-1}>How would you like to start?</h2>
      <div className={`${styles.sourceGrid} ${middlemanMode ? styles.sourceGridTwo : ''}`}>
        <button type="button" className={styles.sourceCard} data-source="manual" onClick={() => startAdvert()}>
          <span className={styles.optionIcon}><StudioIcon name="edit" /></span><strong>Manual entry</strong><span>Add details and photos</span>
        </button>
        {!middlemanMode && (assetsEndpoint
          ? <button type="button" className={styles.sourceCard} data-source="asset" aria-haspopup="dialog" onClick={() => setPickingAsset(true)}>{registerCard}</button>
          : <Link href={assetRegisterHref} className={styles.sourceCard} data-source="asset">{registerCard}</Link>)}
        <Link href={estimateHref} className={styles.sourceCard} data-source="estimate">
          <span className={styles.optionIcon}><StudioIcon name="calculator" /></span><strong>Value Asset</strong><span>Get an estimate first</span>
        </Link>
      </div>
      {hasDraft || published ? <button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} onClick={() => goTo(resumeStep)}>Continue current advert{details.title && ` · ${details.title}`}</button> : null}
    </div> : null}
    {step === 1 ? <div className={styles.card}>
      <h2 className={studioStyles.srOnly} ref={headingRef} tabIndex={-1}>Advert details</h2>
      <form noValidate className={marketplaceStyles.marketplaceForm} onSubmit={event => { event.preventDefault(); goTo(2); }}>
        <section className={styles.titleSummary}>
          <label className={marketplaceStyles.marketplaceTitlePreview}><span>Listing title</span><input className={marketplaceStyles.marketplaceTitleInput} aria-label="Listing title" data-cue={cue('title')} {...fieldA11y('title')} value={details.title} maxLength={160} required onChange={e => update('title', e.target.value)} />{fieldError('title')}</label>

        </section>
<div className={styles.optionsGrid}>        <section className={`${styles.optionCard} ${marketplaceStyles.marketplaceSellerPanel} ${styles.sellerPanel}`} aria-labelledby="machinery-details-title">
          <div className={styles.optionHeading}><span className={styles.optionIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9" /></svg></span><div className={marketplaceStyles.marketplaceSellerHeader}><h4 id="machinery-details-title">Asset details</h4></div></div>
          <div className={styles.fields}>
        <label className={marketplaceStyles.marketplaceContactField}><span>Year</span><input data-cue={cue('year')} inputMode="numeric" value={details.year} placeholder="Optional" onChange={e => update('year',e.target.value)} {...fieldA11y('year')} />{fieldError('year')}</label>
        <AssetModalSelect label="Condition" buttonLabel="Condition" className={styles.detailsSelect} menuClassName={styles.detailsMenu} usePortal={false} showDescriptions={false} value={details.condition} onChange={value => update('condition', value)} options={['excellent','good','fair','used','serious'].map(value => ({value, label: value === 'serious' ? 'Needs repairs' : value.charAt(0).toUpperCase()+value.slice(1)}))} />
        <AssetModalSelect<AdvertDetails['usageUnit']> label="Usage unit" buttonLabel="Usage unit" className={styles.detailsSelect} menuClassName={styles.detailsMenu} usePortal={false} showDescriptions={false} value={details.usageUnit} onChange={value => update('usageUnit', value)} options={[{value:'hours',label:'Hours'},{value:'km',label:'Kilometres'},{value:'percent',label:'Life worked (%)'},{value:'none',label:'Not applicable'}]} />
        <label className={`${marketplaceStyles.marketplaceContactField} ${styles.usageField}`}><span>Usage</span><input data-cue={cue('usage')} aria-label={details.usageUnit === 'none' ? 'Usage not applicable' : `Usage (${details.usageUnit === 'percent' ? 'percentage' : details.usageUnit})`} inputMode="decimal" value={details.usageUnit === 'none' ? '' : details.usage} disabled={details.usageUnit === 'none'} placeholder={details.usageUnit === 'none' ? 'Not applicable' : 'Optional'} onChange={e => update('usage',e.target.value)} {...fieldA11y('usage')} />{details.usageUnit !== 'none' ? <em className={styles.usageUnitBadge} aria-hidden="true">{details.usageUnit === 'percent' ? '%' : details.usageUnit}</em> : null}{fieldError('usage')}</label>

        </div></section>
<div className={styles.priceColumn}>            <section className={marketplaceStyles.marketplacePricePanel} tabIndex={-1} {...fieldA11y('askingPrice')}><MarketplacePriceInput compact cue={cue('askingPrice')} noVat={details.vatLabel === 'no-vat'} value={details.askingPrice} onChange={value => update('askingPrice', value)} vatIncluded={details.vatLabel === 'vat-included'} showVatToggle={false} />{fieldError('askingPrice')}
        <AssetModalSelect<AdvertDetails['vatLabel']> label="VAT on asking price" buttonLabel="VAT on asking price" className={styles.detailsSelect} menuClassName={styles.detailsMenu} usePortal={false} showDescriptions={false} value={details.vatLabel} onChange={value => update('vatLabel', value)} options={[{value:'plus-vat',label:'Excluding VAT (+ VAT)'},{value:'vat-included',label:'Including VAT'},{value:'no-vat',label:'No VAT'}]} />
        {estimate && !hasEstimate && <p className={styles.help} role="status">Value rating hidden because the details differ from the estimate. Restore the original details to use it again.</p>}
        {hasEstimate && estimate && (
          <div className={styles.ratingPanel}>
            <label className={styles.toggle}>
              <input type="checkbox" role="switch" aria-describedby="price-rating-help" checked={showRating} onChange={e => setShowRating(e.target.checked)} />
              Show value rating
            </label>
            <p id="price-rating-help" className={styles.help}>
              atASSET estimate: R {estimate.valueExVat.toLocaleString('en-ZA')} excl. VAT · {new Date(estimate.createdAt).toLocaleDateString('en-ZA')}
              {showRating && Number(details.askingPrice) > 0 && ` · ${rating.label}`}
            </p>
          </div>
        )}
      </section></div></div>
      <div className={`${styles.formFooter} ${marketplaceStyles.marketplaceActions}`}><button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} onClick={() => { setResumeStep(step); setStep(0); }}>Change source</button>{draftStatus}<button type="submit" data-cue={!uploading && guidance.ready ? 'green' : undefined} className={`${styles.primary} ${marketplaceStyles.primaryButton}`}>Continue</button></div>
      </form></div> : null}
    {step === 2 ? <div className={styles.card}>
      <h2 className={studioStyles.srOnly} ref={headingRef} tabIndex={-1}>Photos &amp; contact</h2>
      <form noValidate className={marketplaceStyles.marketplaceForm} onSubmit={event => { event.preventDefault(); goTo(3); }}>
        <div className={marketplaceStyles.marketplaceBodyGrid}><div className={styles.photoColumn}>
            <div><MarketplacePhotoEditor compact strip cue={uploading ? undefined : cue('photos')} photoErrorId={fieldErrors.photos ? "advert-error-photos" : undefined} photos={photos} onChange={changePhotos} busy={uploading} onBusyChange={setUploading} uploadPhotos={uploadPhotos} maxPhotos={4} hint={requiredPhotos > 1 ? `This layout needs ${requiredPhotos} photos. You can add up to 4.` : 'Add 1 to 4 photos. Your main photo appears first.'} />{fieldError('photos')}
              {requiredPhotos > photos.length && requiredPhotos > 1 && <button type="button" className={styles.secondary} onClick={() => {setUseCustomDesign(false); setFieldErrors(current => ({...current,photos:undefined}));}}>Use standard layout</button>}</div>
            <label className={styles.listingNotes}><span>Listing notes</span><textarea value={details.description} maxLength={2000} placeholder="Add important buyer notes, extras, service history or known issues." onChange={e => update('description', e.target.value)} /></label>
          </div>
          <section className={`${marketplaceStyles.marketplaceSellerPanel} ${styles.sellerPanel}`}>
            <div className={marketplaceStyles.marketplaceSellerHeader}><h4><StudioIcon name="details" /> Seller details</h4>
              {(sellers.length > 1 || (sellers.length === 1 && sellers[0].phone !== details.phone)) && <select aria-label="Choose salesperson" className={styles.salesperson} value="" onChange={event => {
                const {contactName,phone,email,businessName} = sellers[Number(event.target.value)];
                setDetails(current => ({...current,contactName,phone,email,businessName:sellerBusiness(businessName, brand.businessName)}));
                setFieldErrors(current => ({photos:current.photos}));
              }}><option disabled value="">Choose salesperson</option>{sellers.map((seller,index) =>
                <option key={index} value={index}>{seller.contactName} · {seller.phone}</option>)}</select>}</div>
            <p className={styles.requiredNote}>Fields marked * are required. All others are optional.</p>
            <div className={marketplaceStyles.marketplaceSellerGrid}>
              {([['businessName','Business name','text',true], ['contactName','Contact name','text',false], ['phone','Phone','tel',false], ['email','Business email','email',true]] as const).map(([key,label,type,wide]) => <label key={key} className={`${marketplaceStyles.marketplaceContactField} ${wide ? marketplaceStyles.marketplaceWideField : ''}`}><span>{label}{(key === 'contactName' || key === 'phone') && ' *'}</span><input aria-label={label} data-cue={cue(key)} {...fieldA11y(key)} type={type} value={details[key]} required={key === 'contactName' || key === 'phone'} maxLength={160} onChange={e => update(key,e.target.value)} />{fieldError(key)}</label>)}
              <label className={marketplaceStyles.marketplaceContactField}><span>Province</span><input aria-label="Province" value={province} maxLength={80} onChange={e => setProvince(e.target.value)} /></label>
              <label className={marketplaceStyles.marketplaceContactField}><span>Area</span><input aria-label="Area" value={area} maxLength={80} onChange={e => setArea(e.target.value)} /></label>
            </div>
          </section>
        </div>
      <div className={`${styles.formFooter} ${marketplaceStyles.marketplaceActions}`}><button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} onClick={() => goTo(1)} disabled={uploading}>Back</button>{draftStatus}<button type="submit" data-cue={!uploading && guidance.ready ? 'green' : undefined} className={`${styles.primary} ${marketplaceStyles.primaryButton}`} disabled={uploading}>Preview advert</button></div>
      </form></div> : null}
    {step === 3 ? <div className={styles.card}>
      <h2 className={studioStyles.srOnly} ref={headingRef} tabIndex={-1}>Preview &amp; share</h2>
      <div className={styles.preview}><div>
        <div className={styles.layoutHeader}><h3 className={styles.layoutHeading}>Layout</h3>
        {kits.length > 0 || onEditBranding ? <section className={styles.brandingPanel}>
          {kits.length > 1 ? <AssetModalSelect label="Advert template" buttonLabel="Advert template" value={selectedKit?.id ?? ''} onChange={chooseStyle} options={kits.map(kit=>({value:kit.id,label:kit.name}))} usePortal={false} showDescriptions={false} /> : null}
          {onEditBranding ? <button type="button" className={styles.secondary} disabled={publishing} onClick={() => {
            if (publishLock.current) return;
            brandingDialogRef.current?.showModal();
            brandingDialogRef.current?.querySelector<HTMLButtonElement>('[data-stay-in-creator]')?.focus();
          }}><StudioIcon name="edit" />Edit branding</button> : null}
        </section> : null}</div>
        {brand.customDesign ? <button type="button" className={styles.secondary} aria-pressed={useCustomDesign} disabled={publishing} onClick={() => setUseCustomDesign(true)}><StudioIcon name="palette" />Use my custom design</button> : null}
        <div className={styles.layoutGrid} aria-label="Advert layouts">
          {ownerAdvert && <button type="button" className={`${studioStyles.templateChoice} ${styles.layoutChoice}`}
            aria-pressed={automatic} disabled={publishing} onClick={() => setAutomatic(true)}>
            <LayoutThumbnail content={automaticContent} />
            <strong>Automatic</strong>
            {automatic && <span className={styles.layoutSelected} aria-hidden="true"><StudioIcon name="check" /></span>}
          </button>}
          {visibleLayouts.map(layoutChoice)}
        </div>
        {additionalLayouts.length ? <details className={styles.moreLayouts}>
          <summary>More layouts <span>({additionalLayouts.length})</span></summary>
          
          <div className={styles.layoutGrid} aria-label="More advert layouts">{additionalLayouts.map(layoutChoice)}</div>
          {photos.length < 4 && <button type="button" className={styles.secondary} disabled={publishing} onClick={() => goTo(2)}><StudioIcon name="image" />Add photos</button>}
        </details> : null}
        <p className={styles.layoutHelp}>{automatic ? 'Fits your photos automatically.' : useCustomDesign ? 'Your saved design, filled with this asset’s photos and details.' : AD_TEMPLATE_OPTIONS.find(item => item.id === template)?.description}</p>
      </div><div className={styles.previewPanel}><div className={styles.previewToolbar}><h3>Advert preview <span className={styles.layoutName}>{automatic ? 'Automatic' : useCustomDesign && brand.customDesign ? 'Custom design' : currentLayout?.name}</span></h3><button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} disabled={rendering || previewReady !== content} onClick={openPreview}><StudioIcon name="preview" />Enlarge</button></div><button className={styles.canvasButton} disabled={rendering || previewReady !== content} onClick={openPreview} aria-label="Open advert preview"><canvas ref={canvasRef} className={styles.canvas} width={1600} height={900} aria-label="Your advert preview" /></button>
        {rendering ? <p className={styles.previewStatus} role="status">Updating preview…</p> : null}
      </div></div>
      {!hasEnoughPhotos && <p role="alert">Add more photos or select a different layout.</p>}
      <div className={`${styles.formFooter} ${styles.previewFooter}`}>
        <button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} disabled={publishing} onClick={() => goTo(2)}>Back</button>
        {draftStatus}
        <div className={styles.previewFooterActions}>
          <button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} disabled={busy || rendering || publishing || previewReady !== content || !hasEnoughPhotos} onClick={() => exportPng()}><StudioIcon name="download" />{busy ? 'Preparing…' : 'Download PNG'}</button>
          <button type="button" className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} disabled={busy || rendering || publishing || previewReady !== content || !hasEnoughPhotos} onClick={() => setShareOpen(true)}><StudioIcon name="share" />Share advert</button>
          <button type="button" className={`${styles.primary} ${marketplaceStyles.primaryButton}`} data-cue={!publishing && !busy && !rendering && hasEnoughPhotos && previewReady === content && !published ? 'green' : undefined} disabled={publishing || rendering || uploading || busy || previewReady !== content || !hasEnoughPhotos} onClick={() => void publishAdvert()}><StudioIcon name="check" />{publishing ? (published ? 'Updating…' : 'Publishing…') : published ? 'Update advert' : 'Publish advert'}</button>
        </div>
        <p className={styles.publishHint}>{published ? 'Updates' : 'Publishes to'} <strong>{includeShowroom ? 'Marketplace and My Showroom' : 'Marketplace'}</strong></p>
      </div>
      {!published && finishedAdvert === content && recorded !== content && (
        <div className={styles.publishSuccess}>
          <div><strong>Advertised elsewhere?</strong>
            <p>Record this advert and its asking price in Discovery without listing it on Marketplace. Your historical photo and contact settings apply.</p>
          </div>
          <button type="button" className={styles.secondary} disabled={publishing || busy}
            onClick={() => void publishAdvert(true)}>Add to advert history</button>
        </div>
      )}
      {published ? <div className={styles.publishSuccess}>
        <div><strong><StudioIcon name="check" />Advert published</strong><p>{!includeShowroom ? 'Live in Marketplace.' : published.showroomPublic ? 'Live in Marketplace and your showroom.' : 'Live in Marketplace. Your showroom is currently private.'}</p></div>
        <a className={styles.secondary} href={`${marketplaceHref}?listing=${published.listing.id}&preview=photo`} target="_blank" rel="noreferrer">View listing</a>
      </div> : null}
      <dialog ref={successRef} className={`${styles.dialog} ${styles.successDialog}`} aria-labelledby="published-title">
        <div className={styles.dialogHeader}><h2 id="published-title">Advert published</h2>
          <button type="button" data-modal-close aria-label="Close" onClick={()=>successRef.current?.close()}>×</button>
        </div>
        <div className={styles.successBody}>
          <p>{published?.showroomPublic && includeShowroom ? 'Live in Marketplace and your showroom.' : 'Live in Marketplace.'}</p>
          <div className={`${styles.sourceGrid} ${includeShowroom ? '' : styles.sourceGridTwo}`}>
            <button type="button" className={styles.sourceCard} onClick={()=>{
              successRef.current?.close();
              startAdvert();
              if (!initialManual) { setHasDraft(false); setStep(0); }
            }}><StudioIcon name="plus"/><strong>Create another advert</strong></button>
            <button type="button" className={styles.sourceCard} data-source="asset" onClick={()=>{successRef.current?.close(); setShareOpen(true);}}><StudioIcon name="share"/><strong>Share advert</strong></button>
            {includeShowroom && <Link href={showroomHref} className={styles.sourceCard} data-source="estimate"><StudioIcon name="box"/><strong>My Showroom</strong></Link>}
          </div>
        </div>
      </dialog>
      {shareOpen ? <AdvertShareSheet listing={shareListing} shareUrl={published ? publicSiteUrl(`/marketplace/browse?listing=${published.listing.id}&preview=photo`) : ''} caption={shareText} prepareAdvert={prepareAdvertFile} onAdvertUsed={() => { setFinishedAdvert(content); if (!published) rememberSeller(); }} onClose={()=>setShareOpen(false)} /> : null}
      <dialog ref={brandingDialogRef} className={`${styles.dialog} ${styles.brandingDialog}`} aria-labelledby="edit-branding-title" aria-describedby="edit-branding-description" onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className={styles.dialogHeader}>
          <h2 id="edit-branding-title">Edit branding?</h2>
          <button type="button" data-modal-close="true" aria-label="Close edit branding confirmation" onClick={() => brandingDialogRef.current?.close()}>×</button>
        </div>
        <p id="edit-branding-description">Return to Create advert after editing your template to continue with this advert.</p>
        <div className={styles.actions}>
          <button type="button" data-stay-in-creator className={`${styles.secondary} ${marketplaceStyles.secondaryButton}`} onClick={() => brandingDialogRef.current?.close()}>Stay here</button>
          <button type="button" className={`${styles.primary} ${marketplaceStyles.primaryButton}`} disabled={publishing} onClick={() => {
            if (publishLock.current) return;
            brandingDialogRef.current?.close();
            onEditBranding?.();
          }}>Leave & edit branding</button>
        </div>
      </dialog>
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="creator-preview-title" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className={styles.dialogHeader}><h2 id="creator-preview-title">Advert preview</h2><div className={styles.actions}><button className={`${styles.primary} ${marketplaceStyles.primaryButton}`} disabled={busy} onClick={() => exportPng()}>Download PNG</button><button data-modal-close="true" aria-label="Close advert preview" onClick={() => dialogRef.current?.close()}>×</button></div></div>
        {error ? <p role="alert">{error}</p> : null}{status ? <p role="status">{status}</p> : null}
        <div className={styles.dialogBody}><canvas ref={largeCanvasRef} width={1600} height={900} aria-label="Enlarged advert" /></div>
      </dialog>
    </div> : null}
  </section></>;
}

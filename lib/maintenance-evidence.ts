import {createAssetRegisterUpload,ALLOWED_ASSET_REGISTER_IMAGE_TYPES,MAX_ASSET_REGISTER_UPLOAD_BYTES} from './asset-register-uploads';
import {limitBusinessAction} from './business-network';

export function includesEvidence(work:unknown){
  return Array.isArray(work) && work.some(group=>Array.isArray(group?.items) &&
    group.items.some((item:{photos?:unknown})=>Array.isArray(item?.photos)&&item.photos.length>0));
}

// Keep finding evidence separate from the register gallery. The completion
// transaction checks the owner of each upload before creating problem records.
export async function findingPhotos(request:Request,userId:string,ownerId:string){
  await limitBusinessAction('maintenance-evidence:'+userId,30);
  if(Number(request.headers.get('content-length'))>3*MAX_ASSET_REGISTER_UPLOAD_BYTES+65536)
    throw Error('Choose up to three photos of 5 MB each.');
  const files=(await request.formData()).getAll('files');
  if(!files.length || files.length>3) throw Error('Choose one to three photos.');
  const uploads=[];
  for(const file of files){
    if(typeof file==='string'||!ALLOWED_ASSET_REGISTER_IMAGE_TYPES.has(file.type)||!file.size||file.size>MAX_ASSET_REGISTER_UPLOAD_BYTES)
      throw Error('Choose JPG, PNG or WEBP photos up to 5 MB each.');
    const {url}=await createAssetRegisterUpload({userId:ownerId,file,category:'photo'});
    uploads.push({url});
  }
  return Response.json({uploads});
}

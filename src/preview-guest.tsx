import { GuestUpload } from './collaboration';
import { GuestAccess } from './guest-access';
import { sampleCode, submit, verifyCode } from './preview-data';

const galleryHref = '?preview=gallery';

export function PreviewGuest({ initialCode }: { initialCode: string }) {
  return (
    <GuestAccess initialCode={initialCode} sampleCode={sampleCode} galleryHref={galleryHref} verify={verifyCode}>
      {token=><GuestUpload token={token} preview={{ submit, galleryHref }}/>}
    </GuestAccess>
  );
}

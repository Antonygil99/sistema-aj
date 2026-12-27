import { FaWhatsapp } from 'react-icons/fa6';
import type { SVGProps } from 'react';
// Brand destinations use their actual marks; the rest of the CRM keeps Iconsax.
export function WhatsAppBrandIcon(props: SVGProps<SVGSVGElement>) {
  return <FaWhatsapp {...props} color="#25D366"/>;
}
export function GoogleCalendarBrandIcon() {
  // This tiny, local brand asset is already sized; no image optimization or client runtime is needed.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brands/google-calendar.png" alt="" aria-hidden="true" width={20} height={20} style={{ flexShrink: 0 }}/>;
}

export function GmailBrandIcon({ width = 20, height = 20 }: Pick<SVGProps<SVGSVGElement>, 'width' | 'height'> = {}) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brands/gmail.png" alt="" aria-hidden="true" width={width} height={height} style={{ flexShrink: 0 }}/>;
}

export function GoogleDriveBrandIcon(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true" {...props}>
    <path fill="#00832d" d="M8 2h8l7.8 13.5h-8z"/>
    <path fill="#0066da" d="M4 22 0 15.5 8 2l4 6.7z"/>
    <path fill="#2684fc" d="M4 22l4-6.5h16L20 22z"/>
    <path fill="#00ac47" d="M0 15.5 8 2l4 6.7-4 6.8z"/>
    <path fill="#ffba00" d="M16 2l8 13.5h-8L8 2z"/>
    <path fill="#ea4335" d="M16 15.5h8L20 22z"/>
  </svg>;
}

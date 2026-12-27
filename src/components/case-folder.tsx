import type { Icon } from './icons';

// The tab and two sheets are separate so hover can lift the sheets behind the cover.
export function CaseFolder({ icon: Icon }: { icon: Icon }) {
  return <span className="cx-folder" aria-hidden="true">
    <span className="cx-sheet"/><span className="cx-sheet"/>
    <span className="cx-cover"><Icon size={20}/></span>
  </span>;
}

type SymbolType = 'pin' | 'route' | 'site' | 'device' | 'map' | 'manual' | 'clear' | 'unknown';

export default function LocationSymbol({type}: {type:SymbolType}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {type==='pin' ? <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></>
      : type==='device' ? <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></>
      : type==='map' ? <><path d="M10 5 8 4 2 7v15l6-3 8 3 6-3v-8M8 4v15m8-3v6"/><path d="M21 6c0 3-5 8-5 8s-5-5-5-8a5 5 0 0 1 10 0Z"/><circle cx="16" cy="6" r="1.5"/></>
      : type==='manual' ? <><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M3 8h18M3 16h18"/></>
      : type==='unknown' ? <><circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01"/></>
      : type==='clear' ? <path d="M5 5l14 14M19 5 5 19"/>
      : type==='site' ? <path d="M2 21V8l10-6 10 6v13H2ZM6 21V11h12v10M6 14h12M6 17h12"/>
      : <><circle cx="5" cy="5" r="3"/><circle cx="19" cy="19" r="3"/><path d="M8 5h8.5a3.5 3.5 0 0 1 0 7h-9a3.5 3.5 0 0 0 0 7H16"/></>}
  </svg>;
}

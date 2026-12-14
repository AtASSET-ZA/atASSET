const icons = {
  addUser: <><circle cx="9" cy="7" r="4" /><path d="M2 21a7 7 0 0 1 14 0m3-13v6m-3-3h6" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="18" cy="19" r="3" /><circle cx="5" cy="12" r="3" /><path d="m8 10.5 7-4m-7 7 7 4" /></>,
  install: <path d="M12 2v13m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M8 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3" /></>,
  ai: <path d="m10 2 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 2v4m-2-2h4m-2 11v6m-3-3h6" />,
  calculator: <><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M4 8h16M8 13h.1m3.9 0h.1m3.9 0h.1M8 17h.1m3.9 0h.1m3.9 0h.1" /></>,
  settings: <><path d="M2 5h12m4 0h4M2 12h4m4 0h12M2 19h12m4 0h4" /><circle cx="16" cy="5" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="19" r="2" /></>,
  shield: <path d="M12 2 3 6v5c0 5 5 9 9 11 4-2 9-6 9-11V6zM8 12l3 3 5-6" />,
};

export default function AccountActionIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="1.5em" height="1.5em" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  );
}

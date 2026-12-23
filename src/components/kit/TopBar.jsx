import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { TOOLS } from '../../lib/tools';

export function Wordmark() {
  return (
    <span className="text-[19px] font-semibold leading-6" style={{ fontStretch: '116%' }}>
      IHatePDF
    </span>
  );
}

/** The home page shows every tool already, so its bar leads to the rest of that page instead. */
const HOME_LINKS = [
  { href: '#privacy', name: 'Privacy' },
  { href: '#how-it-works', name: 'How it works' },
  { href: 'https://github.com/Sarthak-Sahu-1409/ihatepdf', name: 'GitHub', wideOnly: true },
];

function HomeLinks() {
  return (
    <nav aria-label="On this page">
      <ul className="m-0 -mr-3 flex list-none p-0">
        {HOME_LINKS.map((l) => (
          <li key={l.href} className={l.wideOnly ? 'hidden sm:block' : undefined}>
            <a href={l.href} className="flex h-14 items-center px-3 text-[14px] text-ink-2 no-underline transition-colors duration-150 hover:text-ink">
              {l.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const linkClass = ({ isActive }) =>
  `flex h-14 items-center border-b-[3px] px-3 text-[14px] no-underline transition-colors duration-150 ${
    isActive ? 'border-ink font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink'
  }`;

export function TopBar() {
  const { pathname } = useLocation();
  const [openOn, setOpenOn] = useState(null); // the page the menu was opened on, so moving to another page closes it
  const open = openOn === pathname;
  const button = useRef(null);
  const bar = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpenOn(null);
        button.current?.focus();
      }
    };
    const onElsewhere = (e) => !bar.current.contains(e.target) && setOpenOn(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onElsewhere);
    window.addEventListener('focusin', onElsewhere);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onElsewhere);
      window.removeEventListener('focusin', onElsewhere);
    };
  }, [open]);

  return (
    <header ref={bar} className="relative z-20 border-b border-line bg-paper">
      <a href="#main" className="btn btn-plain absolute left-2 top-1.5 z-30 -translate-y-20 focus:translate-y-0">
        Skip to content
      </a>
      <div className="flex h-14 items-center justify-between gap-6 px-4 lg:px-6">
        <Link to="/" className="flex h-11 items-center text-ink no-underline" aria-label="IHatePDF home">
          <Wordmark />
        </Link>

        {pathname === '/' ? (
          <HomeLinks />
        ) : (
          <>
            <nav aria-label="Tools" className="hidden lg:block">
              <ul className="m-0 flex list-none p-0">
                {TOOLS.map((t) => (
                  <li key={t.id}>
                    <NavLink to={t.path} className={linkClass}>
                      {t.name}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <button
              ref={button}
              type="button"
              className="btn btn-quiet -mr-3 px-3 lg:hidden"
              aria-expanded={open}
              aria-controls="tool-menu"
              onClick={() => setOpenOn(open ? null : pathname)}
            >
              {open ? <X size={18} strokeWidth={1.75} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.75} aria-hidden="true" />}
              Switch tool
            </button>
          </>
        )}
      </div>

      {open && (
        <nav id="tool-menu" aria-label="Tools" className="absolute inset-x-0 top-full border-b border-line bg-paper px-4 pb-4 shadow-[0_16px_24px_rgb(6_26_20/0.14)] lg:hidden">
          <ul className="m-0 grid list-none grid-cols-2 gap-x-6 p-0">
            {TOOLS.map((t) => (
              <li key={t.id} className="border-t border-line">
                <NavLink
                  to={t.path}
                  onClick={() => setOpenOn(null)}
                  className={({ isActive }) => `flex min-h-12 items-center no-underline ${isActive ? 'font-semibold text-ink' : 'text-ink-2'}`}
                >
                  {t.name}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}

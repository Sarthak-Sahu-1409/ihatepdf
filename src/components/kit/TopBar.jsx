import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, LayoutGrid, Menu, X } from 'lucide-react';
import { chosenFile } from '../../lib/chosen';
import { TOOLS } from '../../lib/tools';

export function Wordmark() {
  return (
    <span className="text-[19px] font-semibold leading-6" style={{ fontStretch: '116%' }}>
      IHatePDF
    </span>
  );
}

/** The home page shows every tool already, so its bar leads to the rest of that page instead. */
function HomeLinks({ aside }) {
  const { state } = useLocation(); // kept, so a PDF that was chosen stays chosen
  return (
    <nav aria-label="On this page" className={aside ? 'hidden sm:block' : undefined}>
      <ul className="nav-set">
        <li>
          <Link to={{ hash: '#privacy' }} state={state}>
            Privacy
          </Link>
        </li>
        <li>
          <Link to={{ hash: '#how-it-works' }} state={state}>
            How it works
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/** One step back inside the app, or to the home page for someone who came in on this page. */
function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" className="btn btn-plain px-3" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}>
      <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
      Back
    </button>
  );
}

export function TopBar() {
  const { pathname, state } = useLocation();
  const home = pathname === '/';
  const chosen = home && chosenFile(state?.chosen) !== null; // the home page is asking what to do with a PDF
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
    <header ref={bar} className="top-bar border-b border-line bg-paper">
      <a
        href="#main"
        className="btn btn-plain absolute left-2 top-1.5 z-30 -translate-y-20 focus:translate-y-0"
        onClick={(e) => {
          e.preventDefault(); // the address stays as it is, so Back keeps meaning the page before this one
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4 lg:px-6">
        <div className="flex items-center gap-3 sm:gap-4">
          {(!home || chosen) && <BackButton />}
          <Link to="/" className="flex h-11 items-center text-ink no-underline" aria-label="IHatePDF home">
            <Wordmark />
          </Link>
        </div>

        {home ? (
          <HomeLinks aside={chosen} />
        ) : (
          <>
            <nav aria-label="Tools" className="hidden lg:block">
              <ul className="nav-set">
                {TOOLS.map((t) => (
                  <li key={t.id}>
                    <NavLink to={t.path}>{t.name}</NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <button
              ref={button}
              type="button"
              className="btn btn-plain px-3 lg:hidden"
              aria-expanded={open}
              aria-controls="tool-menu"
              onClick={() => setOpenOn(open ? null : pathname)}
            >
              {open ? <X size={18} strokeWidth={1.75} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.75} aria-hidden="true" />}
              Tools
            </button>
          </>
        )}
      </div>

      {open && (
        <nav id="tool-menu" aria-label="Tools" className="absolute inset-x-0 top-full border-b border-line bg-paper px-4 pb-4 shadow-[0_16px_24px_rgb(6_26_20/0.14)] lg:hidden">
          <Link to="/" onClick={() => setOpenOn(null)} className="btn btn-plain my-3 w-full">
            <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />
            See all tools
          </Link>
          <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
            {TOOLS.map((t) => (
              <li key={t.id}>
                <NavLink to={t.path} onClick={() => setOpenOn(null)} className="btn btn-plain w-full">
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

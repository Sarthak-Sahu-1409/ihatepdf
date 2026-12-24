import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid } from 'lucide-react';
import { useKeptFocus } from '../../hooks/useKeptFocus';
import { usePageHead } from '../../hooks/usePageHead';
import { useSinglePress } from '../../hooks/useSinglePress';
import { toolById } from '../../lib/tools';
import { Guide } from './Guide';

/**
 * The frame of every tool page. Left: the mat (children). Right: the control panel.
 * With no `panel` it lists what the tool does, and the guide lies below.
 * `long`: many pages, so on phones the mat scrolls by itself and the controls below stay within reach.
 * On phones it stacks: heading, mat, controls, then the action pinned to the bottom of the screen.
 *
 *   <ToolShell tool="rotate" action={<button className="btn btn-main">…</button>} panel={<…controls…>}>
 *     …what lies on the mat…
 *   </ToolShell>
 */
export function ToolShell({ tool, lede, children, panel, action, stageRef, stageProps, long = false }) {
  const { path, title, blurb, facts } = toolById(tool);
  const root = useRef(null);
  const keptFocus = useKeptFocus(root);
  const singlePress = useSinglePress();

  usePageHead(path);

  return (
    <main id="main" ref={root} tabIndex={-1} className="outline-none" {...keptFocus}>
      <div className="tool">
        <div className="tool-head">
          <Link to="/" className="btn btn-plain mb-3 px-3">
            <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />
            All tools
          </Link>
          <h1 className="m-0 text-[26px] leading-8">{title}</h1>
          <p className="m-0 mt-1 text-ink-2">{lede ?? blurb}</p>
        </div>
        <section ref={stageRef} aria-label="Your pages" className="tool-stage mat" data-long={long || undefined} {...stageProps}>
          {children}
        </section>
        <div className="tool-body outline-none" tabIndex={-1}>
          {panel || (
            <ul className="m-0 list-none p-0 text-ink-2">
              {facts.map((fact) => (
                <li key={fact} className="border-t border-line py-3 last:border-b">
                  {fact}
                </li>
              ))}
            </ul>
          )}
        </div>
        {action && (
          <div className="tool-action" {...singlePress}>
            {action}
          </div>
        )}
      </div>
      {!panel && <Guide tool={tool} />}
    </main>
  );
}

/**
 * Eight small drawings, one per tool: a sheet of paper with that job being done to it.
 * Groups marked t-* move when their tile is hovered or focused (see home.css). Movement shows the job, nothing else moves.
 */
const LINE = '#c8d0cb';
const INK = '#16201c';
const BLUE_INK = '#24459a';

function Lines({ x, y, widths, gap = 9 }) {
  return widths.map((w, i) => <rect key={i} x={x} y={y + i * gap} width={w} height="3.5" fill={LINE} />);
}

const Paper = ({ x = 12, y = 8, w = 96, h = 132, fill = '#fff' }) => <rect x={x} y={y} width={w} height={h} rx="0.8" fill={fill} />;

function Photo({ x, y, w, h }) {
  const hill = `M${x} ${y + h * 0.72}l${w * 0.3} ${-h * 0.3}l${w * 0.2} ${h * 0.18}l${w * 0.22} ${-h * 0.28}l${w * 0.28} ${h * 0.34}V${y + h}H${x}z`;
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill="#b9d6e6" />
      <circle cx={x + w * 0.76} cy={y + h * 0.24} r={h * 0.1} fill="#f6c416" />
      <path d={hill} fill="#2f7a63" />
      <rect x={x} y={y + h * 0.84} width={w} height={h * 0.16} fill="#1f5a4b" />
    </>
  );
}

const DRAWINGS = {
  merge: (
    <>
      <g className="t-merge-back paper">
        <g transform="rotate(-7 60 74)">
          <Paper x={8} y={12} w={90} h={124} fill="#eef1ef" />
          <Lines x={18} y={30} widths={[50, 66, 40]} />
        </g>
      </g>
      <g className="paper">
        <Paper x={22} y={16} w={90} h={124} />
        <Lines x={34} y={46} widths={[42, 64, 58, 66, 30]} />
        <Lines x={34} y={102} widths={[60, 52]} />
      </g>
      <g className="t-merge-clip">
        <path d="M57 14c-4-12 3-17 10-17s14 5 10 17" fill="none" stroke="#b6c0bb" strokeWidth="2.4" />
        <path d="M51 12h32l5 17H46z" fill={INK} />
        <path d="M51 12h32l.9 3H50.1z" fill="#3b4843" />
      </g>
    </>
  ),
  split: (
    <>
      <g className="t-split-top paper">
        <Paper y={8} h={60} />
        <Lines x={24} y={24} widths={[44, 70, 62, 72]} />
      </g>
      <g className="t-split-bottom paper">
        <Paper y={76} h={64} />
        <Lines x={24} y={92} widths={[66, 72, 38]} />
      </g>
      <path d="M-4 72H124" stroke="#fff" strokeWidth="1.6" strokeDasharray="5 4" />
      <g className="t-split-knife paper">
        <g transform="translate(74 72) rotate(-31)">
          <path d="M0 0l11-7h12v11H7z" fill="#dfe5e2" />
          <path d="M13-7l-3 11M18-7l-3 11" stroke="#9aa6a0" strokeWidth="0.8" />
          <path d="M22-9h46a5 5 0 0 1 5 5v7a4 4 0 0 1-4 4H22z" fill="#f6c416" />
          <rect x="32" y="-5" width="17" height="7" rx="1.5" fill={INK} />
        </g>
      </g>
    </>
  ),
  compress: (
    <>
      <rect x="12.8" y="8.8" width="94.4" height="130.4" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.6" strokeDasharray="5 4" />
      <g className="t-compress paper">
        <Paper />
        <Photo x={24} y={22} w={72} h={50} />
        <Lines x={24} y={86} widths={[72, 60, 68, 34]} gap={11} />
      </g>
    </>
  ),
  rotate: (
    <>
      <rect x="14.8" y="10.8" width="90.4" height="126.4" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.6" strokeDasharray="5 4" />
      <g className="t-rotate paper">
        <Paper x={16} y={12} w={88} h={124} />
        <Lines x={28} y={28} widths={[36]} />
        <Lines x={28} y={46} widths={[62, 64, 54, 64, 58, 26]} />
      </g>
    </>
  ),
  sign: (
    <g className="paper">
      <Paper />
      <Lines x={24} y={24} widths={[40, 72, 66, 70, 48]} />
      <path d="M26 106l6 6m0-6l-6 6" stroke={INK} strokeWidth="1.4" />
      <path d="M36 114h60" stroke="#8b9690" strokeWidth="1.2" />
      <path
        className="t-sign"
        pathLength="1"
        d="M38 110c5-12 12-28 17-26 5 3-9 27-5 27 5 0 8-15 12-15 3 0-2 12 2 12 4 0 5-11 9-11 3 0-1 10 3 10 5 0 7-9 14-13 4-2 7 1 13-2"
        fill="none"
        stroke={BLUE_INK}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  ),
  watermark: (
    <>
      <g className="paper">
        <Paper />
        <Lines x={24} y={24} widths={[40, 72, 66, 70, 58, 72, 64, 70, 68, 34]} gap={10.5} />
      </g>
      <g className="t-stamp">
        <g transform="rotate(-28 60 76)">
          <rect x="16" y="59" width="88" height="34" rx="2" fill="#fff" fillOpacity="0.72" stroke="#bf2f1d" strokeWidth="3.2" />
          <text x="60" y="84.5" textAnchor="middle" fontSize="23" fontWeight="700" fill="#bf2f1d" textLength="70" lengthAdjust="spacingAndGlyphs">
            COPY
          </text>
        </g>
      </g>
    </>
  ),
  'pdf-to-jpg': (
    <>
      <g className="paper">
        <Paper x={8} y={8} w={90} h={124} />
        <Lines x={20} y={24} widths={[38, 66, 58, 64]} />
        <Lines x={20} y={104} widths={[62, 40]} />
      </g>
      <g className="t-photo-out paper">
        <g transform="rotate(5 74 88)">
          <rect x="32" y="56" width="84" height="66" fill="#fff" />
          <Photo x={37} y={61} w={74} h={50} />
        </g>
      </g>
    </>
  ),
  'jpg-to-pdf': (
    <>
      <g className="paper">
        <Paper />
        <Lines x={24} y={104} widths={[72, 60, 30]} />
      </g>
      <g className="t-photo-in">
        <Photo x={24} y={26} w={72} h={62} />
        <path d="M16 30l14-13 7 7-14 13z" fill="#f3e6b0" fillOpacity="0.92" />
        <path d="M104 30L90 17l-7 7 14 13z" fill="#f3e6b0" fillOpacity="0.92" />
      </g>
    </>
  ),
};

export function ToolSheet({ tool }) {
  return (
    <svg viewBox="12 0 108 144" aria-hidden="true" className="block h-auto w-full overflow-visible">
      {DRAWINGS[tool]}
    </svg>
  );
}

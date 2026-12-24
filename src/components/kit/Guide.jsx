import { GUIDES } from '../../lib/guides';

/** What the tool does step by step, and what people ask about it. Lies below the tool until a file is chosen. */
export function Guide({ tool }) {
  const { title, steps, questions } = GUIDES[tool];
  return (
    <section className="tool-guide">
      <div>
        <h2>{title}</h2>
        <ol className="ruled">
          {steps.map(([name, text], i) => (
            <li key={name} className="grid grid-cols-[28px_1fr]">
              <span aria-hidden="true" className="font-semibold tabular-nums text-mat">
                {i + 1}
              </span>
              <h3>{name}</h3>
              <p className="col-start-2">{text}</p>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h2>Good to know</h2>
        <ul className="ruled">
          {questions.map(([question, answer]) => (
            <li key={question}>
              <h3>{question}</h3>
              <p>{answer}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

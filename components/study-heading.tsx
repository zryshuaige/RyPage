type StudyHeadingProps = {
  id: string;
  eyebrow: string;
  name: string;
  titleAccent?: string;
  title?: string;
  description?: string;
  status: string;
  category?: string;
  flow?: readonly [string, string, string];
  href?: string;
};

export function StudyHeading({ id, eyebrow, name, titleAccent, title, description, status, category, flow, href }: StudyHeadingProps) {
  const hasCopy = Boolean(title || description || href);
  const hasBrief = Boolean(category || flow);
  return (
    <header className="study-heading">
      <div className="study-heading-meta">
        <p>{eyebrow}</p>
        <span className="study-status"><i aria-hidden="true" />{status}</span>
      </div>
      <div className={hasCopy ? "study-heading-main" : "study-heading-main is-single"}>
        <h2 id={id}>
          {href
            ? <a className="study-name-link" href={href} target="_blank" rel="noreferrer">{name}<span aria-hidden="true">↗</span></a>
            : name}
          {titleAccent && <em className="study-title-accent">{titleAccent}</em>}
        </h2>
        {hasCopy && (
          <div className="study-heading-copy">
            {title && <h3>{title}</h3>}
            {description && <p>{description}</p>}
            {href && <a className="study-github-link" href={href} target="_blank" rel="noreferrer">View on GitHub <span aria-hidden="true">↗</span></a>}
          </div>
        )}
      </div>
      {hasBrief && (
        <div className="study-product-brief">
          {category && <span>{category}</span>}
          {flow && (
            <div className="study-product-flow" aria-label={`流程：${flow.join("、")}`}>
              {flow.map((step, index) => (
                <span key={step}><b>0{index + 1}</b>{step}{index < flow.length - 1 && <i aria-hidden="true">→</i>}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </header>
  );
}

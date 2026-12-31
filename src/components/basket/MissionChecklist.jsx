import { CheckIcon, ListIcon } from '../common/Icons';

export function MissionChecklist({
  mission,
  categoriesByKey,
  coveredCategories,
  distractorCount,
  onJumpToCategory,
}) {
  const completedCount = mission.requiredCategories.filter((key) =>
    coveredCategories.has(key)
  ).length;

  return (
    <aside className="mission-panel" aria-label="Shopping mission checklist">
      <div className="mission-panel__header">
        <div>
          <div className="mission-panel__eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <ListIcon size={14} />
            Shopping Mission
          </div>
          <h2 className="mission-panel__title">{mission.title}</h2>
        </div>
        <span className="sc-pill sc-pill--sage">
          {completedCount}/{mission.requiredCategories.length}
        </span>
      </div>

      <p className="mission-panel__desc">{mission.description}</p>

      <ul className="mission-list">
        {mission.requiredCategories.map((catKey) => {
          const cat = categoriesByKey.get(catKey);
          const done = coveredCategories.has(catKey);
          return (
            <li key={catKey}>
              <button
                type="button"
                className={`mission-item ${done ? 'mission-item--done' : ''}`}
                onClick={() => onJumpToCategory(catKey)}
              >
                <span className="mission-item__box">
                  {done && <CheckIcon size={12} />}
                </span>
                <span>{cat?.categoryLabel ?? catKey}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mission-panel__foot">
        <span>Tip: Click any list item to jump to its shelf.</span>
        {distractorCount > 0 && (
          <span style={{ color: 'var(--coral-500)' }}>
            {distractorCount} extra shelf {distractorCount === 1 ? 'category' : 'categories'} in basket
          </span>
        )}
      </div>
    </aside>
  );
}

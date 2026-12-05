import ShurikoIcon from '../../components/ShurikoIcon.jsx'

export function FaqAccordionList({ items = [] }) {
  return (
    <div className="faq-accordion-list flex flex-col gap-3">
      {items.map((item) => {
        const isOpen = true
        return (
          <div
            key={item.id}
            className={`faq-item-card rounded-card bg-surface-low border border-border overflow-hidden transition-colors${isOpen ? ' open' : ''}`}
            data-faq-item={item.id}
          >
            <button
              type="button"
              className="faq-question-btn w-full px-5 py-4 border-none bg-transparent text-text-primary flex items-center justify-between gap-4 text-left cursor-pointer"
              aria-expanded={isOpen ? 'true' : 'false'}
              data-faq-trigger={item.id}
            >
              <span className="faq-question-text text-[14.5px] font-semibold text-text-primary leading-snug">
                {item.question}
              </span>
              <span
                className="faq-chevron-indicator inline-flex items-center justify-center w-6 h-6 rounded-xs text-text-secondary shrink-0 transition-transform"
                aria-hidden="true"
              >
                <ShurikoIcon name="chevron-down" size={14} />
              </span>
            </button>
            <div className="faq-answer-panel" aria-hidden={isOpen ? 'false' : 'true'}>
              <div className="faq-answer-inner">
                <p className="faq-answer-text m-0 px-5 pb-4 text-[13.5px] leading-relaxed text-text-secondary">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default FaqAccordionList

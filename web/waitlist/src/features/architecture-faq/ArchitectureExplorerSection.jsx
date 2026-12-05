import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import Tabs from '../../components/Tabs.jsx'
import {
  ARCHITECTURE_ZERO_LOG_CARDS,
  FAQ_ITEMS,
  THREAT_MODEL_ROWS,
} from '../../utils/waitlistData.js'
import FaqAccordionList from './FaqAccordionList.jsx'
import ThreatModelTable from './ThreatModelTable.jsx'
import ZeroLogSpecGrid from './ZeroLogSpecGrid.jsx'

export function ArchitectureExplorerSection() {
  return (
    <section
      id="architecture-explorer"
      className="trust-section bg-surface border border-border rounded-section p-6 sm:p-8 flex flex-col gap-6"
      aria-labelledby="architecture-explorer-heading"
    >
      <div className="trust-section-header flex flex-col gap-2 max-w-[780px]">
        <div className="eyebrow-chip inline-flex items-center gap-2 self-start font-display text-[11px] font-semibold tracking-[0.1em] uppercase text-crimson">
          <ShurikoIcon
            name="layers"
            size={13}
            className="eyebrow-chip-icon text-crimson shrink-0"
          />
          <span>VERIFIABLE ZERO-LOG ARCHITECTURE &amp; FAQ</span>
        </div>
        <h2
          id="architecture-explorer-heading"
          className="trust-section-title font-display text-2xl sm:text-[28px] font-bold tracking-tight m-0 text-text-primary"
        >
          Built for Zero-Trust Verification
        </h2>
        <p className="trust-section-subtitle text-sm leading-relaxed text-text-secondary m-0">
          Inspect our hardware and cryptographic specifications, evaluate how Shuriko responds to
          real-world threat models, or read answers to common technical questions.
        </p>
      </div>

      <Tabs id="architecture-tabs" defaultValue="zero-log">
        <Tabs.List ariaLabel="Architecture and FAQ Explorer">
          <Tabs.Trigger value="zero-log" icon="layers" badge="4 Specs">
            Zero-Log Architecture
          </Tabs.Trigger>
          <Tabs.Trigger value="threat-model" icon="radar" badge="4 Scenarios">
            Threat Model &amp; Audits
          </Tabs.Trigger>
          <Tabs.Trigger value="faq" icon="help-circle" badge="4 Answers">
            Frequently Asked Questions
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Panel value="zero-log">
          <ZeroLogSpecGrid cards={ARCHITECTURE_ZERO_LOG_CARDS} />
        </Tabs.Panel>

        <Tabs.Panel value="threat-model">
          <ThreatModelTable rows={THREAT_MODEL_ROWS} />
        </Tabs.Panel>

        <Tabs.Panel value="faq">
          <FaqAccordionList items={FAQ_ITEMS} />
        </Tabs.Panel>
      </Tabs>
    </section>
  )
}

export default ArchitectureExplorerSection

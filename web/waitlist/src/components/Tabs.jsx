import { createContext, useContext } from '../context/createContext.js'
import ShurikoIcon from './ShurikoIcon.jsx'

const DEFAULT_TABS_STATE = {
  groupId: 'shuriko-tabs',
  defaultValue: '',
}

const TabsContext = createContext(DEFAULT_TABS_STATE)

export function Tabs({ id = 'shuriko-tabs', defaultValue = '', className = '', children }) {
  const contextValue = {
    groupId: id,
    defaultValue,
  }

  return (
    <TabsContext.Provider value={contextValue}>
      <div
        id={id}
        className={`compound-tabs flex flex-col gap-6 ${className}`.trim()}
        data-tabs-root={id}
        data-default-tab={defaultValue}
      >
        {children}
      </div>
    </TabsContext.Provider>
  )
}

function TabsList({ ariaLabel = 'Section Tabs', className = '', children }) {
  const { groupId } = useContext(TabsContext)
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`compound-tabs-list inline-flex flex-wrap gap-1.5 p-1 rounded-inner bg-surface-low border border-border self-start ${className}`.trim()}
      data-tabs-list={groupId}
    >
      {children}
    </div>
  )
}

function TabsTrigger({ value, icon, badge, children }) {
  const { groupId, defaultValue } = useContext(TabsContext)
  const isSelected = value === defaultValue
  const triggerId = `${groupId}-tab-${value}`
  const panelId = `${groupId}-panel-${value}`

  return (
    <button
      type="button"
      role="tab"
      id={triggerId}
      aria-selected={isSelected ? 'true' : 'false'}
      aria-controls={panelId}
      tabIndex={isSelected ? '0' : '-1'}
      className={`compound-tab-trigger inline-flex items-center gap-2 px-3.5 py-2 rounded-xs border border-transparent bg-transparent text-text-secondary text-[13px] font-medium cursor-pointer transition-colors${isSelected ? ' active' : ''}`}
      data-tab-trigger={value}
      data-tab-group={groupId}
    >
      {icon ? (
        <ShurikoIcon name={icon} size={14} className="compound-tab-icon text-text-muted shrink-0" />
      ) : null}
      <span className="compound-tab-trigger-label">{children}</span>
      {badge ? (
        <span className="compound-tab-trigger-badge px-1.5 py-0.5 rounded-xs bg-surface border border-border-subtle font-display text-[10px] font-semibold tracking-wider text-text-muted">
          {badge}
        </span>
      ) : null}
    </button>
  )
}

function TabsPanel({ value, className = '', children }) {
  const { groupId, defaultValue } = useContext(TabsContext)
  const isSelected = value === defaultValue
  const triggerId = `${groupId}-tab-${value}`
  const panelId = `${groupId}-panel-${value}`

  return (
    <div
      role="tabpanel"
      id={panelId}
      aria-labelledby={triggerId}
      className={`compound-tab-panel${isSelected ? ' active' : ''} ${className}`.trim()}
      data-tab-panel={value}
      data-tab-group={groupId}
      hidden={!isSelected}
    >
      {children}
    </div>
  )
}

Tabs.List = TabsList
Tabs.Trigger = TabsTrigger
Tabs.Panel = TabsPanel

export default Tabs

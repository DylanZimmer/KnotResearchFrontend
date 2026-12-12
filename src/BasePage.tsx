import { useRef, useState } from 'react'
import './App.css'
import RunExperiment from './RunExperiment'
import SeeExperiment from './SeeExperiment'
import SetAIExperiment from './SetAIExperiment'
import VisualComponent from './VisualComponent'

type FixedPage = 'visual-component' | 'run-experiment' | 'set-ai-experiment'
type SeeTab = { id: string; experimentId: number | null }

const fixedTabs: { id: FixedPage; label: string }[] = [
  { id: 'visual-component', label: 'Visual Component' },
  { id: 'run-experiment', label: 'Run Experiment' },
  { id: 'set-ai-experiment', label: 'Set AI Experiment' },
]

function BasePage() {
  const [activePage, setActivePage] = useState<string>('visual-component')
  const nextSeeTab = useRef(2)
  const [seeTabs, setSeeTabs] = useState<SeeTab[]>([{ id: 'see-experiment-1', experimentId: null }])

  const addSeeTab = () => {
    const id = `see-experiment-${nextSeeTab.current++}`
    setSeeTabs(tabs => [...tabs, { id, experimentId: null }])
    setActivePage(id)
  }
  const closeSeeTab = (id: string) => {
    const at = seeTabs.findIndex(tab => tab.id === id)
    const remaining = seeTabs.filter(tab => tab.id !== id)
    setSeeTabs(remaining)
    if (activePage === id) setActivePage(remaining[Math.max(0, at - 1)]?.id ?? 'run-experiment')
  }

  const tabButton = (id: string, label: string) => (
    <button
      key={id}
      id={`${id}-tab`}
      type="button"
      role="tab"
      className={`page_tab${activePage === id ? ' page_tab--active' : ''}`}
      aria-controls={`${id}-panel`}
      aria-selected={activePage === id}
      onClick={() => setActivePage(id)}
    >
      {label}
    </button>
  )

  return (
    <main className="base_page">
      <nav className="page_tabs" aria-label="Application pages" role="tablist">
        {fixedTabs.map(tab => tabButton(tab.id, tab.label))}
        {seeTabs.map(tab => (
          <span key={tab.id} className={`page_tab_group${activePage === tab.id ? ' page_tab_group--active' : ''}`}>
            {tabButton(tab.id, tab.experimentId === null ? 'See Experiment' : `See Experiment ${tab.experimentId}`)}
            {seeTabs.length > 1 && (
              <button type="button" className="page_tab_close" aria-label="Close this See Experiment tab"
                onClick={() => closeSeeTab(tab.id)}>×</button>
            )}
          </span>
        ))}
        <button type="button" className="page_tab page_tab_add" aria-label="Open another See Experiment tab"
          title="Open another See Experiment tab" onClick={addSeeTab}>+</button>
      </nav>

      <section
        id="visual-component-panel"
        className="page_content"
        role="tabpanel"
        aria-labelledby="visual-component-tab"
        hidden={activePage !== 'visual-component'}
      >
        <VisualComponent />
      </section>
      <section
        id="run-experiment-panel"
        className="page_content"
        role="tabpanel"
        aria-labelledby="run-experiment-tab"
        hidden={activePage !== 'run-experiment'}
      >
        <RunExperiment />
      </section>
      <section
        id="set-ai-experiment-panel"
        className="page_content"
        role="tabpanel"
        aria-labelledby="set-ai-experiment-tab"
        hidden={activePage !== 'set-ai-experiment'}
      >
        <SetAIExperiment />
      </section>
      {seeTabs.map(tab => (
        <section
          key={tab.id}
          id={`${tab.id}-panel`}
          className="page_content"
          role="tabpanel"
          aria-labelledby={`${tab.id}-tab`}
          hidden={activePage !== tab.id}
        >
          <SeeExperiment
            tabKey={tab.id}
            onExperimentLoaded={experimentId =>
              setSeeTabs(tabs => tabs.map(t => (t.id === tab.id ? { ...t, experimentId } : t)))}
          />
        </section>
      ))}
    </main>
  )
}

export default BasePage

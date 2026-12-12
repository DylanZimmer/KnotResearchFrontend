import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import * as api from '../services/api';
import { invariantTypes } from '../services/types';
import type { InvariantType, Invariants, KnotNotation, RolfKnotNames } from '../services/types';
import * as ui from '../services/ui';
import { buildSvg } from '../services/buildSvg';
import { geometryToNotation } from '../services/geometryNotation';
import { invariantLabels } from '../services/experiment';
import { highlightCss } from '../services/notationQueries';
import MovesPanel from './MovesPanel';
import type { MoveOptions } from './MovesPanel';

type HistoryEntry = { label: string; before: KnotNotation };
type InvariantState = { values: Invariants['values']; source: 'stored' | 'calculated' };

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Draw a notation, turning a layout failure into a message instead of a crash. */
function drawNotation(notation: KnotNotation | null): { svg: string; error: string | null } {
  if (!notation) return { svg: '', error: null };
  try {
    return { svg: buildSvg(notation), error: null };
  } catch (error) {
    return { svg: '', error: `This diagram can't be drawn: ${errorText(error, 'unknown layout error')}` };
  }
}

function VisualComponent() {
  const [rolfNames, setRolfNames] = useState<RolfKnotNames>([]);
  const [rolfNamesLoading, setRolfNamesLoading] = useState(true);
  const [panelMode, setPanelMode] = useState<ui.PanelMode>('both');
  const [numCrossings, setNumCrossings] = useState('3');
  const [rolfIndex, setRolfIndex] = useState('1');
  const [reload, setReload] = useState(0);
  const [knotId, setKnotId] = useState<number | null>(null);
  const [knotLoading, setKnotLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // The FullNotation being shown, the one it started as, and how it got from one to the other.
  const [notation, setNotation] = useState<KnotNotation | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [notationVersion, setNotationVersion] = useState(0);
  const [activeMove, setActiveMove] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const operationInFlight = useRef(false);

  const [storedSvg, setStoredSvg] = useState<string | null>(null);
  const [showStored, setShowStored] = useState(false);
  const [storedLoading, setStoredLoading] = useState(false);
  const [storedError, setStoredError] = useState<string | null>(null);

  const [invariants, setInvariants] = useState<InvariantState | null>(null);
  const [invariantsLoading, setInvariantsLoading] = useState(false);
  const [invariantsError, setInvariantsError] = useState<string | null>(null);
  const [selectedInvariants, setSelectedInvariants] = useState<InvariantType[]>([...invariantTypes]);
  const [isEditingInvariants, setIsEditingInvariants] = useState(false);
  const invariantRequest = useRef(0);

  const [options, setOptions] = useState<MoveOptions>({ boundaries: [], triangles: [], twists: [], pokes: [] });
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [optionsReload, setOptionsReload] = useState(0);
  const [highlight, setHighlight] = useState<{ strands: number[]; crossings: number[] }>({ strands: [], crossings: [] });

  const knotName = `${numCrossings}_${rolfIndex}`;
  const drawing = useMemo(() => drawNotation(notation), [notation]);

  useEffect(() => {
    let cancelled = false;
    api.fetchRolfNames()
      .then(names => { if (!cancelled) setRolfNames(names); })
      .catch(error => { if (!cancelled) setLoadError(errorText(error, 'Failed to load knot names')); })
      .finally(() => { if (!cancelled) setRolfNamesLoading(false); });
    return () => { cancelled = true; };
  }, [reload]);

  // Load the selected knot: its FullNotation and its stored invariants.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setKnotLoading(true);
      setLoadError(null);
      setMoveError(null);
      setNotation(null);
      setHistory([]);
      setStoredSvg(null);
      setShowStored(false);
      setStoredError(null);
      setInvariants(null);
      setInvariantsError(null);
      invariantRequest.current++;
      try {
        const id = await api.fetchKnotId(numCrossings, rolfIndex);
        if (cancelled) return;
        setKnotId(id);
        let loaded: KnotNotation;
        try {
          loaded = await api.fetchFullNotation(id);
        } catch (notationError) {
          // Older data without a stored FullNotation: rebuild it from the stored drawing.
          try {
            loaded = geometryToNotation(await api.fetchStoredGeometry(id), id);
          } catch {
            throw notationError;
          }
        }
        if (cancelled) return;
        setNotation(loaded);
        setNotationVersion(version => version + 1);
        try {
          const stored = await api.fetchInvariantInfo(id);
          if (!cancelled) setInvariants({ values: stored.values ?? {}, source: 'stored' });
        } catch (error) {
          if (!cancelled) setInvariantsError(errorText(error, 'Failed to load invariants'));
        }
      } catch (error) {
        if (!cancelled) setLoadError(errorText(error, 'Failed to load knot data'));
      } finally {
        if (!cancelled) setKnotLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [numCrossings, rolfIndex, reload]);

  // Regions and slideable triangles for the poke / slide / saddle pickers.
  useEffect(() => {
    let cancelled = false;
    setOptions({ boundaries: [], triangles: [], twists: [], pokes: [] });
    setOptionsError(null);
    if (!notation) return;
    setOptionsLoading(true);
    api.fetchMoveOptions(notation)
      .then(value => { if (!cancelled) setOptions(value); })
      .catch(error => { if (!cancelled) setOptionsError(errorText(error, 'Unable to load move options')); })
      .finally(() => { if (!cancelled) setOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [notation, optionsReload]);

  /** Recalculate invariants for a changed diagram (the stored ones only describe the original). */
  const recalculateInvariants = useCallback((next: KnotNotation) => {
    const request = ++invariantRequest.current;
    setInvariantsLoading(true);
    setInvariantsError(null);
    api.calculateInvariants(next)
      .then(result => { if (request === invariantRequest.current) setInvariants({ values: result.values ?? {}, source: 'calculated' }); })
      .catch(error => {
        if (request !== invariantRequest.current) return;
        setInvariants(null);
        setInvariantsError(`Invariants for the changed diagram are unavailable: ${errorText(error, 'calculation failed')}`);
      })
      .finally(() => { if (request === invariantRequest.current) setInvariantsLoading(false); });
  }, []);

  const showNotation = useCallback((next: KnotNotation, nextHistory: HistoryEntry[]) => {
    setNotation(next);
    setHistory(nextHistory);
    setNotationVersion(version => version + 1);
    setShowStored(false);
    if (nextHistory.length === 0 && knotId !== null) {
      // Back to the original knot: use its stored invariants again.
      invariantRequest.current++;
      setInvariantsLoading(false);
      api.fetchInvariantInfo(knotId)
        .then(stored => setInvariants({ values: stored.values ?? {}, source: 'stored' }))
        .catch(() => recalculateInvariants(next));
    } else {
      recalculateInvariants(next);
    }
  }, [knotId, recalculateInvariants]);

  async function handleMove(move: api.NotationMove) {
    if (!notation || knotLoading || operationInFlight.current) return;
    operationInFlight.current = true;
    const label = api.describeNotationMove(move);
    setActiveMove(label);
    setMoveError(null);
    try {
      const next = await api.applyNotationMove(notation, move);
      showNotation(next, [...history, { label, before: notation }]);
    } catch (error) {
      setMoveError(errorText(error, `Failed to apply ${label}`));
    } finally {
      operationInFlight.current = false;
      setActiveMove(null);
    }
  }

  function undo() {
    const last = history[history.length - 1];
    if (last && !operationInFlight.current) showNotation(last.before, history.slice(0, -1));
  }

  function resetToOriginal() {
    if (history.length && !operationInFlight.current) showNotation(history[0].before, []);
  }

  async function toggleStoredDrawing() {
    if (showStored) { setShowStored(false); return; }
    if (storedSvg) { setShowStored(true); return; }
    if (knotId === null) return;
    setStoredLoading(true);
    setStoredError(null);
    try {
      const svg = buildSvg(await api.fetchStoredGeometry(knotId));
      setStoredSvg(svg);
      setShowStored(true);
    } catch (error) {
      setStoredError(errorText(error, 'Failed to load the stored drawing'));
    } finally {
      setStoredLoading(false);
    }
  }

  const onHighlight = useCallback((strands: number[], crossings: number[]) => setHighlight({ strands, crossings }), []);

  function handleKnotSubmit(nextNumCrossings: string, nextRolfIndex: string) {
    if (knotLoading || operationInFlight.current) return;
    if (nextNumCrossings === numCrossings && nextRolfIndex === rolfIndex) return;
    setNumCrossings(nextNumCrossings);
    setRolfIndex(nextRolfIndex);
  }

  function toggleInvariant(type: InvariantType) {
    setSelectedInvariants(current => current.includes(type) ? current.filter(t => t !== type) : [...current, type]);
  }

  function renderInvariantSelector() {
    return (
      <div className="selector_panel">
        <div className="selector_intro">Choose which invariants should appear in the invariants panel.</div>
        <div className="invariant_selector_list">
          {invariantTypes.map(type => (
            <label key={type} className="invariant_selector_item">
              <input type="checkbox" checked={selectedInvariants.includes(type)} onChange={() => toggleInvariant(type)} />
              <span>{invariantLabels[type]}</span>
            </label>
          ))}
        </div>
        <button type="button" className="panel_button panel_button--selector" onClick={() => setSelectedInvariants([...invariantTypes])}>Show all</button>
        <button type="button" className="panel_button panel_button--selector" onClick={() => setIsEditingInvariants(false)}>Done</button>
      </div>
    );
  }

  function renderInvariants() {
    let body;
    if (invariantsError) body = <p className="knot_status">{invariantsError}</p>;
    else if (!invariants) body = <p className="knot_status">{knotLoading || invariantsLoading ? 'Loading invariants...' : 'No invariants loaded.'}</p>;
    else if (selectedInvariants.length === 0) body = <p className="knot_status">No invariants selected.</p>;
    else body = (
      <div className="invariants_list">
        <p className="invariant_source">
          {invariantsLoading ? 'Recalculating for the current diagram...'
            : invariants.source === 'stored' ? `Stored invariants for ${knotName}` : 'Calculated for the current diagram'}
        </p>
        {selectedInvariants.map(type => (
          <div key={type} className="invariant_row">
            <div className="invariant_name">{invariantLabels[type]}</div>
            <div className="invariant_value">{invariants.values[type] === undefined ? '—' : String(invariants.values[type])}</div>
          </div>
        ))}
      </div>
    );
    return (
      <div className="invariants_panel_wrap">
        {body}
        <button type="button" className="panel_button panel_button--selector" onClick={() => setIsEditingInvariants(true)}>Change shown invariants</button>
      </div>
    );
  }

  function renderMoves() {
    if (!notation) return <p className="knot_status">{knotLoading ? 'Loading knot...' : 'No knot loaded.'}</p>;
    return (
      <div className="moves_panel">
        <div className="move_history">
          <div className="move_history_header">
            <span>{history.length === 0 ? `Original ${knotName}` : `${history.length} move${history.length === 1 ? '' : 's'} from ${knotName}`}</span>
            <button type="button" className="panel_button" disabled={!history.length || activeMove !== null} onClick={undo}>Undo</button>
            <button type="button" className="panel_button" disabled={!history.length || activeMove !== null} onClick={resetToOriginal}>Reset</button>
          </div>
          {history.length > 0 && <ol className="move_history_list">{history.map((entry, index) => <li key={index}>{entry.label}</li>)}</ol>}
        </div>
        {moveError && <p className="move_feedback" role="alert">{moveError}</p>}
        {activeMove && <p className="move_hint" role="status">Applying {activeMove}...</p>}
        <MovesPanel
          key={notationVersion}
          notation={notation}
          options={options}
          optionsLoading={optionsLoading}
          optionsError={optionsError}
          onRetryOptions={() => setOptionsReload(value => value + 1)}
          busy={knotLoading || activeMove !== null}
          onMove={move => void handleMove(move)}
          onHighlight={onHighlight}
        />
      </div>
    );
  }

  function renderPanelContent(kind: ui.PanelKind) {
    if (rolfNamesLoading) return <p className="knot_status">Loading knot options...</p>;
    return kind === 'moves' ? renderMoves() : renderInvariants();
  }

  const svg = showStored && storedSvg ? storedSvg : drawing.svg;
  const svgCss = showStored ? '' : highlightCss('.knot_svg', highlight.strands, highlight.crossings);

  return (
    <div className="background visual_background">
      {knotLoading && (
        <div className="database_notice" role="status">
          This site is hosted on a free plan that goes to sleep when it's inactive, so it can take a while to load.
          Instructions for running it locally can be found{' '}
          <a href="https://github.com/DylanZimmer/KnotResearch" target="_blank" rel="noopener noreferrer">here</a>.
        </div>
      )}
      {!knotLoading && loadError && (
        <div className="database_notice database_notice--error" role="alert">
          <span>{loadError}</span>
          <button type="button" onClick={() => setReload(value => value + 1)}>Retry loading knot</button>
        </div>
      )}
      <div className="container">
        <div className="knot_box">
          <fieldset className="knot_picker_fieldset" disabled={knotLoading || activeMove !== null}>
            <ui.KnotPicker
              rolfNames={rolfNames}
              rolfNamesLoading={rolfNamesLoading}
              numCrossings={numCrossings}
              rolfIndex={rolfIndex}
              onSubmit={handleKnotSubmit}
            />
          </fieldset>
          {notation && history.length === 0 && (
            <div className="knot_view_toggle">
              <button type="button" className="panel_button" disabled={storedLoading} onClick={() => void toggleStoredDrawing()}>
                {storedLoading ? 'Loading drawing...' : showStored ? 'Show notation drawing' : 'Show stored drawing'}
              </button>
              {storedError && <span role="alert">{storedError}</span>}
            </div>
          )}
          {svg ? (
            <div className="knot_svg">
              {svgCss && <style>{svgCss}</style>}
              <div className="knot_svg_canvas" dangerouslySetInnerHTML={{ __html: svg }} />
            </div>
          ) : (
            <p className="knot_status">
              {knotLoading ? 'Loading knot data...' : drawing.error ?? loadError ?? 'No knot loaded.'}
            </p>
          )}
        </div>
        {isEditingInvariants ? (
          <div className="right_col">
            <div className="invariants_box panel_box panel_box--single">
              <div className="panel_header">shown invariants</div>
              <div className="panel_body">{renderInvariantSelector()}</div>
            </div>
          </div>
        ) : panelMode === 'both' ? (
          <div className="right_col right_col--split">
            <ui.ResizablePanelStack movesContent={renderPanelContent('moves')} invariantsContent={renderPanelContent('invariants')} />
            <ui.MovesOrInvariantButtons panelMode={panelMode} setPanelMode={setPanelMode} />
          </div>
        ) : (
          <div className="right_col">
            <div className={`${panelMode}_box panel_box panel_box--single`}>
              <div className="panel_header">{panelMode}</div>
              <div className="panel_body">{renderPanelContent(panelMode)}</div>
            </div>
            <ui.MovesOrInvariantButtons panelMode={panelMode} setPanelMode={setPanelMode} />
          </div>
        )}
      </div>
    </div>
  );
}

export default VisualComponent;

import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Modal, useBrowser, useSaved } from './browser';

const PAGE_SIZE = 20;
const csvCell = value => {
  const text = String(value ?? '');
  return `"${(/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`;
};

export function exportCsv(name, columns, rows) {
  const text = [columns.map(column => csvCell(column.label)), ...rows.map(row => columns.map(column => csvCell(column.value(row))))].map(row => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = `${name}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useFilters() {
  const { path, search, go } = useBrowser();
  const params = new URLSearchParams(search);
  const change = (updates, replace = true) => {
    const next = new URLSearchParams(search);
    Object.entries(updates).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    go(`${path}${next.size ? `?${next}` : ''}`, replace);
  };
  return { params, change, path, go };
}

export function FilterPanel({ title = 'Filters', fields }) {
  const { params, change, path, go } = useFilters();
  const user = useSelector(state => state.auth.user);
  const [views, save] = useSaved(`views:${user?.role}:${user?.email}:${path}`, {});
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const active = fields.filter(field => params.get(field.key));
  const selection = Object.fromEntries(active.map(field => [field.key, params.get(field.key)]));
  return <aside className="fw-panel fw-filters" aria-label={title}>
    <h2>{title}</h2>
    {fields.map(field => <label key={field.key}>{field.label}
      {field.options ? <select value={params.get(field.key) || ''} onChange={event => change({ [field.key]: event.target.value })}>
        <option value="">All</option>{field.options.map(option => <option key={option}>{option}</option>)}
      </select> : <input type={field.type || 'search'} value={params.get(field.key) || ''} onChange={event => change({ [field.key]: event.target.value })} />}
    </label>)}
    {fields.some(field => field.key === 'from') && <details><summary>Date presets</summary><div className="fw-row">{[7, 30].map(days => <button key={days} onClick={() => {
      const end = new Date(); const start = new Date(end); start.setDate(start.getDate() - days + 1);
      const day = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
      change({ from: day(start), to: day(end) });
    }}>Last {days} days</button>)}</div></details>}
    {active.length > 0 && <div className="fw-row" aria-label="Active filters">{active.map(field => <button type="button" className="fw-chip" key={field.key} aria-label={`Remove ${field.label} filter`} onClick={() => change({ [field.key]: '' })}>{field.label}: {params.get(field.key)} ×</button>)}
      <button type="button" onClick={() => change(Object.fromEntries(fields.map(field => [field.key, ''])))}>Clear filters</button></div>}
    <details className="fw-saved"><summary>Saved views</summary>
      {Object.entries(views).map(([label, filters]) => <div key={label} className="fw-row fw-between"><button onClick={() => {
        const query = new URLSearchParams(filters).toString(); go(`${path}${query ? `?${query}` : ''}`);
      }}>{label}</button><button aria-label={`Remove saved view ${label}`} onClick={() => { const next = { ...views }; delete next[label]; save(next); }}>×</button></div>)}
      {!Object.keys(views).length && <p>No saved views yet.</p>}
    </details>
    <button type="button" disabled={!active.length} onClick={() => { setName(''); setNaming(true); }}>Save current view</button>
    {naming && <Modal title="Save current view" onClose={() => setNaming(false)}><form onSubmit={event => { event.preventDefault(); if (name.trim()) { save({ ...views, [name.trim()]: selection }); setNaming(false); } }}>
      <label>View name<input autoFocus required maxLength={60} value={name} onChange={event => setName(event.target.value)} /></label><button className="fw-primary">Save</button>
    </form></Modal>}
  </aside>;
}

export default function DataTable({ name, columns, rows, actions, bulkActions, initialOrder, empty = 'No matching records.', loading = false, error, onRetry }) {
  const [sort, setSort] = useState(initialOrder || null);
  const [selection, select] = useState([]);
  const [page, setPage] = useState(0);
  const [contextRow, setContextRow] = useState(null);
  const { search } = useBrowser();
  const checkbox = useRef(null);
  const ordered = !sort ? rows : [...rows].sort((a, b) => {
    const column = columns.find(value => value.key === sort.key);
    const left = (column.sortValue || column.value)(a); const right = (column.sortValue || column.value)(b);
    return (typeof left === 'number' && typeof right === 'number' ? left - right : String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true })) * sort.dir;
  });
  const selected = ordered.filter(row => selection.includes(String(row.id)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = ordered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const all = rows.length > 0 && selected.length === rows.length;
  useEffect(() => { if (checkbox.current) checkbox.current.indeterminate = selected.length > 0 && !all; }, [selected.length, all]);
  useEffect(() => { select([]); setPage(0); }, [search]);
  if (loading && !rows.length) return <div className="fw-skeleton" role="status">Loading {name}…</div>;
  const exported = selected.length ? selected : ordered;
  return <section className="fw-table-panel" aria-label={name}>
    {error && <p className="fw-error" role="alert">{error} {onRetry && <button onClick={onRetry}>Retry</button>}</p>}
    <div className="fw-table-tools fw-row fw-between">
      <span aria-live="polite">{selected.length ? `${selected.length} selected` : `${rows.length} records`} · current view</span>
      <div className="fw-row">
        {selected.length > 0 && bulkActions?.(selected, () => select([]))}
        {selected.length > 0 && <button onClick={() => select([])}>Clear selection</button>}
        <button disabled={!exported.length} onClick={() => exportCsv(name, columns, exported)}>Export CSV</button>
        <button disabled={!exported.length} onClick={() => window.print()}>Print / PDF</button>
      </div>
    </div>
    {rows.length ? <>
      <div className="fw-table-scroll" tabIndex={0} aria-label={`Scroll ${name} table`}>
        <table><thead><tr><th scope="col" className="fw-select"><input ref={checkbox} type="checkbox" aria-label="Select all filtered rows" checked={all} onChange={() => select(all ? [] : rows.map(row => String(row.id)))} /></th>
          {columns.map(column => <th key={column.key} scope="col" aria-sort={sort?.key === column.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => { setSort({ key: column.key, dir: sort?.key === column.key ? -sort.dir : 1 }); setPage(0); }}>{column.label}{sort?.key === column.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button></th>)}
          {actions && <th scope="col">Actions</th>}</tr></thead>
          <tbody>{visible.map(row => <tr key={row.id} data-selected={selection.includes(String(row.id))} onContextMenu={actions ? event => {
            if (event.target.closest('input, a, button, select, textarea')) return;
            event.preventDefault(); setContextRow(row);
          } : undefined}>
            <td className="fw-select"><input type="checkbox" aria-label={`Select ${row.name || row.id}`} checked={selection.includes(String(row.id))} onChange={event => select(event.target.checked ? [...selection, String(row.id)] : selection.filter(id => id !== String(row.id)))} /></td>
            {columns.map(column => <td key={column.key}>{column.render ? column.render(row) : column.value(row)}</td>)}
            {actions && <td><button type="button" aria-label={`Actions for ${row.name || row.id}`} onClick={() => setContextRow(row)}>⋯</button></td>}
          </tr>)}</tbody>
        </table>
      </div>
      {pages > 1 && <div className="fw-table-tools fw-row"><button disabled={!current} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current + 1} of {pages}</span><button disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>Next</button></div>}
      <div className="fw-print"><h2>{name}</h2><table><thead><tr>{columns.map(column => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{exported.map(row => <tr key={row.id}>{columns.map(column => <td key={column.key}>{column.value(row)}</td>)}</tr>)}</tbody></table></div>
    </> : <p className="fw-empty">{empty}</p>}
    {contextRow && <Modal title={`Actions · ${contextRow.name || contextRow.id}`} onClose={() => setContextRow(null)}><div className="fw-row">{actions(contextRow, () => setContextRow(null))}</div></Modal>}
  </section>;
}

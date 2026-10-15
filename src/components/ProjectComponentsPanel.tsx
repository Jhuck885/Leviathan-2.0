'use client';

import { useState } from 'react';

type Component = {
  id: string;
  manufacturer: string;
  partNumber: string;
  description: string;
  quantity: number;
  tag: string | null;
  section: string | null;
};
type RowError = { rowNumber: number; message: string };

export function ProjectComponentsPanel() {
  const [project, setProject] = useState('');
  const [loaded, setLoaded] = useState<string | null>(null);
  const [components, setComponents] = useState<Component[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);

  const url = (p: string) => `/api/projects/${encodeURIComponent(p.trim())}/components`;

  async function load(p = project) {
    if (!p.trim()) return;
    setBusy(true);
    setMessage(null);
    setRowErrors([]);
    try {
      const res = await fetch(url(p));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to load');
      setComponents(data.components);
      setLoaded(data.projectNumber);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!project.trim() || !file) return;
    if (loaded === project.trim() && components.length && !confirm('Replace the existing component list for this project?')) return;
    setBusy(true);
    setMessage(null);
    setRowErrors([]);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch(url(project), { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRowErrors(data.errors || []);
        throw new Error(data.error || 'Import failed');
      }
      setMessage(`Imported ${data.imported} component(s).`);
      await load(project);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-mci-border rounded-md p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-gray-600">
          Project number
          <input
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="block mt-1 border border-gray-300 rounded px-2 py-1 text-sm"
            placeholder="e.g. 12345"
          />
        </label>
        <button type="button" disabled={busy || !project.trim()} onClick={() => load()} className="text-xs font-semibold px-3 py-1.5 rounded border border-gray-300">
          View list
        </button>
        <input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-xs" />
        <button type="button" disabled={busy || !project.trim() || !file} onClick={upload} className="text-xs font-semibold px-3 py-1.5 rounded bg-mci-red text-white disabled:opacity-50">
          Import
        </button>
      </div>

      {message && <p className="text-sm text-mci-charcoal">{message}</p>}
      {rowErrors.length > 0 && (
        <ul className="text-xs text-red-700 list-disc pl-5 max-h-48 overflow-auto">
          {rowErrors.map((e, i) => (
            <li key={i}>{e.rowNumber > 0 ? `Row ${e.rowNumber}: ` : ''}{e.message}</li>
          ))}
        </ul>
      )}

      {loaded && (
        <div className="overflow-x-auto">
          <p className="text-xs text-gray-500 mb-2">
            {components.length} component(s) for project {loaded}
          </p>
          {components.length > 0 && (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left border-b">
                  {['Manufacturer', 'Part number', 'Description', 'Qty', 'Tag', 'Section'].map((h) => (
                    <th key={h} className="py-1 pr-3 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {components.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-1 pr-3">{c.manufacturer}</td>
                    <td className="py-1 pr-3">{c.partNumber}</td>
                    <td className="py-1 pr-3">{c.description}</td>
                    <td className="py-1 pr-3">{c.quantity}</td>
                    <td className="py-1 pr-3">{c.tag ?? ''}</td>
                    <td className="py-1 pr-3">{c.section ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

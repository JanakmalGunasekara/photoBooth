import { useState, useEffect, useRef } from 'react';

export default function LutSettings({ apiBase }) {
  const [files, setFiles] = useState([]);
  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(null);
  const [intensity, setIntensity] = useState(100);
  const [status, setStatus] = useState('');
  const debounceRef = useRef(null);

  const load = async () => {
    try {
      const r = await fetch(`${apiBase}/api/luts`);
      if (r.ok) {
        const d = await r.json();
        setFiles(d.files || []);
        setEnabled(!!d.lutEnabled);
        setActive(d.activeLut || null);
        setIntensity(d.lutIntensity ?? 100);
      }
    } catch (e) { setStatus('Failed to load LUT settings'); }
  };

  useEffect(() => { load(); }, [apiBase]);

  const pushSettings = (e, a, i) => {
    fetch(`${apiBase}/api/luts/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lutEnabled: e, activeLut: a, lutIntensity: i })
    }).catch(() => setStatus('Failed to save settings'));
  };

  const onToggle = (v) => { setEnabled(v); pushSettings(v, active, intensity); };
  const onPreset = (v) => { const a = v || null; setActive(a); pushSettings(enabled, a, intensity); };
  const onIntensity = (v) => {
    setIntensity(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => pushSettings(enabled, active, v), 150);
  };

  const onUpload = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    setStatus('Uploading...');
    const fd = new FormData(); fd.append('file', file);
    try {
      const r = await fetch(`${apiBase}/api/luts/upload`, { method: 'POST', body: fd });
      const d = await r.json();
      if (d.filename) { await load(); setActive(d.filename); pushSettings(enabled, d.filename, intensity); setStatus('Uploaded ' + d.filename); }
      else setStatus(d.error || 'Upload failed');
    } catch (err) { setStatus('Upload failed'); }
    e.target.value = '';
  };

  const onDelete = async () => {
    if (!active) return;
    if (!window.confirm('Delete ' + active + '?')) return;
    try {
      await fetch(`${apiBase}/api/luts/${encodeURIComponent(active)}`, { method: 'DELETE' });
      setActive(null); await load(); pushSettings(false, null, intensity); setEnabled(false); setStatus('Deleted');
    } catch (e) { setStatus('Delete failed'); }
  };

  return (
    <div className="lut-settings">
      <div className="lut-settings-row">
        <label className="lut-toggle">
          <input type="checkbox" checked={enabled} onChange={e => onToggle(e.target.checked)} />
          Enable Color Preset (.cube LUT)
        </label>
      </div>
      <div className="lut-settings-row">
        <label>Preset:</label>
        <select value={active || ''} onChange={e => onPreset(e.target.value)} className="setting-input">
          <option value="">None</option>
          {files.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <label className="upload-btn" style={{position:'relative', overflow:'hidden'}}>
          Browse...
          <input type="file" accept=".cube" onChange={onUpload} style={{position:'absolute', left:0, top:0, width:'100%', height:'100%', opacity:0, cursor:'pointer'}} />
        </label>
        <button onClick={onDelete} disabled={!active} className="setting-btn">Delete</button>
      </div>
      <div className="lut-settings-row lut-intensity-row">
        <label>Intensity</label>
        <span className="lut-intensity-badge">{intensity}%</span>
        <input type="range" className="lut-range" min="0" max="100" value={intensity} onChange={e => onIntensity(parseInt(e.target.value))} />
      </div>
      {status && <div className="lut-status">{status}</div>}
    </div>
  );
}

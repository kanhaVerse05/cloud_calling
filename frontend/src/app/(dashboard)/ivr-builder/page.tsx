'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  Connection,
  Edge,
  Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Save, Rocket, Plus, Upload, Mic, Square, RotateCcw } from 'lucide-react';
import { apiFetch } from '@/lib/api';

const IVR_NODE_PALETTE = [
  { type: 'INCOMING_CALL', label: 'Incoming Call' },
  { type: 'ANSWER_CALL', label: 'Answer Call' },
  { type: 'PLAY_WELCOME', label: 'Play Welcome Audio' },
  { type: 'LANGUAGE_SELECTION', label: 'Language Selection' },
  { type: 'KEYPAD_INPUT', label: 'Keypad Input (0-9)' },
  { type: 'DEPARTMENT_SELECTION', label: 'Department Selection' },
  { type: 'AGENT_EXTENSION', label: 'Agent Extension' },
  { type: 'CALL_QUEUE', label: 'Call Queue' },
  { type: 'BUSINESS_HOURS', label: 'Business Hours' },
  { type: 'HOLIDAY_CONDITION', label: 'Holiday Condition' },
  { type: 'AUDIO_PLAYBACK', label: 'Audio Playback' },
  { type: 'INVALID_INPUT', label: 'Invalid Input' },
  { type: 'NO_INPUT_TIMEOUT', label: 'No Input Timeout' },
  { type: 'REPEAT_MENU', label: 'Repeat Menu' },
  { type: 'VOICEMAIL', label: 'Voicemail' },
  { type: 'CALL_DISCONNECT', label: 'Call Disconnect' },
];

export default function IvrBuilderPage() {
  const [flows, setFlows] = useState<any[]>([]);
  const [activeFlow, setActiveFlow] = useState<any>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [compiledPreview, setCompiledPreview] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const loadFlows = useCallback(async () => {
    try {
      const list = await apiFetch<any[]>('/ivr/flows');
      setFlows(list);
      if (list.length > 0 && !activeFlow) {
        selectFlow(list[0]);
      }
    } catch {
      // backend offline fallback
    }
  }, [activeFlow]);

  const selectFlow = (flow: any) => {
    setActiveFlow(flow);
    setNodes(
      (flow.nodes || []).map((n: any) => ({
        id: n.nodeKey,
        position: { x: n.positionX, y: n.positionY },
        data: { label: `${n.label} [${n.type}]`, rawLabel: n.label, ivrType: n.type, config: n.config || {} },
        style: {
          background: '#111820',
          color: '#f8fafc',
          border: '1px solid #10b981',
          borderRadius: '10px',
          fontSize: '12px',
          padding: '8px 12px',
        },
      })),
    );
    setEdges(
      (flow.connections || []).map((e: any) => ({
        id: e.edgeKey,
        source: e.sourceNode,
        target: e.targetNode,
        sourceHandle: e.sourceHandle || undefined,
        label: e.label || e.sourceHandle || '',
        animated: true,
        style: { stroke: '#10b981' },
      })),
    );
  };

  useEffect(() => {
    loadFlows();
  }, [loadFlows]);

  const onConnect = useCallback(
    (params: Connection) => {
      const digit = prompt('Optional keypad digit (0-9) or branch label (leave blank for direct flow):') || '';
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e-${Date.now()}`,
            sourceHandle: digit || undefined,
            label: digit ? `Press ${digit}` : '',
            animated: true,
            style: { stroke: '#10b981' },
          },
          eds,
        ),
      );
    },
    [setEdges],
  );

  const addPaletteNode = (type: string, label: string) => {
    const id = `n-${Date.now()}`;
    setNodes((nds) => [
      ...nds,
      {
        id,
        position: { x: 220 + Math.random() * 140, y: 120 + nds.length * 45 },
        data: { label: `${label} [${type}]`, rawLabel: label, ivrType: type, config: {} },
        style: {
          background: '#111820',
          color: '#f8fafc',
          border: '1px solid #10b981',
          borderRadius: '10px',
          fontSize: '12px',
          padding: '8px 12px',
        },
      },
    ]);
  };

  const saveDraft = async () => {
    if (!activeFlow) return;
    setStatusMsg('Saving draft...');
    try {
      await apiFetch(`/ivr/flows/${activeFlow.id}/draft`, {
        method: 'PUT',
        body: JSON.stringify({
          nodes: nodes.map((n) => ({
            nodeKey: n.id,
            type: (n.data as any).ivrType || 'AUDIO_PLAYBACK',
            label: (n.data as any).rawLabel || (n.data as any).label,
            positionX: n.position.x,
            positionY: n.position.y,
            config: (n.data as any).config || {},
          })),
          edges: edges.map((e) => ({
            edgeKey: e.id,
            sourceNode: e.source,
            targetNode: e.target,
            sourceHandle: e.sourceHandle || (typeof e.label === 'string' ? e.label.replace('Press ', '') : null),
            label: typeof e.label === 'string' ? e.label : null,
          })),
        }),
      });
      setStatusMsg('Draft saved to PostgreSQL.');
    } catch (err) {
      setStatusMsg(`Save failed: ${(err as Error).message}`);
    }
  };

  const publishFlow = async () => {
    if (!activeFlow) return;
    await saveDraft();
    setStatusMsg('Compiling validated Asterisk dialplan & publishing...');
    try {
      const res = await apiFetch(`/ivr/flows/${activeFlow.id}/publish`, { method: 'POST' });
      setCompiledPreview(res.compiledDialplan || '');
      setStatusMsg(
        `Published v${res.version?.versionNumber}! Asterisk dialplan reloaded: ${res.asteriskReloaded ? 'YES' : 'Queued'}`,
      );
      loadFlows();
    } catch (err) {
      setStatusMsg(`Publish failed: ${(err as Error).message}`);
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('name', file.name);
    setStatusMsg('Uploading & converting audio to Asterisk 8kHz mono WAV...');
    try {
      const res = await apiFetch('/ivr/audio/upload', { method: 'POST', body: fd });
      setStatusMsg(`Audio ready: ${res.asteriskSoundPath}`);
    } catch (err) {
      setStatusMsg(`Audio upload failed: ${(err as Error).message}`);
    }
  };

  const toggleMicRecord = async () => {
    if (isRecordingMic) {
      recorderRef.current?.stop();
      setIsRecordingMic(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = async () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const fd = new FormData();
        fd.append('file', blob, `ivr-recording-${Date.now()}.webm`);
        fd.append('name', 'Mic Recording');
        await apiFetch('/ivr/audio/upload', { method: 'POST', body: fd }).catch(() => {});
        setStatusMsg('Microphone audio uploaded & converted.');
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      recorderRef.current = rec;
      setIsRecordingMic(true);
    } catch {
      setStatusMsg('Microphone access denied by browser.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Visual IVR Flow Builder</h1>
          <p className="text-xs text-slate-400">
            Drag-and-drop React Flow canvas compiling to injection-safe Asterisk dialplans
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800">
            <Upload className="w-3.5 h-3.5" /> Upload MP3/WAV
            <input type="file" accept=".mp3,.wav,audio/*" className="hidden" onChange={handleAudioUpload} />
          </label>
          <button
            onClick={toggleMicRecord}
            className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border ${
              isRecordingMic
                ? 'bg-red-600 text-white border-red-500'
                : 'border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800'
            }`}
          >
            {isRecordingMic ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {isRecordingMic ? 'Stop Rec' : 'Record Prompt'}
          </button>
          <button
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 text-white hover:bg-slate-700"
          >
            <Save className="w-3.5 h-3.5" /> Save Draft
          </button>
          <button
            onClick={publishFlow}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
          >
            <Rocket className="w-3.5 h-3.5" /> Publish to Asterisk
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="text-xs px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Node Palette (All 16 Node Types) */}
        <div className="lg:col-span-3 glass-card p-3 space-y-2 max-h-[600px] overflow-y-auto">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
            IVR Nodes (16 Types)
          </h2>
          <div className="grid grid-cols-1 gap-1.5">
            {IVR_NODE_PALETTE.map((item) => (
              <button
                key={item.type}
                onClick={() => addPaletteNode(item.type, item.label)}
                className="flex items-center justify-between text-left text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-charcoal-700 hover:border-emerald-500/50 hover:bg-emerald-500/10 transition"
              >
                <span>{item.label}</span>
                <Plus className="w-3.5 h-3.5 text-emerald-500" />
              </button>
            ))}
          </div>
        </div>

        {/* React Flow Canvas */}
        <div className="lg:col-span-6 glass-card h-[600px] overflow-hidden">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedNode(n)}
            fitView
          >
            <Background color="#24303f" gap={16} />
            <Controls />
            <MiniMap nodeColor="#10b981" />
          </ReactFlow>
        </div>

        {/* Inspector & Version History */}
        <div className="lg:col-span-3 space-y-4">
          <div className="glass-card p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Node Inspector</h2>
            {selectedNode ? (
              <div className="space-y-2.5 text-xs">
                <div>
                  <span className="text-slate-400">Node Type:</span>{' '}
                  <span className="font-mono text-emerald-400">{(selectedNode.data as any).ivrType}</span>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Queue / Sound / Ext Config (JSON)</label>
                  <textarea
                    rows={5}
                    defaultValue={JSON.stringify((selectedNode.data as any).config || {}, null, 2)}
                    onBlur={(e) => {
                      try {
                        const parsed = JSON.parse(e.target.value);
                        setNodes((nds) =>
                          nds.map((n) =>
                            n.id === selectedNode.id ? { ...n, data: { ...n.data, config: parsed } } : n,
                          ),
                        );
                      } catch {
                        // ignore invalid JSON while typing
                      }
                    }}
                    className="w-full font-mono text-[11px] rounded-lg bg-slate-50 dark:bg-charcoal-800 border border-slate-200 dark:border-charcoal-700 p-2"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Click any node on the canvas to edit its properties.</p>
            )}
          </div>

          <div className="glass-card p-4 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Version History</h2>
            {(activeFlow?.versions || []).map((v: any) => (
              <div
                key={v.id}
                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-charcoal-800"
              >
                <span>
                  v{v.versionNumber} • {new Date(v.createdAt).toLocaleDateString()}
                </span>
                <button
                  onClick={async () => {
                    await apiFetch(`/ivr/flows/${activeFlow.id}/restore/${v.versionNumber}`, { method: 'POST' });
                    setStatusMsg(`Restored IVR version v${v.versionNumber}`);
                    loadFlows();
                  }}
                  className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" /> Restore
                </button>
              </div>
            ))}
            {(!activeFlow?.versions || activeFlow.versions.length === 0) && (
              <p className="text-xs text-slate-400">Publish to create version snapshots.</p>
            )}
          </div>
        </div>
      </div>

      {compiledPreview && (
        <div className="glass-card p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-2">
            Compiled Asterisk Dialplan Preview
          </h3>
          <pre className="text-[11px] font-mono bg-charcoal-950 p-3 rounded-lg overflow-x-auto text-slate-300">
            {compiledPreview}
          </pre>
        </div>
      )}
    </div>
  );
}
